import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { VehicleMap } from '@/components/vehicle-map';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { tripOfParam } from '@/core/front-page';
import { delayStatus, delayText } from '@/core/map';
import { formatClock } from '@/core/time';
import type { VehiclePosition } from '@/entur/vehicles';
import { useTheme } from '@/hooks/use-theme';
import { useVehicleMap } from '@/hooks/use-vehicle-map';

/**
 * The map: where the buses on the lines of the front page's cards are now,
 * or every bus that reports when the traveller asks for all, and how late each one is. The trip is the one the front page was on. A press on a bus shows its line, where it is headed and its delay.
 * See docs/design/kart.md.
 */
export default function MapScreen() {
  const theme = useTheme();
  // The trip the front page was on: which way it goes, and the saved trip it is. Opened with neither, there is no trip.
  const params = useLocalSearchParams<{ tripType?: string; trip?: string }>();
  const tripType = tripOfParam(params.tripType) ?? 'out';
  const saved = typeof params.trip === 'string' && params.trip ? params.trip : null;
  const [everyBus, setEveryBus] = useState(false);
  const { vehicles, stops, noNetwork, noLines, failed, at, refresh } = useVehicleMap(tripType, saved, everyBus);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const shown = vehicles ?? [];
  const selected = shown.find((vehicle) => vehicle.vehicleId === selectedId) ?? null;
  // In the browser there is no map, and the buses are listed instead.
  const web = Platform.OS === 'web';
  const listed = web ? [...shown].sort((a, b) => a.line.localeCompare(b.line, 'nb', { numeric: true })) : [];

  const colour = (vehicle: VehiclePosition) => {
    const status = delayStatus(vehicle.delaySeconds);
    return status === 'good' ? theme.marginGood : status === 'tight' ? theme.marginTight : theme.marginMissed;
  };

  const row = (vehicle: VehiclePosition, filled: boolean) => (
    <View key={vehicle.vehicleId} style={[styles.row, { borderColor: theme.border }, filled && { backgroundColor: theme.background }]} accessible>
      <Text style={[styles.line, { color: theme.text }]}>{vehicle.line}</Text>
      <Text style={[styles.body, styles.destination, { color: theme.textSecondary }]} numberOfLines={filled ? 1 : undefined}>
        {vehicle.destination}
      </Text>
      <Text style={[styles.delay, { color: colour(vehicle), fontWeight: theme.marginWeight }]}>{delayText(vehicle.delaySeconds)}</Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Busser nå" />
      <View style={styles.choice}>
        {[false, true].map((every) => (
          <Pressable
            key={String(every)}
            onPress={() => setEveryBus(every)}
            accessibilityRole="button"
            accessibilityState={{ selected: everyBus === every }}
            style={[styles.pill, { borderColor: theme.border }, everyBus === every && { backgroundColor: theme.cardHighlight }]}>
            <Text style={[styles.body, { color: everyBus === every ? theme.text : theme.textSecondary }]}>{every ? 'Alle busser' : 'Mine linjer'}</Text>
          </Pressable>
        ))}
      </View>
      {failed && (
        <Pressable onPress={refresh} accessibilityRole="button" style={styles.notice}>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            {at ? `Fikk ikke oppdatert fra Entur. Kartet er fra ${formatClock(at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
          </Text>
        </Pressable>
      )}
      {noNetwork && <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>{tripType === 'oneOff' || !saved ? 'Ingen reise er valgt ennå' : 'Rutenettet er ikke bygget ennå'}, så det er ingen linjer å vise.</Text>}
      {noLines && <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>Ingen reiser akkurat nå, så det er ingen linjer å vise.</Text>}
      {vehicles && !noNetwork && !noLines && shown.length === 0 && (
        <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>Ingen busser melder posisjon akkurat nå.</Text>
      )}

      <View style={web ? undefined : styles.map}>
        <VehicleMap vehicles={shown} stops={stops} showStops={!everyBus} selectedId={selectedId} onSelect={setSelectedId} />
        {/* The bus that is pressed, laid over the map: the map keeps its size, so it does not move when the row comes and goes. */}
        {!web && selected && (
          <View style={styles.sheet} pointerEvents="none">
            {row(selected, true)}
          </View>
        )}
      </View>

      {listed.length > 0 && (
        <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
          {listed.map((vehicle) => row(vehicle, false))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  map: { flex: 1 },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  notice: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  list: { flex: 1 },
  sheet: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three },
  choice: { flexDirection: 'row', columnGap: Spacing.two, paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  pill: { borderWidth: 1, borderRadius: Radius.card, paddingVertical: 6, paddingHorizontal: Spacing.three },
  rows: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.three, gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    columnGap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.card,
    paddingVertical: 10,
    paddingHorizontal: Spacing.three,
  },
  line: { width: 44, fontSize: 18, lineHeight: 24, fontWeight: '500' },
  destination: { flex: 1, minWidth: 0 },
  delay: { fontSize: FontSize.margin, lineHeight: 20, fontVariant: ['tabular-nums'] },
});

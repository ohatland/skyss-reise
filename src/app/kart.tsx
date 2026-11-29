import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { VehicleMap } from '@/components/vehicle-map';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { defaultTripType } from '@/core/front-page';
import { delayStatus, delayText } from '@/core/map';
import { formatClock } from '@/core/time';
import type { VehiclePosition } from '@/entur/vehicles';
import { useTheme } from '@/hooks/use-theme';
import { useVehicleMap } from '@/hooks/use-vehicle-map';
import type { TripTypeId } from '@/model/types';

/**
 * The map: where the buses on the lines of the front page's cards are now,
 * and how late each one is. The trip type is the one the front page was on. A press on a bus shows its line, where it is headed and its delay.
 * See docs/design/kart.md.
 */
export default function MapScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ tripType?: TripTypeId }>();
  const tripType: TripTypeId = params.tripType === 'toWork' || params.tripType === 'fromWork' ? params.tripType : defaultTripType(new Date());
  const { vehicles, stops, noNetwork, noLines, failed, at, refresh } = useVehicleMap(tripType);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const shown = vehicles ?? [];
  const selected = shown.find((vehicle) => vehicle.vehicleId === selectedId) ?? null;
  // In the browser there is no map, and the buses are listed instead.
  const listed = Platform.OS === 'web' ? [...shown].sort((a, b) => a.line.localeCompare(b.line, 'nb', { numeric: true })) : selected ? [selected] : [];

  const colour = (vehicle: VehiclePosition) => {
    const status = delayStatus(vehicle.delaySeconds);
    return status === 'good' ? theme.marginGood : status === 'tight' ? theme.marginTight : theme.marginMissed;
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Busser nå" />
      {failed && (
        <Pressable onPress={refresh} accessibilityRole="button" style={styles.notice}>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            {at ? `Fikk ikke oppdatert fra Entur. Kartet er fra ${formatClock(at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
          </Text>
        </Pressable>
      )}
      {noNetwork && <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>Rutenettet er ikke bygget ennå, så det er ingen linjer å vise.</Text>}
      {noLines && <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>Ingen reiser akkurat nå, så det er ingen linjer å vise.</Text>}
      {vehicles && !noNetwork && !noLines && shown.length === 0 && (
        <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>Ingen busser melder posisjon akkurat nå.</Text>
      )}

      <View style={Platform.OS === 'web' ? undefined : styles.map}>
        <VehicleMap vehicles={shown} stops={stops} selectedId={selectedId} onSelect={setSelectedId} />
      </View>

      {listed.length > 0 && (
        <ScrollView style={Platform.OS === 'web' ? styles.list : styles.sheet} contentContainerStyle={styles.rows}>
          {listed.map((vehicle) => (
            <View key={vehicle.vehicleId} style={[styles.row, { borderColor: theme.border }]} accessible>
              <Text style={[styles.line, { color: theme.text }]}>{vehicle.line}</Text>
              <Text style={[styles.body, styles.destination, { color: theme.textSecondary }]}>{vehicle.destination}</Text>
              <Text style={[styles.delay, { color: colour(vehicle), fontWeight: theme.marginWeight }]}>{delayText(vehicle.delaySeconds)}</Text>
            </View>
          ))}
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
  sheet: { flexGrow: 0 },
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

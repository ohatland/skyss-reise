import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { leave, ScreenHeader } from '@/components/screen-header';
import { VehicleMap } from '@/components/vehicle-map';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { boardButtonText } from '@/core/front-page';
import { delayStatus, delayText } from '@/core/map';
import { boardingOf } from '@/core/on-board';
import { formatClock } from '@/core/time';
import { legLines, missingVehiclesText, rideToBoard, rideVehicleText, rowsOnMap, tripHeading, vehiclesOfTrip } from '@/core/trip-map';
import type { RideRow } from '@/core/trips';
import type { VehiclePosition } from '@/entur/vehicles';
import { useTheme } from '@/hooks/use-theme';
import { tripOnMap, useTripMap } from '@/hooks/use-trip-map';
import { nextStepOf } from '@/onboard/session';
import { onBoardStore } from '@/onboard/store';

/**
 * One trip on the map: its own vehicles where they are now, the way they
 * drive between where the traveller boards and gets off, the walks dashed,
 * and the stops with their names. Opened by a press on a card. "Gå om bord"
 * at the bottom starts on board on the trip's first vehicle. In the browser,
 * where there is no map, the trip is a list. See docs/design/kart.md.
 */
export default function TripMapScreen() {
  const theme = useTheme();
  // The card that was pressed. None after a reload in the browser: back to the front page then.
  const [shown] = useState(tripOnMap);
  const { route, vehicles, failed, at, refresh } = useTripMap(shown);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!shown) router.replace('/');
  }, [shown]);

  const rows = useMemo(() => (shown ? rowsOnMap(shown) : []), [shown]);
  const rides = useMemo(() => rows.filter((row): row is RideRow => row.kind === 'ride'), [rows]);

  if (!shown) return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} />;

  const web = Platform.OS === 'web';
  const buses = vehicles ?? [];
  const selected = buses.find((vehicle) => vehicle.vehicleId === selectedId) ?? null;
  const missing = missingVehiclesText(rides, vehicles);
  const next = rideToBoard(shown);

  /** What a press on the card did before: on board starts on the first vehicle, or goes on with the one waited for. */
  const board = () => {
    if (shown.source === 'waiting') {
      const vehicle = nextStepOf(shown.trip)?.next;
      if (vehicle) onBoardStore.board(vehicle);
      // On board lies under this screen.
      leave();
      return;
    }
    const boarding = boardingOf(shown.trip);
    if (!boarding) return;
    onBoardStore.start(shown.tripType, boarding, new Date(), shown.tripType === 'oneOff' ? shown.network : undefined);
    // The map is left behind, so that back from on board leads to the front page.
    router.replace('/om-bord');
  };

  const colour = (vehicle: VehiclePosition) => {
    const status = delayStatus(vehicle.delaySeconds);
    return status === 'good' ? theme.marginGood : status === 'tight' ? theme.marginTight : theme.marginMissed;
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title={`Reisen: ${tripHeading(rows)}`} />
      <Text style={[styles.body, styles.notice, { color: theme.textSecondary }]}>Fremme {formatClock(shown.trip.arrival)}</Text>
      {failed && (
        <Pressable onPress={refresh} accessibilityRole="button" style={styles.notice}>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            {at ? `Fikk ikke oppdatert fra Entur. Bussene er fra ${formatClock(at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
          </Text>
        </Pressable>
      )}
      {!web && missing && <Text style={[styles.label, styles.notice, { color: theme.textMuted }]}>{missing}</Text>}

      {web ? (
        <ScrollView style={styles.map} contentContainerStyle={styles.rows}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Kartet vises bare på telefonen. Her er reisen som liste.</Text>
          {legLines(rows).map((leg) => (
            <View key={leg.key} style={[styles.row, { borderColor: theme.border }]} accessible>
              <Text style={[styles.line, { color: theme.text }]}>{leg.line}</Text>
              <Text style={[styles.body, styles.grow, { color: theme.textSecondary }]}>{leg.text}</Text>
              <Text style={[styles.body, styles.numbers, { color: theme.text }]}>{leg.time}</Text>
            </View>
          ))}
          {rides.length > 0 && <Text style={[styles.label, styles.section, { color: theme.textMuted }]}>Reisens busser nå</Text>}
          {rides.map((ride) => {
            const [vehicle] = vehiclesOfTrip([ride], buses);
            return (
              <View key={`${ride.serviceJourneyId}|${ride.from.id}`} style={[styles.row, { borderColor: theme.border }]} accessible>
                <Text style={[styles.line, { color: theme.text }]}>{ride.line}</Text>
                <Text style={[styles.body, styles.grow, { color: theme.textSecondary }]}>{ride.destination}</Text>
                <Text
                  style={
                    vehicle
                      ? [styles.delay, { color: colour(vehicle), fontWeight: theme.marginWeight }]
                      : [styles.label, { color: theme.textMuted }]
                  }>
                  {rideVehicleText(ride, vehicles)}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.map}>
          {/* The map opens around the whole route, so it waits until the route is known. */}
          {route && (
            <VehicleMap
              vehicles={buses}
              stops={route.stops}
              stopNames
              routes={route.legs}
              around={route.points}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
          {/* The bus that is pressed, laid over the map as on "Busser nå", so that the map keeps its size. */}
          {selected && (
            <View style={styles.sheet} pointerEvents="none">
              <View style={[styles.row, { borderColor: theme.border, backgroundColor: theme.background }]} accessible>
                <Text style={[styles.line, { color: theme.text }]}>{selected.line}</Text>
                <Text style={[styles.body, styles.grow, { color: theme.textSecondary }]} numberOfLines={1}>
                  {selected.destination}
                </Text>
                <Text style={[styles.delay, { color: colour(selected), fontWeight: theme.marginWeight }]}>{delayText(selected.delaySeconds)}</Text>
              </View>
            </View>
          )}
        </View>
      )}

      {next && (
        <View style={styles.bar}>
          <Pressable
            onPress={board}
            accessibilityRole="button"
            accessibilityHint={boardButtonText(next)}
            style={[styles.button, { borderColor: theme.border, backgroundColor: theme.cardHighlight }]}>
            <Text style={[styles.body, { color: theme.text }]}>Gå om bord</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  map: { flex: 1 },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  numbers: { fontVariant: ['tabular-nums'] },
  notice: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  section: { marginTop: Spacing.two, paddingHorizontal: Spacing.half },
  sheet: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three },
  rows: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.three, gap: Spacing.two },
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
  grow: { flex: 1, minWidth: 0 },
  delay: { fontSize: FontSize.margin, lineHeight: 20, fontVariant: ['tabular-nums'] },
  bar: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.three },
  button: { alignItems: 'center', borderWidth: 1, borderRadius: Radius.control, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
});

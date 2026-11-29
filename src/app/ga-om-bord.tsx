import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { boardingOfChoice, choiceDestination, choiceTimes, describeChoice, nextVehicleOfChoice, PASSED_WORD } from '@/core/boarding';
import { defaultTripType } from '@/core/front-page';
import { formatClock } from '@/core/time';
import type { BoardingChoice } from '@/engine/boarding';
import { useNetworkBoarding } from '@/hooks/use-network-boarding';
import { useTheme } from '@/hooks/use-theme';
import { useTripPlan } from '@/hooks/use-trip-plan';
import type { TripTypeId } from '@/model/types';
import { onBoardStore } from '@/onboard/store';

/**
 * The picker for going on board: every vehicle that leaves, or has just
 * passed, the stops where the trips start, one row each. For telling which
 * vehicle the traveller is on where several leave close together.
 * See docs/design/ga-om-bord.md.
 */
export default function BoardingPickerScreen() {
  const theme = useTheme();
  // With `stop`, the traveller waits at that stop in a trip that is going, and picks the vehicle they change to.
  const params = useLocalSearchParams<{ tripType?: TripTypeId; stop?: string }>();
  const tripType: TripTypeId = params.tripType === 'toWork' || params.tripType === 'fromWork' ? params.tripType : defaultTripType(new Date());
  const waitingAt = typeof params.stop === 'string' && params.stop ? params.stop : null;
  // A trip planned in the route network reads the vehicles at the stop from the network too. The saved alternatives are then not asked.
  const [going] = useState(() => onBoardStore.get()?.session ?? null);
  const inNetwork = waitingAt !== null && going?.engine === 'network' && going.following.gotOffAt ? going.following : null;
  const saved = useTripPlan(tripType, inNetwork === null);
  const found = useNetworkBoarding(inNetwork ? { stopId: inNetwork.gotOffAt!, date: inNetwork.date } : null);
  const plan = inNetwork ? (found.stops ? { at: found.at! } : null) : saved.plan;
  const { noRoutes, failed, refresh } = inNetwork ? { noRoutes: false, failed: found.failed, refresh: found.refresh } : saved;
  // Waiting at a stop, the buses from the stops the alternatives walk to from there are listed too.
  const near = waitingAt ? (saved.plan?.boardFrom[waitingAt] ?? [waitingAt]) : [];
  const stops = inNetwork
    ? (found.stops ?? [])
    : waitingAt
      ? (saved.plan?.boardingEverywhere ?? []).filter((one) => near.includes(one.stop.name))
      : (saved.plan?.boarding ?? []);

  const board = (choice: BoardingChoice) => {
    // Waiting in a trip that is going, the trip goes on with the vehicle picked. Otherwise a new trip starts.
    if (!waitingAt || !onBoardStore.board(nextVehicleOfChoice(choice))) onBoardStore.start(tripType, boardingOfChoice(choice));
    // The picker is left behind, so that back from on board leads to the front page.
    router.replace('/om-bord');
  };

  const muted = [styles.body, { color: theme.textSecondary }];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Hvilken buss er du på?" />
      <ScrollView contentContainerStyle={styles.content}>
        {failed && (
          <Pressable onPress={refresh} accessibilityRole="button" style={styles.notice}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              {plan ? `Fikk ikke oppdatert fra Entur. Tallene er fra ${formatClock(plan.at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
            </Text>
          </Pressable>
        )}
        {!plan && !failed && !noRoutes && <Text style={[muted, styles.empty]}>Henter busser…</Text>}
        {noRoutes && <Text style={[muted, styles.empty]}>Ingen alternativer er lagret for denne reisen.</Text>}
        {plan && stops.length === 0 && <Text style={[muted, styles.empty]}>Ingen busser akkurat nå.</Text>}

        {stops.map(({ stop, choices }) => (
          <View key={stop.id}>
            <Text style={[styles.label, styles.stop, { color: theme.textMuted }]}>{stop.name}</Text>
            {choices.map((choice) => {
              const { clock, struck } = choiceTimes(choice);
              return (
                <Pressable
                  key={`${choice.serviceJourneyId}@${choice.date}`}
                  onPress={() => board(choice)}
                  accessibilityRole="button"
                  accessibilityLabel={describeChoice(choice)}
                  style={[styles.row, { borderColor: theme.border }]}>
                  <Text style={[styles.line, { color: theme.text }]}>{choice.line}</Text>
                  <Text style={[styles.body, styles.destination, { color: theme.textSecondary }]}>{choiceDestination(choice)}</Text>
                  <View style={styles.times}>
                    <View style={styles.baseline}>
                      {struck && <Text style={[styles.struck, { color: theme.textMuted }]}>{struck}</Text>}
                      <Text style={[styles.time, { color: theme.text }]}>{clock}</Text>
                    </View>
                    {choice.passed && <Text style={[styles.label, { color: theme.textMuted }]}>{PASSED_WORD}</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.five },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  notice: { marginTop: Spacing.two },
  empty: { marginTop: Spacing.four },
  stop: { marginTop: Spacing.three, marginBottom: Spacing.one, paddingHorizontal: Spacing.half },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.card,
    paddingVertical: 10,
    paddingHorizontal: Spacing.three,
    marginBottom: Spacing.two,
  },
  line: { width: 44, fontSize: 18, lineHeight: 24, fontWeight: '500' },
  destination: { flex: 1, minWidth: 0 },
  times: { alignItems: 'flex-end' },
  baseline: { flexDirection: 'row', alignItems: 'baseline', columnGap: 6 },
  time: { fontSize: 18, lineHeight: 24, fontWeight: '500', fontVariant: ['tabular-nums'] },
  struck: { fontSize: FontSize.body, textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] },
});

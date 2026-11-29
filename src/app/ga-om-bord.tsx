import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { boardingOfChoice, choiceDestination, choiceTimes, describeChoice, nextVehicleOfChoice, PASSED_WORD } from '@/core/boarding';
import { tripOfParam } from '@/core/front-page';
import { formatClock } from '@/core/time';
import type { BoardingChoice } from '@/core/boarding';
import { useNetworkBoarding } from '@/hooks/use-network-boarding';
import { useNetworkPlan } from '@/hooks/use-network-plan';
import { useTheme } from '@/hooks/use-theme';
import { useTripNetwork } from '@/hooks/use-trips';
import { onBoardStore } from '@/onboard/store';

/**
 * The picker for going on board: every vehicle that leaves, or has just
 * passed, the stops where the trips start, one row each. For telling which
 * vehicle the traveller is on where several leave close together. The
 * vehicles are read from the route network: those of the front page's cards
 * before a trip, and those that leave the stop for a traveller who waits at one.
 * See docs/design/ga-om-bord.md.
 */
export default function BoardingPickerScreen() {
  const theme = useTheme();
  // With `stop`, the traveller waits at that stop in a trip that is going, and picks the vehicle they change to.
  const params = useLocalSearchParams<{ tripType?: string; trip?: string; stop?: string }>();
  const tripType = tripOfParam(params.tripType) ?? 'out';
  const saved = typeof params.trip === 'string' && params.trip ? params.trip : null;
  const waitingAt = typeof params.stop === 'string' && params.stop ? params.stop : null;
  // Waiting at a stop, the vehicles are those that leave it or a stop within a walk of it.
  const [going] = useState(() => onBoardStore.get()?.session ?? null);
  const waiting = waitingAt !== null && going?.following.gotOffAt ? going.following : null;
  const atStop = useNetworkBoarding(waiting ? { stopId: waiting.gotOffAt!, date: waiting.date, network: going?.network } : null);
  // Before a trip, they are the vehicles of the cards on the front page, each at the stop where its card boards it.
  // The network of the trip the front page was on: of the saved trip, or of the one-off trip.
  const own = useTripNetwork(waiting ? null : tripType, saved);
  const searched = useNetworkPlan(tripType, { boarding: true, enabled: waiting === null && own.network !== null, network: own.network });
  const front = { ...searched, noNetwork: own.loaded && own.network === null };
  const plan = waiting ? (atStop.stops ? { at: atStop.at! } : null) : front.plan;
  const { noNetwork, failed, refresh } = waiting ? { noNetwork: false, failed: atStop.failed, refresh: atStop.refresh } : front;
  const stops = waiting ? (atStop.stops ?? []) : (front.plan?.boarding ?? []);

  const board = (choice: BoardingChoice) => {
    // Waiting in a trip that is going, the trip goes on with the vehicle picked. Otherwise a new trip starts.
    if (!waitingAt || !onBoardStore.board(nextVehicleOfChoice(choice))) onBoardStore.start(tripType, boardingOfChoice(choice), new Date(), front.network ?? own.network ?? going?.network);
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
        {!plan && !failed && !noNetwork && <Text style={[muted, styles.empty]}>Henter busser…</Text>}
        {noNetwork && <Text style={[muted, styles.empty]}>Rutenettet er ikke bygget ennå.</Text>}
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

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { leave, ScreenHeader } from '@/components/screen-header';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import {
  boardingOfChoice,
  choiceDestination,
  choiceTimes,
  describeChoice,
  FURTHER_ALONG,
  nextVehicleOfChoice,
  PASSED_WORD,
  placeShown,
} from '@/core/boarding';
import { tripOfParam } from '@/core/front-page';
import { formatClock } from '@/core/time';
import type { BoardingChoice, BoardingStop } from '@/core/boarding';
import { useBoardingAlong } from '@/hooks/use-boarding-along';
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
 * A traveller who has not said that they changed, or that they boarded at all,
 * picks among those of the stops they may have changed at.
 * See docs/design/ga-om-bord.md.
 */
export default function BoardingPickerScreen() {
  const theme = useTheme();
  // With `stop`, the traveller waits at that stop in a trip that is going, and picks the vehicle they change to.
  // With `riding`, they are on a vehicle in it by what the app knows, and pick the one they have changed to.
  const params = useLocalSearchParams<{ tripType?: string; trip?: string; stop?: string; riding?: string }>();
  const tripType = tripOfParam(params.tripType) ?? 'out';
  const saved = typeof params.trip === 'string' && params.trip ? params.trip : null;
  const waitingAt = typeof params.stop === 'string' && params.stop ? params.stop : null;
  // Waiting at a stop, the vehicles are those that leave it or a stop within a walk of it.
  const [going] = useState(() => onBoardStore.get()?.session ?? null);
  const riding = params.riding === '1' && going && !going.following.gotOffAt ? going : null;
  const waiting = waitingAt !== null && going?.following.gotOffAt ? going.following : null;
  const atStop = useNetworkBoarding(waiting ? { stopId: waiting.gotOffAt!, date: waiting.date, network: going?.network } : null);
  // Before a trip, they are the vehicles of the cards on the front page, each at the stop where its card boards it.
  // The network of the trip the front page was on: of the saved trip, or of the one-off trip.
  const own = useTripNetwork(waiting || riding ? null : tripType, saved);
  const searched = useNetworkPlan(tripType, { boarding: true, enabled: waiting === null && riding === null && own.network !== null, network: own.network });
  // The vehicles of later legs, at one place at a time: in town there are over a hundred.
  const [picked, setPicked] = useState<string | null>(null);
  const along = useBoardingAlong(tripType, waiting ? null : riding ? (riding.network ?? null) : own.network, riding, picked);
  const places = along.found?.value ?? [];
  const place = placeShown(places, picked);
  const front = { ...searched, noNetwork: own.loaded && own.network === null };
  const shown = riding
    ? { at: along.found?.at, noNetwork: !riding.network, failed: along.failed, refresh: along.refresh, stops: [] }
    : waiting
      ? { at: atStop.found?.at, noNetwork: false, failed: atStop.failed, refresh: atStop.refresh, stops: atStop.found?.value ?? [] }
      : { at: front.plan?.at, noNetwork: front.noNetwork, failed: front.failed, refresh: front.refresh, stops: front.plan?.boarding ?? [] };
  const { at, noNetwork, failed, refresh, stops } = shown;
  // Before a trip, the later legs are fetched beside the first, and may fail without it.
  const further = !riding && !waiting && (places.length > 0 || along.failed);
  const done = at !== undefined && (waiting !== null || along.found !== null || along.failed);

  const board = (choice: BoardingChoice, gotOffAt: string | null = null) => {
    // In a trip that is going, the trip goes on with the vehicle picked. Otherwise a new trip starts.
    if (riding && onBoardStore.board(nextVehicleOfChoice(choice), new Date(), gotOffAt)) {
      // On board lies under this screen.
      leave();
      return;
    }
    if (!waitingAt || !onBoardStore.board(nextVehicleOfChoice(choice))) onBoardStore.start(tripType, boardingOfChoice(choice), new Date(), front.network ?? own.network ?? going?.network);
    // The picker is left behind, so that back from on board leads to the front page.
    router.replace('/om-bord');
  };

  const muted = [styles.body, { color: theme.textSecondary }];

  const stopRows = ({ stop, choices }: BoardingStop, gotOffAt: string | null) => (
    <View key={`${gotOffAt ?? ''}|${stop.id}`}>
      <Text style={[styles.label, styles.stop, { color: theme.textMuted }]}>{stop.name}</Text>
      {choices.map((choice) => {
        const { clock, struck } = choiceTimes(choice);
        return (
          <Pressable
            key={`${choice.serviceJourneyId}@${choice.date}`}
            onPress={() => board(choice, gotOffAt)}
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
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Hvilken buss er du på?" />
      <ScrollView contentContainerStyle={styles.content}>
        {failed && (
          <Pressable onPress={refresh} accessibilityRole="button" style={styles.notice}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              {at ? `Fikk ikke oppdatert fra Entur. Tallene er fra ${formatClock(at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
            </Text>
          </Pressable>
        )}
        {!done && !failed && !noNetwork && stops.length === 0 && <Text style={[muted, styles.empty]}>Henter busser…</Text>}
        {noNetwork && <Text style={[muted, styles.empty]}>Rutenettet er ikke bygget ennå.</Text>}
        {done && stops.length === 0 && places.length === 0 && <Text style={[muted, styles.empty]}>Ingen busser akkurat nå.</Text>}

        {stops.map((one) => stopRows(one, null))}

        {further && <Text style={[styles.section, { color: theme.text }]}>{FURTHER_ALONG}</Text>}
        {further && along.failed && (
          <Pressable onPress={along.refresh} accessibilityRole="button" style={styles.notice}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              {along.found ? `Fikk ikke oppdatert fra Entur. Tallene er fra ${formatClock(along.found.at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
            </Text>
          </Pressable>
        )}
        {places.length > 1 && (
          <View style={styles.places}>
            {places.map((one) => (
              <Pressable
                key={one.id}
                onPress={() => setPicked(one.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: one.id === place?.id }}
                style={[styles.place, { borderColor: theme.border }, one.id === place?.id && { backgroundColor: theme.cardHighlight }]}>
                <Text style={[styles.body, { color: one.id === place?.id ? theme.text : theme.textSecondary }]}>{one.name}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {place?.stops.map((one) => stopRows(one, place.id))}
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
  section: { marginTop: Spacing.four, paddingHorizontal: Spacing.half, fontSize: FontSize.heading, fontWeight: '500' },
  places: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.three },
  place: { borderWidth: 1, borderRadius: Radius.control, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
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

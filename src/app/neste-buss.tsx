import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { TripCard } from '@/components/trip-card';
import { TripTypeSwitch } from '@/components/trip-type-switch';
import { REFRESH_INTERVAL_MS } from '@/config';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { defaultTripType, labelsOnEveryCard } from '@/core/front-page';
import { boardingOf } from '@/core/on-board';
import { formatClock } from '@/core/time';
import { useActive } from '@/hooks/use-active';
import { useTheme } from '@/hooks/use-theme';
import { log } from '@/logging/logger';
import type { PlannedTrip } from '@/engine/trips';
import type { TripTypeId } from '@/model/types';
import { planInNetwork, type NetworkPlan } from '@/network/plan';
import { onBoardStore } from '@/onboard/store';
import { loadNetwork } from '@/storage/network';

/**
 * A preview of the front page as the route network gives it: one card per bus
 * to board next, each with the way on that is there first. Beside today's
 * front page until it is as good or better. See docs/plan.md, "Rutenettet".
 */
export default function NextBusPreviewScreen() {
  const theme = useTheme();
  const active = useActive();
  const [tripType, setTripType] = useState<TripTypeId>(() => defaultTripType(new Date()));
  const [plan, setPlan] = useState<NetworkPlan | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'noNetwork' | 'failed'>('loading');
  const [showHidden, setShowHidden] = useState(false);
  const looking = useRef<AbortController | null>(null);

  const look = useCallback(() => {
    looking.current?.abort();
    const current = new AbortController();
    looking.current = current;
    (async () => {
      const network = await loadNetwork();
      if (current.signal.aborted) return;
      if (!network) {
        setState('noNetwork');
        return;
      }
      const found = await planInNetwork(network, tripType, new Date(), { signal: current.signal });
      if (current.signal.aborted) return;
      setPlan(found);
      setState('ready');
    })().catch((error: unknown) => {
      if (current.signal.aborted) return;
      log.error(error, { where: 'planInNetwork', tripType });
      setState('failed');
    });
  }, [tripType]);

  useEffect(() => {
    if (!active) return;
    look();
    const timer = setInterval(look, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      looking.current?.abort();
    };
  }, [active, look]);

  /** The traveller is on the first vehicle of this card: on board starts, on the route network. */
  const board = (trip: PlannedTrip) => {
    const boarding = boardingOf(trip);
    if (!boarding) return;
    onBoardStore.start(tripType, boarding, new Date(), 'network');
    router.push('/om-bord');
  };

  const shown = plan?.tripType === tripType ? plan.trips : [];
  const hidden = plan?.tripType === tripType ? plan.hidden : [];
  const cards = showHidden ? [...shown, ...hidden] : shown;
  const everyCardLabelled = labelsOnEveryCard(cards);
  const muted = [styles.body, { color: theme.textSecondary }];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Ny forside, forhåndsvisning" />
      <ScrollView contentContainerStyle={styles.content}>
        <TripTypeSwitch
          value={tripType}
          onChange={(next) => {
            setTripType(next);
            setShowHidden(false);
          }}
        />
        <Text style={[styles.label, { color: theme.textMuted }]}>
          Ett kort per buss du kan gå på den neste timen, fra søk i rutenettet. Sanntid for bussene i kortene som vises. Trykk på
          et kort når du er om bord på bussen.
        </Text>

        {state === 'noNetwork' && (
          <Pressable onPress={() => router.push('/rutenett')} accessibilityRole="button" style={[styles.button, { borderColor: theme.border }]}>
            <Text style={[styles.body, { color: theme.text }]}>Bygg rutenettet først</Text>
          </Pressable>
        )}
        {state === 'failed' && (
          <Pressable onPress={look} accessibilityRole="button" style={styles.gap}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              {plan ? `Fikk ikke oppdatert fra Entur. Tallene er fra ${formatClock(plan.at)}.` : 'Fikk ikke kontakt med Entur. Prøv igjen.'}
            </Text>
          </Pressable>
        )}
        {state === 'loading' && <Text style={[muted, styles.gap]}>Henter rutetidene og søker…</Text>}
        {state === 'ready' && shown.length === 0 && hidden.length === 0 && <Text style={[muted, styles.gap]}>Ingen reiser akkurat nå.</Text>}

        {shown.map((trip, index) => (
          <Pressable key={trip.cardKey} onPress={() => board(trip)} accessibilityRole="button">
            <TripCard now={plan?.at} trip={trip} best={index === 0} showLabels={index === 0 || everyCardLabelled} showColumnHeadings={index === 0} />
          </Pressable>
        ))}
        {hidden.length > 0 && (
          <Pressable
            onPress={() => setShowHidden((value) => !value)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showHidden }}
            style={[styles.button, { borderColor: theme.border }]}>
            <Text style={[styles.body, { color: theme.text }]}>{showHidden ? 'Vis færre' : `Vis flere (${hidden.length})`}</Text>
          </Pressable>
        )}
        {showHidden &&
          hidden.map((trip) => (
            <Pressable key={trip.cardKey} onPress={() => board(trip)} accessibilityRole="button">
              <TripCard now={plan?.at} trip={trip} best={false} showLabels={everyCardLabelled} showColumnHeadings={false} />
            </Pressable>
          ))}

        {plan && plan.tripType === tripType && (
          <Text style={[styles.label, styles.gap, { color: theme.textMuted }]}>
            Søk {plan.timing.searchMs} ms, sanntid {plan.timing.forecastMs} ms for {plan.timing.vehiclesLookedUp} busser, rutetider{' '}
            {plan.timing.timetableMs} ms ({plan.timing.trips} avganger). Regnet {formatClock(plan.at)}.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.five },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  gap: { marginTop: Spacing.three },
  button: {
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    marginTop: Spacing.three,
  },
});

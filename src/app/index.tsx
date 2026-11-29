import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TripCard } from '@/components/trip-card';
import { MarkButton } from '@/components/mark-button';
import { PlaceFields } from '@/components/place-fields';
import { TripSwitch, type TripChoice } from '@/components/trip-type-switch';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { labelsOnEveryCard, opensTurnedRound } from '@/core/front-page';
import { formatClock } from '@/core/time';
import { SHOW_ON_MAP_HINT } from '@/core/trip-map';
import type { PlannedTrip } from '@/core/trips';
import { useActive } from '@/hooks/use-active';
import { useNetworkPlan } from '@/hooks/use-network-plan';
import { useTripGoing } from '@/hooks/use-on-board';
import { useOneOff } from '@/hooks/use-one-off';
import { useTheme } from '@/hooks/use-theme';
import { showTripOnMap } from '@/hooks/use-trip-map';
import { useTripNetwork, useTrips } from '@/hooks/use-trips';
import { frontPageSnapshot } from '@/logging/mark';
import { tripIdOf } from '@/model/places';
import type { Place, TripEnds, TripId } from '@/model/types';
import { isHere, leadsThrough, tripLine } from '@/network/one-off';
import { rememberLastTrip } from '@/storage/trips';

/** The choice of the one-off trip in the switch, and of the place where a saved trip would be when there is none. */
const ONE_OFF = 'oneOff';
const NO_TRIPS = 'none';

/**
 * The front page, "Før avreise": one card per bus the traveller can board next
 * for the chosen trip, from the search in the route network, the one that gets
 * them there first on top. See docs/design/for-avreise.md, and for the one-off
 * trip docs/design/a-til-b.md. The trips to choose among are the saved
 * ones, see docs/design/mine-reiser.md.
 */
export default function BeforeDepartureScreen() {
  const theme = useTheme();
  const { trips, last } = useTrips();
  // What the traveller has chosen in the switch: a saved trip by its id, or the one-off trip. Null until they choose.
  const [chosen, setChosen] = useState<string | null>(null);
  // Which way a saved trip goes: by the time of day when the app opens, until the traveller turns it round.
  const [back, setBack] = useState(() => opensTurnedRound(new Date()));
  const [showHidden, setShowHidden] = useState(false);
  // The way the clock gave last. When the app is come back to after noon has passed, the clock decides again,
  // and until then a trip the traveller has turned round stays turned.
  const byClock = useRef(back);
  const active = useActive();
  useEffect(() => {
    if (!active) return;
    const now = opensTurnedRound(new Date());
    if (now === byClock.current) return;
    byClock.current = now;
    setBack(now);
    setShowHidden(false);
  }, [active]);
  // Until the traveller chooses, the saved trip shown last, and the first one when that is gone.
  const saved = chosen === ONE_OFF ? null : (trips?.find((trip) => trip.id === chosen) ?? trips?.find((trip) => trip.id === last) ?? trips?.[0] ?? null);
  const isOneOff = chosen === ONE_OFF;
  const own = useTripNetwork(saved ? 'out' : null, saved?.id ?? null);
  // What may be logged of a trip follows from the places its network is built between.
  const tripType: TripId = isOneOff ? 'oneOff' : tripIdOf(own.network?.ends ?? saved ?? { from: { id: '', name: '' }, to: { id: '', name: '' } }, back);
  const savedEnds = saved && (back ? { from: saved.to, to: saved.from } : { from: saved.from, to: saved.to });
  const choices: TripChoice[] = [
    ...(trips?.length === 0 ? [{ id: NO_TRIPS, label: 'Mine reiser' }] : (trips ?? []).map((trip) => ({ id: trip.id, label: trip.name }))),
    ...(trips ? [{ id: ONE_OFF, label: 'Annen' }] : []),
  ];
  // The places the fields of the one-off trip were opened with. Null while they are closed.
  const [editing, setEditing] = useState<TripEnds | null>(null);
  const oneOff = useOneOff(isOneOff);
  // The trip asked for stands over the cards while its network is built. With none, the fields are what there is.
  const ends = oneOff.asked ?? oneOff.network?.ends ?? null;
  const fields = isOneOff && oneOff.status !== 'loading' && (editing !== null || !ends || oneOff.failed === 'position');
  /** The one-off trip that is shown has its network, and the lines lead through. */
  const noWay = oneOff.network !== null && !leadsThrough(oneOff.network);
  const oneOffShown = oneOff.status === 'ready' && !oneOff.asked && oneOff.network !== null && !fields;
  const noNetwork = saved !== null && own.loaded && own.network === null;
  const cardsShown = isOneOff ? oneOffShown && !noWay : own.network !== null;
  const { plan, network, failed, loading, refresh } = useNetworkPlan(tripType, { enabled: cardsShown, network: isOneOff ? oneOff.network : own.network });

  const showing = cardsShown;

  // The saved trip on the screen is the one the app opens on next.
  const savedId = saved?.id ?? null;
  useEffect(() => {
    if (savedId) void rememberLastTrip(savedId);
  }, [savedId]);

  const shown = plan?.trips ?? [];
  const hidden = plan?.hidden ?? [];
  // The vehicles that have just left, for the traveller who has boarded one and is about to say so.
  const justLeft = plan?.left ?? [];
  const cards = [...(showHidden ? [...shown, ...hidden] : shown), ...justLeft];
  const everyCardLabelled = labelsOnEveryCard(cards);

  const choose = (next: string) => {
    setChosen(next);
    setShowHidden(false);
  };
  const turnRound = () => {
    setBack((now) => !now);
    setShowHidden(false);
  };
  const openTrips = () => router.push('/mine-reiser');
  const searchOneOff = (next: TripEnds) => {
    setEditing(null);
    setShowHidden(false);
    oneOff.search(next);
  };
  const editOneOff = () => {
    setEditing(ends);
    // A network being built for the places that are to be changed is given up.
    if (oneOff.asked) oneOff.cancel();
  };
  const closeFields = () => {
    setEditing(null);
    oneOff.cancel();
  };
  // Where the position could not be read, its field is left empty for the traveller to write in.
  const withoutHere = (place: Place | undefined) => (place && !isHere(place) ? place : null);
  const fieldsStart =
    editing ?? (oneOff.failed === 'position' ? { from: withoutHere(oneOff.asked?.from), to: withoutHere(oneOff.asked?.to) } : { from: null, to: null });

  const muted = [styles.body, { color: theme.textSecondary }];

  /** A press on a card shows its trip on the map, where "Gå om bord" starts on board on its first vehicle. */
  const showOnMap = (trip: PlannedTrip) => {
    showTripOnMap({ trip, tripType, source: 'front', network: network ?? undefined });
    router.push('/reise');
  };
  // A trip the traveller left the on-board screen of is still going, and this is the way back to it.
  const tripGoing = useTripGoing();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.top}>
        <TripSwitch choices={choices} value={isOneOff ? ONE_OFF : (saved?.id ?? NO_TRIPS)} onChange={choose} style={styles.switch} />
        <Pressable
          onPress={() => router.push({ pathname: '/kart', params: { tripType, ...(saved ? { trip: saved.id } : {}) } })}
          accessibilityRole="button"
          accessibilityLabel="Kart"
          style={[styles.button, { borderColor: theme.border }]}>
          <SymbolView
            name={{ ios: 'map', android: 'map', web: 'map' }}
            size={18}
            tintColor={theme.text}
            fallback={<Text style={{ color: theme.text, fontSize: 16 }}>▦</Text>}
          />
        </Pressable>
        <Pressable
          onPress={openTrips}
          accessibilityRole="button"
          accessibilityLabel="Mine reiser"
          style={[styles.button, { borderColor: theme.border }]}>
          <SymbolView
            name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
            size={18}
            tintColor={theme.text}
            fallback={<Text style={{ color: theme.text, fontSize: 16 }}>⚙</Text>}
          />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {fields && (
          <>
            {oneOff.failed === 'position' && !editing && (
              <Text style={[styles.label, styles.notice, { color: theme.textMuted }]}>Fikk ikke posisjonen din. Skriv stedet selv.</Text>
            )}
            <PlaceFields
              // Opened anew, the fields begin with the places they are opened with.
              key={editing ? 'editing' : (oneOff.failed ?? 'new')}
              from={fieldsStart.from}
              to={fieldsStart.to}
              leaveEmpty={oneOff.failed === 'position'}
              recent={oneOff.recent}
              mayLocate={oneOff.mayLocate}
              onPicked={searchOneOff}
              onCancel={oneOff.network ? closeFields : undefined}
            />
          </>
        )}

        {savedEnds && (
          <View style={styles.trip}>
            <Text style={[styles.body, styles.tripText, { color: theme.text }]} numberOfLines={1}>
              {tripLine(savedEnds)}
            </Text>
            <Pressable onPress={turnRound} accessibilityRole="button" accessibilityLabel="Snu reisen" hitSlop={8} style={[styles.button, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Snu</Text>
            </Pressable>
          </View>
        )}

        {trips?.length === 0 && !isOneOff && (
          <View style={styles.empty}>
            <Text style={muted}>Du har ingen lagrede reiser. Lag en, så står kortene for den her hver gang du åpner appen.</Text>
            <Pressable onPress={() => router.push('/mine-reiser/ny')} accessibilityRole="button" style={[styles.button, styles.wide, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Ny reise</Text>
            </Pressable>
          </View>
        )}

        {isOneOff && !fields && ends && (
          <View style={styles.trip}>
            <Text style={[styles.body, styles.tripText, { color: theme.text }]} numberOfLines={1}>
              {tripLine(ends)}
            </Text>
            <Pressable onPress={editOneOff} accessibilityRole="button" accessibilityLabel="Endre stedene" hitSlop={8} style={[styles.button, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Endre</Text>
            </Pressable>
          </View>
        )}

        {isOneOff && !fields && oneOff.status === 'locating' && <Text style={[muted, styles.empty]}>Finner posisjonen din…</Text>}

        {isOneOff && !fields && oneOff.status === 'building' && (
          <View style={styles.empty}>
            <View>
              <Text style={muted}>Finner linjene mellom stedene…</Text>
              <Text style={[styles.label, { color: theme.textMuted }]}>Tar noen sekunder første gang</Text>
            </View>
          </View>
        )}

        {isOneOff && !fields && oneOff.failed === 'building' && oneOff.asked && (
          <View style={styles.empty}>
            <Text style={muted}>Fikk ikke kontakt med Entur.</Text>
            <Pressable
              onPress={() => oneOff.asked && searchOneOff(oneOff.asked)}
              accessibilityRole="button"
              style={[styles.button, styles.wide, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Prøv igjen</Text>
            </Pressable>
          </View>
        )}

        {isOneOff && oneOffShown && noWay && <Text style={[muted, styles.empty]}>Fant ingen vei mellom stedene.</Text>}

        {isOneOff && oneOffShown && oneOff.positionOld && (
          <Text style={[styles.label, styles.notice, { color: theme.textMuted }]}>Fikk ikke posisjonen din. Kortene gjelder der du søkte fra.</Text>
        )}

        {cardsShown && failed && plan && (
          <Pressable onPress={refresh} accessibilityRole="button" style={styles.notice}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              Fikk ikke oppdatert fra Entur. Tallene er fra {formatClock(plan.at)}.
            </Text>
          </Pressable>
        )}

        {noNetwork && saved && (
          <View style={styles.empty}>
            <Text style={muted}>Rutenettet for reisen er ikke bygget ennå. Kortene kommer fra søk i det.</Text>
            <Pressable
              onPress={() => router.push({ pathname: '/mine-reiser/[id]', params: { id: saved.id } })}
              accessibilityRole="button"
              style={[styles.button, styles.wide, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Bygg rutenettet</Text>
            </Pressable>
          </View>
        )}

        {showing && !plan && loading && <Text style={[muted, styles.empty]}>Henter reiser…</Text>}

        {showing && !plan && failed && (
          <View style={styles.empty}>
            <Text style={muted}>Fikk ikke kontakt med Entur.</Text>
            <Pressable
              onPress={refresh}
              accessibilityRole="button"
              style={[styles.button, styles.wide, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Prøv igjen</Text>
            </Pressable>
          </View>
        )}

        {showing && plan && shown.length === 0 && hidden.length === 0 && justLeft.length === 0 && (
          <Text style={[muted, styles.empty]}>Ingen reiser akkurat nå.</Text>
        )}

        {showing &&
          shown.map((trip, index) => (
            <Pressable key={trip.cardKey} onPress={() => showOnMap(trip)} accessibilityRole="button" accessibilityHint={SHOW_ON_MAP_HINT}>
              <TripCard now={plan?.at}
                trip={trip}
                best={index === 0}
                showLabels={index === 0 || everyCardLabelled}
                showColumnHeadings={index === 0}
              />
            </Pressable>
          ))}

        {showing &&
          justLeft.map((trip) => (
            <Pressable key={trip.cardKey} onPress={() => showOnMap(trip)} accessibilityRole="button" accessibilityHint={SHOW_ON_MAP_HINT}>
              <TripCard now={plan?.at} trip={trip} best={false} showLabels={everyCardLabelled || shown.length === 0} showColumnHeadings={shown.length === 0} />
            </Pressable>
          ))}

        {/* The button stays where it is, so it marks where the hidden cards begin. */}
        {showing && hidden.length > 0 && (
          <Pressable
            onPress={() => setShowHidden((value) => !value)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showHidden }}
            style={[styles.button, styles.wide, styles.more, { borderColor: theme.border }]}>
            <Text style={[styles.body, { color: theme.text }]}>
              {showHidden ? 'Vis færre' : `Vis flere (${hidden.length})`}
            </Text>
          </Pressable>
        )}

        {showing &&
          showHidden &&
          hidden.map((trip) => (
            <Pressable key={trip.cardKey} onPress={() => showOnMap(trip)} accessibilityRole="button" accessibilityHint={SHOW_ON_MAP_HINT}>
              <TripCard now={plan?.at} trip={trip} best={false} showLabels={everyCardLabelled} showColumnHeadings={false} />
            </Pressable>
          ))}
      </ScrollView>

      <View style={styles.bar}>
        <MarkButton snapshot={() => frontPageSnapshot({ tripType, plan: cardsShown ? plan : null, noRoutes: noNetwork, failed, showHidden })} />
        <View style={styles.barButtons}>
          {tripGoing && (
            <Pressable
              onPress={() => router.push('/om-bord')}
              accessibilityRole="button"
              style={[styles.button, styles.wide, { borderColor: theme.border, backgroundColor: theme.cardHighlight }]}>
              <Text style={[styles.body, { color: theme.text }]}>Tilbake til reisen</Text>
            </Pressable>
          )}
          {showing && (
            <Pressable
              onPress={() => router.push({ pathname: '/ga-om-bord', params: { tripType, ...(saved ? { trip: saved.id } : {}) } })}
              accessibilityRole="button"
              style={[styles.button, styles.wide, { borderColor: theme.border }]}>
              <Text style={[styles.body, { color: theme.text }]}>Gå om bord</Text>
            </Pressable>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
  },
  switch: { flex: 1, marginBottom: 0 },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.five },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  notice: { marginTop: Spacing.two },
  trip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.three },
  tripText: { flex: 1, minWidth: 0 },
  empty: { marginTop: Spacing.four, gap: Spacing.three },
  button: {
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  wide: { alignItems: 'center' },
  more: { marginTop: Spacing.three },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  barButtons: { flex: 1, gap: Spacing.two },
});

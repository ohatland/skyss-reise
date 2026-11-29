import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TripCard } from '@/components/trip-card';
import { MarkButton } from '@/components/mark-button';
import { PlaceFields } from '@/components/place-fields';
import { TripSwitch } from '@/components/trip-type-switch';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { boardButtonText, defaultTripType, labelsOnEveryCard } from '@/core/front-page';
import { boardingOf } from '@/core/on-board';
import { formatClock } from '@/core/time';
import type { PlannedTrip } from '@/engine/trips';
import { useNetworkPlan } from '@/hooks/use-network-plan';
import { useTripGoing } from '@/hooks/use-on-board';
import { useOneOff } from '@/hooks/use-one-off';
import { useTheme } from '@/hooks/use-theme';
import { frontPageSnapshot } from '@/logging/mark';
import type { Place, TripEnds, TripId } from '@/model/types';
import { isHere, leadsThrough, tripLine } from '@/network/one-off';
import { onBoardStore } from '@/onboard/store';

/**
 * The front page, "Før avreise": one card per bus the traveller can board next
 * for the chosen trip, from the search in the route network, the one that gets
 * them there first on top. See docs/design/for-avreise.md, and for the one-off
 * trip docs/design/a-til-b.md.
 */
export default function BeforeDepartureScreen() {
  const theme = useTheme();
  // Chosen by the time of day until the position is used to choose it.
  const [tripType, setTripType] = useState<TripId>(() => defaultTripType(new Date()));
  const [showHidden, setShowHidden] = useState(false);
  // The places the fields of the one-off trip were opened with. Null while they are closed.
  const [editing, setEditing] = useState<TripEnds | null>(null);
  const isOneOff = tripType === 'oneOff';
  const oneOff = useOneOff(isOneOff);
  // The trip asked for stands over the cards while its network is built. With none, the fields are what there is.
  const ends = oneOff.asked ?? oneOff.network?.ends ?? null;
  const fields = isOneOff && oneOff.status !== 'loading' && (editing !== null || !ends || oneOff.failed === 'position');
  /** The one-off trip that is shown has its network, and the lines lead through. */
  const noWay = oneOff.network !== null && !leadsThrough(oneOff.network);
  const oneOffShown = oneOff.status === 'ready' && !oneOff.asked && oneOff.network !== null && !fields;
  const cardsShown = !isOneOff || (oneOffShown && !noWay);
  const { plan, network, noNetwork, failed, loading, refresh } = useNetworkPlan(tripType, { enabled: cardsShown, network: isOneOff ? oneOff.network : null });

  const showing = cardsShown && !noNetwork;

  const shown = plan?.trips ?? [];
  const hidden = plan?.hidden ?? [];
  // The vehicles that have just left, for the traveller who has boarded one and is about to say so.
  const justLeft = plan?.left ?? [];
  const cards = [...(showHidden ? [...shown, ...hidden] : shown), ...justLeft];
  const everyCardLabelled = labelsOnEveryCard(cards);

  const changeTripType = (next: TripId) => {
    setTripType(next);
    setShowHidden(false);
  };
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

  /** The traveller is on the first vehicle of this card: on board starts, planned in the route network. */
  const board = (trip: PlannedTrip) => {
    const boarding = boardingOf(trip);
    if (!boarding) return;
    onBoardStore.start(tripType, boarding, new Date(), 'network', isOneOff ? (network ?? undefined) : undefined);
    router.push('/om-bord');
  };
  // A trip the traveller left the on-board screen of is still going, and this is the way back to it.
  const tripGoing = useTripGoing();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.top}>
        <TripSwitch value={tripType} onChange={changeTripType} style={styles.switch} />
        <Pressable
          onPress={() => router.push({ pathname: '/kart', params: { tripType } })}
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
          onPress={() => router.push('/alternativer')}
          accessibilityRole="button"
          accessibilityLabel="Innstillinger"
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

        {cardsShown && noNetwork && (
          <View style={styles.empty}>
            <Text style={muted}>Rutenettet er ikke bygget ennå. Kortene kommer fra søk i det.</Text>
            <Pressable
              onPress={() => router.push('/rutenett')}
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
            <Pressable key={trip.cardKey} onPress={() => board(trip)} accessibilityRole="button" accessibilityHint={boardButtonText(trip) ?? undefined}>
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
            <Pressable key={trip.cardKey} onPress={() => board(trip)} accessibilityRole="button" accessibilityHint={boardButtonText(trip) ?? undefined}>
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
            <Pressable key={trip.cardKey} onPress={() => board(trip)} accessibilityRole="button" accessibilityHint={boardButtonText(trip) ?? undefined}>
              <TripCard now={plan?.at} trip={trip} best={false} showLabels={everyCardLabelled} showColumnHeadings={false} />
            </Pressable>
          ))}
      </ScrollView>

      <View style={styles.bar}>
        <MarkButton snapshot={() => frontPageSnapshot({ tripType, plan: cardsShown ? plan : null, noRoutes: noNetwork, failed, showHidden, engine: 'network' })} />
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
              onPress={() => router.push({ pathname: '/ga-om-bord', params: { tripType } })}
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

import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceFields } from '@/components/place-fields';
import { leave, ScreenHeader } from '@/components/screen-header';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { BACK_FROM_HOUR } from '@/core/front-page';
import { hasWay, placesChange, shortDate, tripName, tripOfRoute, turnedNetwork } from '@/core/saved-trips';
import { formatClock } from '@/core/time';
import { isAborted } from '@/entur/client';
import { useTheme } from '@/hooks/use-theme';
import { log } from '@/logging/logger';
import type { Place, SavedTrip, TripEnds } from '@/model/types';
import type { BuildProgress } from '@/network/build';
import type { Network } from '@/network/types';
import { loadRecentPlaces } from '@/storage/one-off';
import { buildTripNetwork } from '@/storage/rebuild';
import { deleteTrip, loadStoredTripNetwork, loadTripNetwork, loadTrips, newTripId, saveTrip, saveTripNetwork } from '@/storage/trips';

const STEPS: Record<BuildProgress['step'], string> = {
  lines: 'Henter linjene…',
  journeys: 'Finner en avgang per linjevariant…',
  times: 'Henter kjøretidene…',
  delimiting: 'Velger linjene som fører fram…',
  stops: 'Henter holdeplassnavnene…',
};

const minutes = (seconds: number | null) => (seconds === null ? 'ingen vei' : `${Math.round(seconds / 60)} min`);

/** What the address of the screen has in place of an id for a trip that is not made yet. */
const NEW_TRIP = 'ny';

/** What the screen is doing that the traveller waits for. */
type Busy = { what: 'saving' | 'building' | 'deleting'; step: BuildProgress['step'] | null };

/**
 * One saved trip: its name and its two places, to make a new one or change
 * one that is there; its route network, built again when a place changes or
 * the traveller asks; and deleting it. See docs/design/mine-reiser.md.
 */
export default function SavedTripScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  /** The trip as it is saved. Null for a new one. Undefined until the phone has been read. */
  const [saved, setSaved] = useState<SavedTrip | null | undefined>(undefined);
  const [network, setNetwork] = useState<Network | null>(null);
  const [recent, setRecent] = useState<Place[]>([]);
  const [name, setName] = useState('');
  const [ends, setEnds] = useState<TripEnds | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // The address names a trip that is not saved: one that has been deleted.
  const [gone, setGone] = useState(false);
  const work = useRef<AbortController | null>(null);

  useEffect(() => {
    let current = true;
    (async () => {
      const [trips, used] = await Promise.all([loadTrips(), loadRecentPlaces()]);
      const trip = tripOfRoute(trips, id);
      const built = trip ? await loadTripNetwork(trip.id) : null;
      if (!current) return;
      setGone(trip === null && id !== NEW_TRIP);
      setSaved(trip);
      setNetwork(built);
      setRecent(used);
      setName(trip?.name ?? '');
      setEnds(trip ? { from: trip.from, to: trip.to } : null);
    })();
    return () => {
      current = false;
      // Building that is under way is given up with the screen.
      work.current?.abort();
    };
  }, [id]);

  const change = saved !== undefined && ends ? placesChange(saved, ends) : 'none';
  const renamed = saved != null && ends !== null && tripName(name, ends) !== saved.name;
  const canSave = busy === null && ends !== null && (saved === null || change !== 'none' || renamed);

  /** Runs a piece of work the traveller waits for, with what went wrong told when it fails. */
  const during = async (what: Busy['what'], failure: string, task: (signal: AbortSignal, progress: (p: BuildProgress) => void) => Promise<void>) => {
    const current = new AbortController();
    work.current = current;
    setMessage(null);
    setConfirming(false);
    setBusy({ what, step: null });
    try {
      await task(current.signal, (progress) => setBusy({ what, step: progress.step }));
    } catch (error) {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where: `savedTrip.${what}` });
      setMessage(failure);
    }
    if (!current.signal.aborted) setBusy(null);
  };

  const save = () => {
    if (!ends || saved === undefined) return;
    void during('saving', 'Fikk ikke lagret reisen. Den er som før. Prøv igjen.', async (signal, onProgress) => {
      let next: Network | undefined;
      if (change === 'other') {
        next = await buildTripNetwork(ends, { entur: { signal }, onProgress });
        if (signal.aborted) return;
        if (!hasWay(next)) {
          setMessage('Fant ingen vei mellom stedene. Reisen er ikke lagret.');
          return;
        }
      } else if (change === 'turned' && saved) {
        const stored = await loadStoredTripNetwork(saved.id);
        next = stored ? turnedNetwork(stored) : undefined;
      }
      // The places are saved as the network has them, with the stops that are one stop found.
      const places = next?.ends ?? ends;
      await saveTrip({ id: saved?.id ?? newTripId(), name: tripName(name, places), from: places.from, to: places.to }, next);
      leave();
    });
  };

  const rebuild = () => {
    if (!saved) return;
    void during('building', 'Fikk ikke bygget rutenettet. Det forrige står. Prøv igjen.', async (signal, onProgress) => {
      const built = await buildTripNetwork({ from: saved.from, to: saved.to }, { entur: { signal }, onProgress });
      if (signal.aborted) return;
      await saveTripNetwork(saved.id, built);
      setNetwork(await loadTripNetwork(saved.id));
    });
  };

  const remove = () => {
    if (!saved) return;
    void during('deleting', 'Fikk ikke slettet reisen. Prøv igjen.', async () => {
      await deleteTrip(saved.id);
      leave();
    });
  };

  const muted = [styles.body, { color: theme.textSecondary }];
  const hint = [styles.label, styles.hint, { color: theme.textMuted }];
  const working = busy !== null;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title={saved === undefined ? '' : saved ? saved.name : gone ? 'Reisen finnes ikke' : 'Ny reise'} />
      {gone && <Text style={[styles.body, styles.gone, { color: theme.textSecondary }]}>Reisen er slettet. Gå tilbake til Mine reiser for å lage en ny.</Text>}
      {saved !== undefined && !gone && (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={[styles.field, { borderColor: theme.border }]}>
            <Text style={[styles.label, styles.fieldLabel, { color: theme.textMuted }]}>Navn</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={ends?.to.name ?? 'For eksempel Jobb'}
              placeholderTextColor={theme.textMuted}
              autoCorrect={false}
              accessibilityLabel="Navn"
              style={[styles.input, { color: theme.text }]}
            />
          </View>

          <PlaceFields from={saved?.from ?? null} to={saved?.to ?? null} leaveEmpty recent={recent} mayLocate={false} onPicked={setEnds} />
          <Text style={hint}>
            Før kl. {BACK_FROM_HOUR} åpner forsiden reisen fra «Fra» til «Til», og etterpå motsatt vei. «Snu» på forsiden bytter retning.
          </Text>

          <Pressable
            onPress={save}
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            style={[styles.button, { borderColor: theme.border, backgroundColor: theme.cardHighlight }, !canSave && styles.dimmed]}>
            <Text style={[styles.body, styles.strong, { color: theme.text }]}>
              {busy?.what === 'saving' ? (busy.step ? STEPS[busy.step] : 'Lagrer…') : 'Lagre'}
            </Text>
          </Pressable>
          {change === 'other' && !working && <Text style={hint}>Rutenettet bygges for de nye stedene når du lagrer. Det tar noen sekunder.</Text>}
          {message && <Text style={[styles.label, styles.hint, { color: theme.marginMissed }]}>{message}</Text>}

          {saved && (
            <>
              <Text style={[styles.heading, { color: theme.text }]}>Rutenettet</Text>
              {network ? (
                <View style={[styles.card, { borderColor: theme.border }]}>
                  <Row label="Linjer" value={String(network.lines.length)} />
                  <Row label="Holdeplasser" value={String(network.stops.length)} />
                  <Row label="Raskest fram, uten venting" value={minutes(network.fastestSeconds.toWork)} />
                  <Row label="Raskest tilbake, uten venting" value={minutes(network.fastestSeconds.fromWork)} />
                  <Row label="Bygget" value={`${shortDate(network.builtAt)} ${formatClock(network.builtAt)}`} />
                  <Row label="Rutetider fra" value={network.date} />
                  <Text style={[styles.label, styles.lines, { color: theme.textMuted }]}>{network.lines.join(' · ')}</Text>
                </View>
              ) : (
                <Text style={muted}>Rutenettet er ikke bygget ennå. Kortene på forsiden kommer fra søk i det.</Text>
              )}
              <Pressable
                onPress={rebuild}
                disabled={working}
                accessibilityRole="button"
                accessibilityState={{ disabled: working }}
                style={[styles.button, { borderColor: theme.border }, working && styles.dimmed]}>
                <Text style={[styles.body, { color: theme.text }]}>
                  {busy?.what === 'building' ? STEPS[busy.step ?? 'lines'] : network ? 'Bygg rutenettet på nytt' : 'Bygg rutenettet'}
                </Text>
              </Pressable>
              <Text style={hint}>For når ruteplanen endrer seg. Henter omtrent en halv megabyte fra Entur og tar noen sekunder.</Text>

              {confirming ? (
                <View style={[styles.card, styles.confirm, { borderColor: theme.marginMissed }]}>
                  <Text style={[styles.body, { color: theme.text }]}>Er du sikker på at du vil slette «{saved.name}»? Rutenettet slettes sammen med reisen.</Text>
                  <View style={styles.choices}>
                    <Pressable onPress={remove} accessibilityRole="button" style={[styles.choice, { borderColor: theme.marginMissed }]}>
                      <Text style={[styles.body, styles.strong, { color: theme.marginMissed }]}>Slett</Text>
                    </Pressable>
                    <Pressable onPress={() => setConfirming(false)} accessibilityRole="button" style={[styles.choice, { borderColor: theme.border }]}>
                      <Text style={[styles.body, { color: theme.text }]}>Avbryt</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={() => setConfirming(true)}
                  disabled={working}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: working }}
                  style={[styles.button, styles.delete, { borderColor: theme.marginMissed }, working && styles.dimmed]}>
                  <Text style={[styles.body, { color: theme.marginMissed }]}>{busy?.what === 'deleting' ? 'Sletter…' : 'Slett reisen'}</Text>
                </Pressable>
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.body, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.body, styles.value, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.five },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  strong: { fontWeight: '500' },
  hint: { marginTop: Spacing.two },
  heading: { fontSize: FontSize.body, lineHeight: 19, fontWeight: '500', marginTop: Spacing.five, marginBottom: Spacing.two },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.control, paddingHorizontal: Spacing.two },
  fieldLabel: { width: 36 },
  // Sixteen points and up, so that the browser on a phone does not zoom in on the field.
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: Radius.card, paddingVertical: 10, paddingHorizontal: Spacing.three, gap: Spacing.one },
  row: { flexDirection: 'row', justifyContent: 'space-between', columnGap: Spacing.two },
  value: { fontVariant: ['tabular-nums'] },
  lines: { marginTop: Spacing.two },
  button: {
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    marginTop: Spacing.three,
  },
  delete: { marginTop: Spacing.five },
  confirm: { marginTop: Spacing.five, gap: Spacing.three },
  choices: { flexDirection: 'row', gap: Spacing.two },
  choice: { flex: 1, alignItems: 'center', borderWidth: 1, borderRadius: Radius.control, paddingVertical: Spacing.two },
  dimmed: { opacity: 0.5 },
  gone: { paddingHorizontal: Spacing.four },
});

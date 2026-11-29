import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { networkLine, placesLine } from '@/core/saved-trips';
import { isAborted } from '@/entur/client';
import { useActive } from '@/hooks/use-active';
import { useTheme } from '@/hooks/use-theme';
import { log } from '@/logging/logger';
import type { SavedTrip } from '@/model/types';
import { AIRPORT_COACH, lineEntry, withExcluded, withoutExcluded } from '@/network/lines';
import { loadExcludedLines, saveExcludedLines } from '@/storage/excluded-lines';
import { rebuildStale, staleTrips } from '@/storage/rebuild';
import { loadNetworkSummary, loadTrips, type NetworkSummary } from '@/storage/trips';

interface Shown {
  trips: SavedTrip[];
  /** What is noted of the network of each trip. The networks themselves are not read for the list. */
  networks: Record<string, NetworkSummary | null>;
  excluded: string[];
  /** The trips whose network was built with another list of lines than the one that stands. */
  stale: string[];
}

async function read(): Promise<Shown> {
  const [trips, excluded] = await Promise.all([loadTrips(), loadExcludedLines()]);
  const networks: Record<string, NetworkSummary | null> = {};
  for (const trip of trips) networks[trip.id] = await loadNetworkSummary(trip.id);
  return { trips, networks, excluded, stale: (await staleTrips(trips)).map((trip) => trip.id) };
}

/**
 * "Mine reiser", behind the cog wheel: the trips the traveller has saved, each
 * opened by a press, a new one, and the lines they never want in any trip.
 * See docs/design/mine-reiser.md.
 */
export default function SavedTripsScreen() {
  const theme = useTheme();
  const active = useActive();
  const [shown, setShown] = useState<Shown | null>(null);
  const [text, setText] = useState('');
  const [building, setBuilding] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!active) return;
    let current = true;
    read().then((found) => {
      if (current) setShown(found);
    });
    return () => {
      current = false;
    };
  }, [active]);

  /** Builds again the networks the list has changed under. A change made meanwhile starts it over. */
  const bringUpToDate = useCallback(async () => {
    run.current?.abort();
    const current = new AbortController();
    run.current = current;
    setBuilding(true);
    setFailed(false);
    try {
      await rebuildStale(await loadTrips(), { entur: { signal: current.signal } });
    } catch (error) {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where: 'rebuildStale' });
      setFailed(true);
    }
    if (current.signal.aborted) return;
    setShown(await read());
    setBuilding(false);
  }, []);

  const changeExcluded = async (next: string[]) => {
    if (!shown || next === shown.excluded) return;
    setShown({ ...shown, excluded: next });
    await saveExcludedLines(next);
    await bringUpToDate();
  };
  const add = (entry: string) => {
    if (!shown || !lineEntry(entry)) return;
    setText('');
    void changeExcluded(withExcluded(shown.excluded, entry));
  };

  const muted = [styles.body, { color: theme.textSecondary }];
  const stale = shown ? shown.stale.length > 0 : false;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Mine reiser" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {shown?.trips.length === 0 && <Text style={muted}>Du har ingen lagrede reiser.</Text>}

        {shown?.trips.map((trip) => (
          <Pressable
            key={trip.id}
            onPress={() => router.push({ pathname: '/mine-reiser/[id]', params: { id: trip.id } })}
            accessibilityRole="button"
            accessibilityHint="Åpner reisen"
            style={[styles.card, { borderColor: theme.border }]}>
            <View style={styles.cardText}>
              <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                {trip.name}
              </Text>
              <Text style={muted} numberOfLines={1}>
                {placesLine(trip)}
              </Text>
              <Text style={[styles.label, { color: theme.textMuted }]}>{networkLine(shown.networks[trip.id] ?? null)}</Text>
            </View>
            <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
          </Pressable>
        ))}

        {shown && (
          <Pressable onPress={() => router.push('/mine-reiser/ny')} accessibilityRole="button" style={[styles.button, { borderColor: theme.border }]}>
            <Text style={[styles.body, { color: theme.text }]}>Ny reise</Text>
          </Pressable>
        )}

        {shown && (
          <>
            <Text style={[styles.heading, { color: theme.text }]}>Linjer du aldri vil ha</Text>
            <Text style={[styles.label, { color: theme.textMuted }]}>Gjelder alle reisene, også «Annen». Rutenettene bygges på nytt når listen endres.</Text>

            {shown.excluded.length === 0 && <Text style={[muted, styles.gap]}>Ingen linjer er holdt ute.</Text>}
            {shown.excluded.map((entry) => (
              <View key={entry} style={[styles.line, { borderBottomColor: theme.borderSoft }]}>
                <Text style={[styles.body, styles.lineText, { color: theme.text }]}>{entry}</Text>
                <Pressable onPress={() => void changeExcluded(withoutExcluded(shown.excluded, entry))} accessibilityRole="button" accessibilityLabel={`Fjern ${entry}`} hitSlop={8}>
                  <Text style={[styles.body, { color: theme.textSecondary }]}>Fjern</Text>
                </Pressable>
              </View>
            ))}

            <View style={styles.add}>
              <TextInput
                value={text}
                onChangeText={setText}
                onSubmitEditing={() => add(text)}
                placeholder="Linje, for eksempel 23E"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                accessibilityLabel="Linje som skal holdes ute"
                style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              />
              <Pressable
                onPress={() => add(text)}
                disabled={!lineEntry(text)}
                accessibilityRole="button"
                accessibilityState={{ disabled: !lineEntry(text) }}
                style={[styles.small, { borderColor: theme.border }, !lineEntry(text) && styles.dimmed]}>
                <Text style={[styles.body, { color: theme.text }]}>Legg til</Text>
              </Pressable>
            </View>
            {!shown.excluded.includes(AIRPORT_COACH) && (
              <Pressable onPress={() => add(AIRPORT_COACH)} accessibilityRole="button" style={[styles.button, { borderColor: theme.border }]}>
                <Text style={[styles.body, { color: theme.text }]}>Legg til Flybussen</Text>
              </Pressable>
            )}

            {building && <Text style={[styles.label, styles.gap, { color: theme.textMuted }]}>Bygger rutenettene på nytt… Tar noen sekunder per reise.</Text>}
            {!building && stale && (
              <View style={styles.gap}>
                <Text style={[styles.label, { color: failed ? theme.marginMissed : theme.textMuted }]}>
                  {failed ? 'Fikk ikke bygget rutenettene på nytt.' : 'Listen er endret siden rutenettene ble bygget.'} Linjene på listen er ute av kortene uansett, men en linje du har
                  fjernet fra listen, kommer først tilbake når rutenettet er bygget på nytt.
                </Text>
                <Pressable onPress={() => void bringUpToDate()} accessibilityRole="button" style={[styles.button, { borderColor: theme.border }]}>
                  <Text style={[styles.body, { color: theme.text }]}>{failed ? 'Prøv igjen' : 'Bygg på nytt'}</Text>
                </Pressable>
              </View>
            )}
          </>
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
  name: { fontSize: FontSize.body, lineHeight: 19, fontWeight: '500' },
  heading: { fontSize: FontSize.body, lineHeight: 19, fontWeight: '500', marginTop: Spacing.five, marginBottom: Spacing.one },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.card,
    paddingVertical: 10,
    paddingHorizontal: Spacing.three,
    marginBottom: Spacing.two,
  },
  cardText: { flex: 1, minWidth: 0, gap: 2 },
  chevron: { fontSize: 20 },
  gap: { marginTop: Spacing.three },
  button: {
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    marginTop: Spacing.two,
  },
  small: { borderWidth: 1, borderRadius: Radius.control, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
  dimmed: { opacity: 0.5 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: 1, minHeight: 44 },
  lineText: { flex: 1, minWidth: 0 },
  add: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.three },
  // Sixteen points and up, so that the browser on a phone does not zoom in on the field.
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 8, paddingHorizontal: Spacing.two, borderWidth: 1, borderRadius: Radius.control },
});

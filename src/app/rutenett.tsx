import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { formatClock } from '@/core/time';
import { useTheme } from '@/hooks/use-theme';
import { log } from '@/logging/logger';
import { buildNetwork, type BuildProgress } from '@/network/build';
import type { Network } from '@/network/types';
import { loadNetwork, saveNetwork } from '@/storage/network';

const STEPS: Record<BuildProgress['step'], string> = {
  lines: 'Henter linjene…',
  journeys: 'Finner en avgang per linjevariant…',
  times: 'Henter kjøretidene…',
  delimiting: 'Velger linjene som fører fram…',
  stops: 'Henter holdeplassnavnene…',
};

const minutes = (seconds: number | null) => (seconds === null ? 'ingen vei' : `${Math.round(seconds / 60)} min`);

/**
 * Round one of the mapping: builds the route network between home and work
 * and shows what is in it. Nothing uses the network yet; the cards still come
 * from the saved alternatives. See docs/plan.md, "Rutenettet".
 */
export default function NetworkScreen() {
  const theme = useTheme();
  const [network, setNetwork] = useState<Network | null>(null);
  const [step, setStep] = useState<BuildProgress['step'] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    loadNetwork().then((saved) => {
      if (current) setNetwork(saved);
    });
    return () => {
      current = false;
    };
  }, []);

  const build = async () => {
    setMessage(null);
    setStep('lines');
    try {
      const built = await buildNetwork({ onProgress: (progress) => setStep(progress.step) });
      setNetwork(built);
      await saveNetwork(built);
    } catch (error) {
      log.error(error, { where: 'buildNetwork' });
      setMessage('Fikk ikke bygget rutenettet. Prøv igjen.');
    } finally {
      setStep(null);
    }
  };

  const muted = [styles.body, { color: theme.textSecondary }];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Rutenett" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={muted}>
          Rutenettet er linjene som kan inngå i en reise mellom hjem og jobb, slik de kjører i terrenget, uten avgangstider. Det
          brukes ikke til kortene ennå.
        </Text>

        {network ? (
          <View style={[styles.card, { borderColor: theme.border }]}>
            <Row label="Linjer" value={String(network.lines.length)} />
            <Row label="Holdeplasser" value={String(network.stops.length)} />
            <Row label="Raskest til jobb, uten venting" value={minutes(network.fastestSeconds.toWork)} />
            <Row label="Raskest fra jobb, uten venting" value={minutes(network.fastestSeconds.fromWork)} />
            <Row label="Bygget" value={`${network.builtAt.slice(0, 10)} ${formatClock(network.builtAt)}`} />
            <Row label="Rutetider fra" value={network.date} />
            <Text style={[styles.label, styles.lines, { color: theme.textMuted }]}>{network.lines.join(' · ')}</Text>
          </View>
        ) : (
          <Text style={[muted, styles.gap]}>Rutenettet er ikke bygget ennå.</Text>
        )}

        <Pressable
          onPress={build}
          disabled={step !== null}
          accessibilityRole="button"
          accessibilityState={{ disabled: step !== null }}
          style={[styles.button, { borderColor: theme.border }, step !== null && styles.dimmed]}>
          <Text style={[styles.body, { color: theme.text }]}>{step ? STEPS[step] : network ? 'Bygg på nytt' : 'Bygg rutenettet'}</Text>
        </Pressable>
        {message && <Text style={[styles.label, styles.gap, { color: theme.marginMissed }]}>{message}</Text>}
        <Text style={[styles.label, styles.gap, { color: theme.textMuted }]}>
          Henter omtrent en halv megabyte fra Entur og tar noen sekunder.
        </Text>
      </ScrollView>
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
  card: { borderWidth: 1, borderRadius: Radius.card, paddingVertical: 10, paddingHorizontal: Spacing.three, marginTop: Spacing.three, gap: Spacing.one },
  row: { flexDirection: 'row', justifyContent: 'space-between', columnGap: Spacing.two },
  value: { fontVariant: ['tabular-nums'] },
  lines: { marginTop: Spacing.two },
  gap: { marginTop: Spacing.two },
  button: {
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    marginTop: Spacing.three,
  },
  dimmed: { opacity: 0.5 },
});

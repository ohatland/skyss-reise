import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Radius, Spacing } from '@/constants/theme';
import type { DepartureMarking } from '@/core/departure-marking';
import {
  boardingText,
  cardLabels,
  cardLines,
  type CardLine,
  firstRide,
  missedTransferText,
  rowKey,
  LEFT_WORD,
  startsWalking,
  transferSpoken,
  typicalDelayText,
  walkMinutes,
  walkText,
} from '@/core/front-page';
import { arrivalLabel, rowsOnBoard } from '@/core/on-board';
import { formatClock } from '@/core/time';
import { formatMargin, type MarginStatus } from '@/core/transfer';
import type { PlannedTrip, RideRow } from '@/core/trips';
import { useTheme } from '@/hooks/use-theme';

type ThemeValues = ReturnType<typeof useTheme>;

interface Props {
  trip: PlannedTrip;
  /** The top card, which stands out only by a faint background. */
  best: boolean;
  /** "Avgang …" and "Fremme …" above the times. */
  showLabels: boolean;
  /** "Rute", "Holdeplass" and "Overgangstid" above the table. */
  showColumnHeadings: boolean;
  /**
   * On board, as in docs/design/om-bord.html: only the arrival, large, with
   * "Fremme …" above it, and the rows after the vehicle the traveller is on.
   */
  onBoard?: boolean;
  /** The moment the card is for, ISO 8601. With it, the first vehicle shows how long there is until it leaves. */
  now?: string;
  /**
   * On board, while the traveller waits at a stop: the vehicle waited for
   * shows how long there is until it leaves, counted from `now`.
   */
  waiting?: boolean;
}

/** One trip, laid out as in docs/design/for-avreise.html, or on board as in docs/design/om-bord.html. */
export function TripCard({ trip, best, showLabels, showColumnHeadings, onBoard = false, now, waiting = false }: Props) {
  const theme = useTheme();
  const walking = startsWalking(trip);
  const first = firstRide(trip);
  const typical = onBoard ? null : typicalDelayText(trip);
  const missed = missedTransferText(trip);
  // One line per vehicle. The walks have no rows of their own: each stands small under the time of the vehicle walked to.
  const { lines, endWalk } = cardLines(onBoard ? rowsOnBoard(trip) : trip.rows, onBoard && !waiting ? null : (now ?? null), onBoard && waiting);

  return (
    <View
      style={[styles.card, { borderColor: theme.border }, best && { backgroundColor: theme.cardHighlight }]}
      accessible
      accessibilityLabel={onBoard ? describeOnBoard(trip) : describe(trip)}>
      {onBoard ? (
        <>
          {showLabels && <Text style={[styles.label, { color: theme.textMuted }]}>{arrivalLabel(trip)}</Text>}
          <Text style={[styles.time, styles.arrival, { color: theme.text }]}>{formatClock(trip.arrival)}</Text>
        </>
      ) : (
        <BeforeDepartureTimes trip={trip} showLabels={showLabels} theme={theme} />
      )}

      {lines.length > 0 && (
        <View style={[styles.table, { borderTopColor: theme.borderSoft }]}>
          {showColumnHeadings && (
            <View style={styles.row}>
              <Text style={[styles.label, styles.route, { color: theme.textMuted }]}>Rute</Text>
              <Text style={[styles.label, styles.stop, { color: theme.textMuted }]}>Holdeplass</Text>
              <Text style={[styles.label, styles.right, { color: theme.textMuted }]}>Overgangstid</Text>
            </View>
          )}
          {lines.map((line, index) => (
            <Row key={rowKey(line.row, index)} line={line} departureUnder={!onBoard && walking && line.row === first} theme={theme} />
          ))}
        </View>
      )}
      {endWalk && (
        <View style={[styles.transferWalk, styles.endWalk]}>
          <WalkIcon running={false} color={theme.textMuted} />
          <Text style={[styles.label, { color: theme.textMuted }]}>
            {walkMinutes(endWalk.seconds)} min {walkText(endWalk)}
          </Text>
        </View>
      )}

      {missed && <Text style={[styles.label, styles.typical, { color: theme.textMuted }]}>{missed}</Text>}
      {typical && <Text style={[styles.label, styles.typical, { color: theme.textMuted }]}>{typical}</Text>}
    </View>
  );
}

/** The two large times before departure: the start on the left, the arrival on the right. */
function BeforeDepartureTimes({ trip, showLabels, theme }: { trip: PlannedTrip; showLabels: boolean; theme: ThemeValues }) {
  const labels = cardLabels(trip);
  const walking = startsWalking(trip);
  return (
    <>
      {showLabels && (
        <View style={styles.spread}>
          <Text style={[styles.label, styles.shrink, { color: theme.textMuted }]}>{labels.start}</Text>
          <Text style={[styles.label, styles.shrink, { color: theme.textMuted }]}>{labels.end}</Text>
        </View>
      )}
      <View style={styles.spread}>
        {walking ? (
          <Text style={[styles.time, { color: theme.text }]}>{formatClock(trip.leaveAt!)}</Text>
        ) : (
          <View style={styles.baseline}>
            <Text style={[styles.time, { color: theme.text }]}>{formatClock(trip.departure.expected)}</Text>
            {trip.left ? (
              <Text style={[styles.label, styles.besideTime, { color: theme.textMuted }]}>{LEFT_WORD}</Text>
            ) : (
              <BigMarking marking={trip.departureMarking} theme={theme} />
            )}
          </View>
        )}
        <Text style={[styles.time, styles.arrival, { color: theme.text }]}>{formatClock(trip.arrival)}</Text>
      </View>
    </>
  );
}

function Row({ line, departureUnder, theme }: { line: CardLine; departureUnder: boolean; theme: ThemeValues }) {
  const { row, margin, walk } = line;
  const walkColor = walk?.longerThanTransfer ? theme.marginTight : theme.textMuted;
  return (
    <View style={styles.row}>
      <Text style={[styles.body, styles.route, styles.strong, { color: theme.text }]}>{row.line}</Text>
      <View style={styles.stop}>
        <Text style={[styles.body, { color: theme.textSecondary }]}>{boardingText(row)}</Text>
        {departureUnder && <SmallDeparture row={row} theme={theme} />}
      </View>
      <View style={styles.right}>
        {margin && (
          <Text style={[styles.margin, styles.rightText, styles.numbers, { color: marginColor(margin.status, theme), fontWeight: theme.marginWeight }]}>
            {formatMargin(margin.seconds)}
          </Text>
        )}
        {/* The walk to this vehicle: not a row of its own, and yellow with a running person when it is longer than the time there is. */}
        {walk && (
          <View style={styles.transferWalk}>
            <WalkIcon running={walk.longerThanTransfer} color={walkColor} />
            <Text style={[styles.label, styles.numbers, { color: walkColor }]}>{walk.time}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** A walking person, or a running one when the traveller has to run. */
function WalkIcon({ running, color }: { running: boolean; color: string }) {
  return (
    <SymbolView
      name={running ? { ios: 'figure.run', android: 'directions_run', web: 'directions_run' } : { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' }}
      size={12}
      tintColor={color}
      fallback={<Text style={[styles.label, { color }]}>{running ? 'løp' : 'gange'}</Text>}
    />
  );
}

/** The marking beside the large departure time: struck timetable time, "sanntid" or "rutetid". */
function BigMarking({ marking, theme }: { marking: DepartureMarking; theme: ThemeValues }) {
  if (marking.kind === 'deviation') {
    return <Text style={[styles.struck, styles.numbers, { color: theme.textMuted }]}>{marking.scheduledClock}</Text>;
  }
  return (
    <Text style={[styles.label, styles.besideTime, { color: theme.textMuted }]}>
      {marking.kind === 'realtime' ? 'sanntid' : 'rutetid'}
    </Text>
  );
}

/** "går 15:37, sanntid" under the stop, when the large time is when to leave the address. */
function SmallDeparture({ row, theme }: { row: RideRow; theme: ThemeValues }) {
  const clock = formatClock(row.departure.expected);
  return (
    <Text style={[styles.label, styles.numbers, { color: theme.textMuted }]}>
      går {clock}
      {row.marking.kind === 'deviation' ? (
        <>
          {' '}
          <Text style={styles.struckSmall}>{row.marking.scheduledClock}</Text>
        </>
      ) : row.marking.kind === 'realtime' ? (
        ', sanntid'
      ) : (
        ', rutetid'
      )}
    </Text>
  );
}

function marginColor(status: MarginStatus, theme: ThemeValues): string {
  if (status === 'good') return theme.marginGood;
  if (status === 'tight') return theme.marginTight;
  return theme.marginMissed;
}

/** One sentence for screen readers, since the card is read as a whole. */
function describe(trip: PlannedTrip): string {
  const { start, end } = cardLabels(trip);
  const startTime = trip.left
    ? `${formatClock(trip.departure.expected)}, ${LEFT_WORD}`
    : formatClock(trip.leaveAt ?? trip.departure.expected);
  const rides = trip.rows
    .filter((row): row is RideRow => row.kind === 'ride')
    .map((row) =>
      row.transfer ? `${row.line} fra ${row.from.name}, ${transferSpoken(row.transfer)}` : `${row.line} fra ${row.from.name}`,
    );
  const missed = missedTransferText(trip);
  return [`${start} ${startTime}`, `${end} ${formatClock(trip.arrival)}`, ...rides, ...(missed ? [missed] : [])].join('. ');
}

/** The same on board: the arrival, and the changes after the vehicle the traveller is on. */
function describeOnBoard(trip: PlannedTrip): string {
  const rides = rowsOnBoard(trip)
    .filter((row): row is RideRow => row.kind === 'ride')
    .map((row) => `${row.line} fra ${boardingText(row)}${row.transfer ? `, ${transferSpoken(row.transfer)}` : ''}`);
  const missed = missedTransferText(trip);
  return [`${arrivalLabel(trip)} ${formatClock(trip.arrival)}`, ...rides, ...(missed ? [missed] : [])].join('. ');
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: Radius.card,
    paddingVertical: 10,
    paddingHorizontal: Spacing.three,
    marginTop: Spacing.two,
  },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', columnGap: Spacing.two },
  // An address can be long: the two labels share the width.
  shrink: { flexShrink: 1 },
  baseline: { flexDirection: 'row', alignItems: 'baseline' },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  body: { fontSize: FontSize.body, lineHeight: 19 },
  strong: { fontWeight: '500' },
  numbers: { fontVariant: ['tabular-nums'] },
  time: { fontSize: FontSize.time, lineHeight: 26, fontVariant: ['tabular-nums'] },
  arrival: { fontWeight: '500' },
  besideTime: { marginLeft: 6 },
  struck: { fontSize: FontSize.body, textDecorationLine: 'line-through', marginLeft: 6 },
  struckSmall: { textDecorationLine: 'line-through' },
  table: {
    marginTop: Spacing.two,
    paddingTop: 6,
    borderTopWidth: 1,
    gap: Spacing.half,
  },
  row: { flexDirection: 'row', alignItems: 'baseline', columnGap: Spacing.two },
  route: { width: 36 },
  stop: { flex: 1, minWidth: 0 },
  right: { width: 76, textAlign: 'right' },
  rightText: { textAlign: 'right' },
  transferWalk: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', columnGap: 2 },
  endWalk: { justifyContent: 'flex-start', marginTop: 6 },
  margin: { fontSize: FontSize.margin, lineHeight: 20 },
  typical: { marginTop: 6 },
});

import { osloOffsetMinutes } from '@/core/oslo-time';
import { formatClock } from '@/core/time';
import { formatMargin, marginStatus, type MarginStatus } from '@/core/transfer';
import type { PlannedTrip, RideRow, Transfer, TripRow, WalkRow } from '@/core/trips';
import { HERE, WORK } from '@/model/places';
import { placeRef, type StopRef, type TripId, type TripTypeId } from '@/model/types';

/**
 * How long a trip stays on the front page after its first vehicle has left.
 * The traveller put it as five minutes on 28 November 2026, after boarding
 * a bus and finding it gone from the list.
 */
export const JUST_LEFT_SECONDS = 5 * 60;

/** Before this hour, Norwegian time, the app opens on "Til jobb"; from it, on "Fra jobb". */
export const TO_WORK_BEFORE_HOUR = 12;

/**
 * The trip type the front page opens on until the position is known: to work
 * in the morning, from work after noon.
 */
export function defaultTripType(now: Date): TripTypeId {
  const osloHour = new Date(now.getTime() + osloOffsetMinutes(now) * 60_000).getUTCHours();
  return osloHour < TO_WORK_BEFORE_HOUR ? 'toWork' : 'fromWork';
}

/** What the front page was asked to show: the trip of a route parameter, or that of the time of day when it names none. */
export function tripOfParam(param: string | undefined, now: Date): TripId {
  return param === 'toWork' || param === 'fromWork' || param === 'oneOff' ? param : defaultTripType(now);
}

/** The names that are common nouns, and are written with a small letter within a text: "Gå fra jobb", "Gå fra min posisjon". */
const COMMON_NOUNS = new Set([WORK, HERE].map((place) => placeRef(place).id));

/** "jobb" for the traveller's work, the name of the stop or address otherwise. */
export function placeName(ref: StopRef): string {
  return COMMON_NOUNS.has(ref.id) ? ref.name.toLowerCase() : ref.name;
}

/** The first vehicle of a trip. Every planned trip has one. */
export function firstRide(trip: PlannedTrip): RideRow | undefined {
  return trip.rows.find((row): row is RideRow => row.kind === 'ride');
}

/**
 * What the large time on the left is: when to leave the address ("Gå fra jobb"),
 * or the first vehicle's departure when the trip starts at a stop. A trip whose
 * first vehicle has left shows when it left, and one the traveller should have
 * set out for shows when the vehicle leaves, also where it starts with a walk.
 */
export function startsWalking(trip: PlannedTrip): boolean {
  return trip.leaveAt !== null && !trip.left && !trip.late;
}

/** The word beside the time of a first vehicle that has left: "07:10 passert". The traveller's word, 28 November 2026. */
export const LEFT_WORD = 'passert';

/** The small labels above the two large times of a card. */
export function cardLabels(trip: PlannedTrip): { start: string; end: string } {
  const start = startsWalking(trip)
    ? `Gå fra ${placeName(trip.from)}`
    : `Avgang ${firstRide(trip)?.from.name ?? placeName(trip.from)}`;
  return { start, end: `Fremme ${placeName(trip.to)}` };
}

/**
 * Whether the labels above the times go on every card: only when the cards
 * start or end at different places. Otherwise they stand on the first card.
 */
export function labelsOnEveryCard(trips: PlannedTrip[]): boolean {
  const labels = new Set(trips.map((trip) => JSON.stringify(cardLabels(trip))));
  return labels.size > 1;
}

/** Whole minutes for a walk, at least one. Seconds are only shown for transfer times. */
export function walkMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

/** The middle column of a walking row: "til Grana", "fra Blomsterdalen", "fra Grana til Birkelandsskiftet". */
export function walkText(row: WalkRow): string {
  if (row.position === 'start') return `til ${placeName(row.to)}`;
  if (row.position === 'end') return `fra ${placeName(row.from)}`;
  return `fra ${placeName(row.from)} til ${placeName(row.to)}`;
}

/** The stop a vehicle is boarded at, with its platform where there is one. */
export function boardingText(row: RideRow): string {
  return row.fromPlatform ? `${row.from.name}, plattform ${row.fromPlatform}` : row.from.name;
}

/** A walk between platforms shorter than this is not shown under the transfer time. */
export const SHOWN_WALK_MIN_SECONDS = 30;

/** The small line under a transfer time: the walk between the platforms, which is not taken off the transfer time. */
export interface TransferWalkLine {
  /** The walking time as the transfer time is written: "2:32". */
  time: string;
  /** The walk is longer than the transfer time, so the traveller has to hurry. The line is then yellow. */
  longerThanTransfer: boolean;
}

/**
 * What to show under a transfer time: the walk between the platforms, where
 * it is not taken off the transfer time and is half a minute or more. Null
 * for a walk between two stops, which has a row of its own and is taken off,
 * and where there is no walk or one too short to tell. Decided by the
 * traveller on 28 November 2026.
 */
export function transferWalkLine(transfer: Transfer): TransferWalkLine | null {
  if (transfer.walkCounted || transfer.walkSeconds < SHOWN_WALK_MIN_SECONDS) return null;
  return { time: formatMargin(transfer.walkSeconds), longerThanTransfer: transfer.walkSeconds > transfer.marginSeconds };
}

/** One vehicle of a card as it is laid out: its row, the time in the right column, and the walk to it. */
export interface CardLine {
  row: RideRow;
  /**
   * The transfer time to this vehicle. For the first vehicle before departure
   * it is the time until it leaves, so that the traveller sees how long there
   * is. Null where there is nothing to tell: on board, or when it has left.
   */
  margin: { seconds: number; status: MarginStatus } | null;
  /** The walk to this vehicle, shown small under the time: from the address, between two stops, or between platforms. */
  walk: TransferWalkLine | null;
}

/**
 * The rows of a card with the walks folded in: one line per vehicle, and no
 * rows of their own for walking. The walk to a vehicle stands under its time,
 * and the walk from the last stop to the address is given apart. `now` is the
 * moment the card is for; without it the first vehicle has no time to tell.
 *
 * With `waiting`, the traveller stands at a stop and the first line is the
 * vehicle they wait for. Its time is then how long there is until it leaves,
 * counted from `now`, and not the transfer time from when they got off, which
 * would stand still while they wait.
 */
export function cardLines(rows: TripRow[], now: string | null, waiting = false): { lines: CardLine[]; endWalk: WalkRow | null } {
  const lines: CardLine[] = [];
  let walked = 0;
  let endWalk: WalkRow | null = null;
  for (const row of rows) {
    if (row.kind === 'walk') {
      if (row.position === 'end') endWalk = row;
      else walked += row.seconds;
      continue;
    }
    const walkLine = (longerThan: number | null): TransferWalkLine | null =>
      walked >= SHOWN_WALK_MIN_SECONDS ? { time: formatMargin(walked), longerThanTransfer: longerThan !== null && walked > longerThan } : null;
    const untilItLeaves = now && lines.length === 0 ? (new Date(row.departure.expected).getTime() - new Date(now).getTime()) / 1000 : null;
    if (row.transfer && waiting && untilItLeaves !== null && untilItLeaves >= 0) {
      const walk = walked > 0 ? walkLine(untilItLeaves) : transferWalkLine({ ...row.transfer, marginSeconds: untilItLeaves });
      lines.push({ row, margin: { seconds: untilItLeaves, status: marginStatus(untilItLeaves) }, walk });
    } else if (row.transfer) {
      // A walk between two stops is taken off the transfer time already, so it never calls for running here.
      lines.push({ row, margin: { seconds: row.transfer.marginSeconds, status: row.transfer.status }, walk: walked > 0 ? walkLine(null) : transferWalkLine(row.transfer) });
    } else {
      const shown = untilItLeaves !== null && untilItLeaves >= 0 ? untilItLeaves : null;
      lines.push({ row, margin: shown === null ? null : { seconds: shown, status: marginStatus(shown) }, walk: walkLine(shown) });
    }
    walked = 0;
  }
  return { lines, endWalk };
}

/** A transfer for the screen reader: "overgangstid 1:48, gange 2:32", the walk where it is shown. */
export function transferSpoken(transfer: Transfer): string {
  const walk = transferWalkLine(transfer);
  const how = walk?.longerThanTransfer ? 'gange, må løpes' : 'gange';
  return `overgangstid ${formatMargin(transfer.marginSeconds)}${walk ? `, ${how} ${walk.time}` : ''}`;
}

/** "Typisk fremme 6 min senere", or null when there is nothing to tell. */
export function typicalDelayText(trip: PlannedTrip): string | null {
  const minutes = trip.typicalArrivalDelay ? Math.round(trip.typicalArrivalDelay.p50Seconds / 60) : 0;
  return minutes > 0 ? `Typisk fremme ${minutes} min senere` : null;
}

/**
 * "Rekker du den ikke: fremme 08:29" for a trip with a transfer the forecast
 * says is missed: when the traveller is there by the next possible trip
 * onward. For the first such transfer of the trip. Null when no transfer is
 * missed, or there is no way on after it.
 */
export function missedTransferText(trip: PlannedTrip): string | null {
  for (const row of trip.rows) {
    if (row.kind === 'ride' && row.transfer?.status === 'missed') {
      return row.transfer.arrivalIfMissed ? `Rekker du den ikke: fremme ${formatClock(row.transfer.arrivalIfMissed)}` : null;
    }
  }
  return null;
}

/** A stable key for a row within its card. */
export function rowKey(row: TripRow, index: number): string {
  return row.kind === 'ride' ? `${row.serviceJourneyId}|${row.from.id}` : `walk|${row.from.id}|${row.to.id}|${index}`;
}

/**
 * The button that starts on board for a card: "Jeg er på 400 fra 07:09", the
 * line of the card's first vehicle and when it leaves. Null for a trip without one.
 */
export function boardButtonText(trip: PlannedTrip): string | null {
  const ride = firstRide(trip);
  return ride ? `Jeg er på ${ride.line} fra ${formatClock(ride.departure.expected)}` : null;
}

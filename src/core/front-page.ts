import { osloOffsetMinutes } from '@/core/oslo-time';
import { formatClock } from '@/core/time';
import { formatMargin } from '@/core/transfer';
import type { PlannedTrip, RideRow, Transfer, TripRow, WalkRow } from '@/engine/trips';
import type { StopRef, TripTypeId } from '@/model/types';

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

/** "jobb" for the traveller's own places, the stop's name otherwise. */
export function placeName(ref: StopRef): string {
  return ref.id.startsWith('place:') ? ref.name.toLowerCase() : ref.name;
}

/** The first vehicle of a trip. Every planned trip has one. */
export function firstRide(trip: PlannedTrip): RideRow | undefined {
  return trip.rows.find((row): row is RideRow => row.kind === 'ride');
}

/**
 * What the large time on the left is: when to leave the address ("Gå fra jobb"),
 * or the first vehicle's departure when the trip starts at a stop. A trip whose
 * first vehicle has left shows when it left, also where it started with a walk.
 */
export function startsWalking(trip: PlannedTrip): boolean {
  return trip.leaveAt !== null && !trip.left;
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

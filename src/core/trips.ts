import type { DepartureMarking } from '@/core/departure-marking';
import { PLAN_MIN_MARGIN_SECONDS, type MarginStatus } from '@/core/transfer';
import type { TypicalDelay } from '@/entur/calls';
import type { StopRef } from '@/model/types';

/**
 * A trip as the cards show it, and how cards are ranked against each other.
 * The search in the route network (`src/network/`) makes the trips; the front
 * page and on board lay them out.
 */

/** A time at a stop: the timetable, Entur's forecast, and Entur's real-time flag as given. */
export interface TimeAtStop {
  aimed: string;
  expected: string;
  /** Set by Entur also for vehicles that have not started. What to show is in the marking. */
  realtime: boolean;
}

/** A walk shown as a row of its own. */
export interface WalkRow {
  kind: 'walk';
  /** From the address to the first stop, from the last stop to the address, or between two stops on the way. */
  position: 'start' | 'between' | 'end';
  from: StopRef;
  to: StopRef;
  seconds: number;
}

/** How a change of vehicle looks with the forecasts as they are. */
export interface Transfer {
  /**
   * Transfer time: from the vehicle is there until the next one leaves. A walk
   * between two stops, which has a row of its own, is taken off. A walk between
   * platforms at one stop is not: the traveller runs when time is short.
   * Negative when the forecast says it is missed.
   */
  marginSeconds: number;
  status: MarginStatus;
  /** The walking time of the change: the traveller's own, otherwise Entur's, otherwise none. */
  walkSeconds: number;
  /**
   * Whether the walk is taken off the transfer time. True for a walk between
   * two stops. False for a walk between platforms at one stop, which is only
   * shown under the transfer time.
   */
  walkCounted: boolean;
  /**
   * When the traveller is there if this departure is missed and the next one
   * that the forecast says is caught is taken instead. Null when there is none.
   */
  arrivalIfMissed: string | null;
}

/** One vehicle the traveller rides, from where they board to where they get off. */
export interface RideRow {
  kind: 'ride';
  line: string;
  mode: string;
  destination: string;
  serviceJourneyId: string;
  date: string;
  from: StopRef;
  fromPlatform: string | null;
  to: StopRef;
  toPlatform: string | null;
  departure: TimeAtStop;
  arrival: TimeAtStop;
  /**
   * The small marking beside the departure time. Real time only for a vehicle
   * that is under way. One that has not started is on the timetable, whatever
   * Entur's flag says, or deviates from it where Entur expects another time.
   */
  marking: DepartureMarking;
  /** True once the vehicle has left the first stop of its journey. */
  started: boolean;
  /** No live forecast, but light rail or boat, whose timetable is taken as exact. */
  precise: boolean;
  predictionInaccurate: boolean;
  /** Entur's typical delay for this vehicle where the traveller boards and gets off. */
  typicalDelay: { departure: TypicalDelay | null; arrival: TypicalDelay | null };
  /** The change from the previous vehicle. Null for the first vehicle. */
  transfer: Transfer | null;
}

export type TripRow = WalkRow | RideRow;

/** One concrete trip: these vehicles, boarded and left at these stops, with the walking around them. */
export interface PlannedTrip {
  /** Identifies the trip by its vehicles and where they are boarded and left. */
  id: string;
  /**
   * Identifies the card the trip belongs to: its last vehicle, leaving out the
   * vehicles of the way between a stop near the address and the address.
   */
  cardKey: string;
  /** Every walk and vehicle in order. */
  rows: TripRow[];
  /** Where the trip starts and ends: the address where the traveller walks to or from it, otherwise the stop. */
  from: StopRef;
  to: StopRef;
  /** When the traveller must leave the address to catch the first vehicle. Null when the trip starts at a stop. */
  leaveAt: string | null;
  /**
   * The traveller should have set out already, and the first vehicle has not
   * left. The trip is offered all the same, since they may be on their way,
   * and tells when the vehicle leaves and not when to go.
   */
  late: boolean;
  /**
   * The first vehicle left its stop a moment ago. The trip is offered all the
   * same, since the traveller may be on it and about to say so.
   */
  left: boolean;
  /** The first vehicle's departure, with its marking. */
  departure: TimeAtStop;
  departureMarking: DepartureMarking;
  /** When the traveller is there, door to door: the last vehicle's arrival and any walk after it. */
  arrival: string;
  /** Whether the arrival is forecast for a last vehicle that is under way. */
  arrivalRealtime: boolean;
  /**
   * Travel time with the forecasts as they are, from leaving the address (or
   * the first departure) to being there. Not shown before departure; kept for
   * the traffic picture.
   */
  durationSeconds: number;
  /** The same trip by the timetable. */
  scheduledDurationSeconds: number;
  /**
   * Entur's typical delay for the last vehicle where the traveller gets off,
   * when that vehicle is not under way and so has no forecast of its own.
   * Null otherwise, for light rail and boat, and when the median is less than
   * a minute, since there is then nothing to tell.
   */
  typicalArrivalDelay: TypicalDelay | null;
}

/**
 * One card: the best of the trips that share a last vehicle, with the others
 * behind it. The vehicles of the way between a stop near the address and the
 * address do not count as the last, since that way is for the app to choose.
 */
export interface TripCard extends PlannedTrip {
  /** The other trips of the card, best first. */
  alternatives: PlannedTrip[];
}

/** The light rail and the boats keep their timetable. Entur has no real-time data for the light rail, and none is needed. */
const PRECISE_MODES = new Set(['tram', 'water']);

/** True for light rail and boat, whose timetable is taken as exact where there is no live forecast. */
export function keepsTimetable(mode: string): boolean {
  return PRECISE_MODES.has(mode);
}

const ms = (time: string) => new Date(time).getTime();

const rideRows = (trip: PlannedTrip) => trip.rows.flatMap((row) => (row.kind === 'ride' ? [row] : []));

/** The smallest transfer time of the trip; infinite when there is no transfer. */
function tightestMargin(trip: PlannedTrip): number {
  return Math.min(...rideRows(trip).flatMap((row) => (row.transfer ? [row.transfer.marginSeconds] : [])));
}

/**
 * True when every transfer of the trip is comfortable: its transfer time
 * is more than three minutes, which the screen shows in green. A trip without a
 * transfer has nothing that can fail and counts as comfortable.
 */
export function isComfortable(trip: PlannedTrip): boolean {
  return rideRows(trip).every((row) => !row.transfer || row.transfer.status === 'good');
}

/**
 * True when every transfer of the trip has the margin a best trip must have:
 * a transfer time of at least a minute. A trip without a transfer has it.
 */
export function holdsWithMargin(trip: PlannedTrip): boolean {
  return tightestMargin(trip) >= PLAN_MIN_MARGIN_SECONDS;
}

const startsAt = (trip: PlannedTrip) => ms(trip.leaveAt ?? trip.departure.expected);

/** The whole minute a time is shown as. */
const shownMinute = (time: number) => Math.floor(time / 60_000);

/**
 * Sorts trips by when the traveller is there. Of trips arriving together, one
 * whose transfers are all comfortable comes before one with a tight transfer,
 * then the one that starts last, then the one whose tightest transfer is
 * largest, then the one with the fewest vehicles. The same vehicles boarded and
 * left at the same stops are listed once.
 */
export function rankTrips(trips: PlannedTrip[]): PlannedTrip[] {
  // Infinity less infinity is not a number, so the margins are compared rather than subtracted.
  const byMargin = (a: PlannedTrip, b: PlannedTrip) => {
    const [ofA, ofB] = [tightestMargin(a), tightestMargin(b)];
    return ofA === ofB ? 0 : ofA > ofB ? -1 : 1;
  };

  const sorted = [...trips].sort(
    (a, b) =>
      ms(a.arrival) - ms(b.arrival) ||
      Number(isComfortable(b)) - Number(isComfortable(a)) ||
      startsAt(b) - startsAt(a) ||
      byMargin(a, b) ||
      rideRows(a).length - rideRows(b).length ||
      a.id.localeCompare(b.id),
  );
  const seen = new Set<string>();
  return sorted.filter((trip) => {
    if (seen.has(trip.id)) return false;
    seen.add(trip.id);
    return true;
  });
}

/**
 * One card per last vehicle before the way to the address. Trips that share it
 * compete: they differ only in how the traveller gets to that vehicle, where
 * they get off it, and how they get from there to the address. The best of
 * them by rank is the card, and the rest are kept behind it. The cards stay
 * sorted by when the traveller is there.
 */
export function cardsOf(ranked: PlannedTrip[]): TripCard[] {
  const cards = new Map<string, TripCard>();
  for (const trip of ranked) {
    const card = cards.get(trip.cardKey);
    if (card) card.alternatives.push(trip);
    else cards.set(trip.cardKey, { ...trip, alternatives: [] });
  }
  return [...cards.values()];
}

/**
 * The cards of the front page, the best one first. Trips that share a last
 * vehicle are one card, as in `cardsOf`, but the trip the card shows is one
 * where every transfer has at least a minute, where the card has one, and
 * then the first by rank. A card thus never shows a transfer with nothing to
 * spare while a safer trip lies behind it.
 *
 * The best card is the one that is there first among those whose trip has the
 * minute on every transfer. It stands on top, and the rest follow by when the
 * traveller is there. Arrival and start are compared in whole minutes, as
 * they are shown, so that two cards with the same times on the screen do not
 * change places as the seconds move. Between cards with the same minutes, the
 * order is that of the rank: all transfers comfortable first, then the later
 * start, then the largest tightest transfer, then the fewest vehicles.
 */
export function cardsBestFirst(ranked: PlannedTrip[]): TripCard[] {
  const groups = new Map<string, PlannedTrip[]>();
  for (const trip of ranked) {
    const group = groups.get(trip.cardKey);
    if (group) group.push(trip);
    else groups.set(trip.cardKey, [trip]);
  }
  const cards = [...groups.values()].map((group): TripCard => {
    const shown = group.find(holdsWithMargin) ?? group[0];
    return { ...shown, alternatives: group.filter((trip) => trip !== shown) };
  });

  const byMargin = (a: PlannedTrip, b: PlannedTrip) => {
    const [ofA, ofB] = [tightestMargin(a), tightestMargin(b)];
    return ofA === ofB ? 0 : ofA > ofB ? -1 : 1;
  };
  cards.sort(
    (a, b) =>
      shownMinute(ms(a.arrival)) - shownMinute(ms(b.arrival)) ||
      Number(isComfortable(b)) - Number(isComfortable(a)) ||
      shownMinute(startsAt(b)) - shownMinute(startsAt(a)) ||
      byMargin(a, b) ||
      rideRows(a).length - rideRows(b).length ||
      a.id.localeCompare(b.id),
  );

  const best = cards.findIndex(holdsWithMargin);
  return best > 0 ? [cards[best], ...cards.slice(0, best), ...cards.slice(best + 1)] : cards;
}

/** The cards to show, and the ones another card makes pointless. */
export interface CardSelection {
  shown: TripCard[];
  /** Kept so that the screen can offer to show more. */
  hidden: TripCard[];
}

/**
 * True when `other` makes `card` pointless: it starts no earlier and is there
 * no later, and is better on at least one of the two. A card whose transfers
 * are all comfortable is not beaten by one with a tight transfer, since the
 * traveller may want the safer trip. A card with a transfer of less than a
 * minute beats no card, since it may not hold. Start is when the traveller
 * must leave: the address where they walk from it, otherwise the first
 * departure.
 */
export function beats(other: PlannedTrip, card: PlannedTrip): boolean {
  if (!holdsWithMargin(other)) return false;
  if (isComfortable(card) && !isComfortable(other)) return false;
  const later = startsAt(other) - startsAt(card);
  const sooner = ms(card.arrival) - ms(other.arrival);
  return later >= 0 && sooner >= 0 && (later > 0 || sooner > 0);
}

/**
 * Splits the cards into those to show and those another card beats. Two cards
 * that start and arrive at the same moment do not beat each other: both are
 * shown, in the order they are ranked. The order of the cards is kept. A card
 * given as `keep`, such as the best one, is shown whatever beats it.
 */
export function hideBeaten(cards: TripCard[], keep?: TripCard): CardSelection {
  const selection: CardSelection = { shown: [], hidden: [] };
  for (const card of cards) {
    const beaten = card !== keep && cards.some((other) => other !== card && beats(other, card));
    (beaten ? selection.hidden : selection.shown).push(card);
  }
  return selection;
}

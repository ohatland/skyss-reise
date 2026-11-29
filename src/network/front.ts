import { JUST_LEFT_SECONDS } from '@/core/front-page';
import { MISSED_GRACE_SECONDS, PLAN_MIN_MARGIN_SECONDS } from '@/core/transfer';
import { BOARDING_AHEAD_SECONDS, type BoardingChoice, type BoardingStop } from '@/core/boarding';
import { transferKey, transfersOf, transfersThatMayBeCaught, type TransferMemory } from '@/network/transfers';
import { beats, cardsBestFirst, hideBeaten, holdsWithMargin, rankTrips, type RideRow, type TripCard } from '@/core/trips';
import type { TripEnds } from '@/model/types';
import { toTripCard } from '@/network/cards';
import { boardingPoints, earliestWith, momentAt, rideOf, secondsInto, type BoardingPoint, type FoundRide, type NextBusCard, type SearchIndex } from '@/network/search';
import { runKey } from '@/network/timetable';
import type { Access } from '@/network/types';

/** How far ahead a vehicle may leave to get a card on the front page. */
export const CARDS_AHEAD_SECONDS = 60 * 60;

/**
 * A vehicle that by the timetable has left its stop may be late and still to
 * come. One that left up to this long ago is worth asking Entur about, and at
 * most this many of them at a look, those that left last first.
 */
export const LATE_LOOKUP_SECONDS = 10 * 60;
export const LATE_LOOKUPS = 20;

/**
 * A card is not shown when its trip lasts more than this many times the
 * fastest trip there is now, and at least this much longer: at night the
 * search finds ways with hours of waiting. The traveller chose the two on
 * 29 November 2026. The first card is shown whatever it lasts.
 */
export const TOO_LONG_FACTOR = 2;
export const TOO_LONG_SECONDS = 30 * 60;

/** One run of a vehicle: the journey and its service date. */
export interface VehicleRef {
  journeyId: string;
  date: string;
}

/** One vehicle of a way through, by the stops it is boarded and left at. */
interface RideRef extends VehicleRef {
  from: string;
  to: string;
}

/**
 * What the front page remembers from one look to the next, per trip type: the
 * changes of vehicle that were shown and those given up, as on today's front
 * page, and the way each card showed, so that a card keeps its way while a
 * change of it turns tight or is missed. Plain data.
 */
export interface FrontMemory extends TransferMemory {
  /** The way each card showed last, by the card's key. */
  ways: Record<string, RideRef[]>;
}

export interface FrontPageInput {
  /** The places the trip is between, for the labels of the cards. */
  ends: TripEnds;
  /** The timetable laid out for searching, with Entur's forecast for the vehicles looked up so far. */
  index: SearchIndex;
  /** The stops the trip can start and end at, with the walk between each and the address. */
  origin: Access;
  target: Access;
  now: Date;
  /** What the last look left to remember. Null at the first. */
  memory: FrontMemory | null;
  /** True for the picker: the forecast is then worth having for every vehicle that can be boarded. */
  lookUpBoarding?: boolean;
  /**
   * True when the walks of `origin` are from where the phone is, and not from
   * the address. A card whose walk is longer than the time there is, is then
   * one the traveller does not catch, and stands below those they do.
   */
  fromPosition?: boolean;
}

export interface FrontPage {
  /** One card per vehicle to board next, the best one on top and the rest by when the traveller is there. */
  trips: TripCard[];
  /** The cards another card beats, for "show more". Those of vehicles that have just left come last. */
  hidden: TripCard[];
  /** One card per vehicle that left its stop within JUST_LEFT_SECONDS and that no card beats, the latest to leave first. */
  left: TripCard[];
  /** The vehicles to pick among when the traveller says which one they are on, per stop, the nearest stop first. */
  boarding: BoardingStop[];
  memory: FrontMemory;
  /** The vehicles whose forecast is worth having for the next round. */
  lookUp: VehicleRef[];
}

/** A way through by one first vehicle, as a card of the search. */
type Way = NextBusCard;

const rideRows = (card: TripCard): RideRow[] => card.rows.flatMap((row) => (row.kind === 'ride' ? [row] : []));
const ms = (time: string) => new Date(time).getTime();

/**
 * The front page from the search in the route network: one card per vehicle
 * the traveller can board next, each with the way on. A pure function of its
 * input. The rules are those of docs/design/for-avreise.md:
 *
 * - A card shows the way on that is there first with at least a minute on
 *   every change. Failing that, the first with every change caught.
 * - A card keeps the way it showed while that way is there sooner, though a
 *   change of it has turned tight or is forecast as missed: in red until it
 *   is missed by more than three minutes. It is then given up, and not taken
 *   again until the forecast says it is caught. A change first seen as missed
 *   is shown, in red, when it is missed by no more than a minute.
 * - The best card is on top: there first among those with a minute on every
 *   change. A card another card beats is kept for "show more".
 * - A card stays until its vehicle has left the stop the card boards it at,
 *   marked late once the traveller should have set out. A vehicle that left
 *   within five minutes has a card of its own, for a traveller who is on it.
 * - With the walks counted from where the phone is, a card the traveller does
 *   not catch on foot stands below those they do.
 * - A card whose trip lasts more than twice the fastest one, and half an hour
 *   more, is not shown. Its vehicle can still be picked in the picker.
 */
export function planFrontPage(input: FrontPageInput): FrontPage {
  const { ends: places, index, now } = input;
  const { date, trips } = index.timetable;
  const nowSeconds = secondsInto(date, now);
  const stopIndex = new Map(index.timetable.stops.map((id, i) => [id, i]));
  const reach = (access: Access) => {
    const walks = new Map<number, number>();
    for (const [id, walk] of Object.entries(access)) {
      const stop = stopIndex.get(id);
      if (stop !== undefined) walks.set(stop, walk);
    }
    return walks;
  };
  const starts = reach(input.origin);
  const ends = reach(input.target);

  const vehicleOf = (t: number): VehicleRef => ({ journeyId: trips[t].journeyId, date: trips[t].date ?? date });
  const keyOf = (vehicle: VehicleRef) => `${vehicle.journeyId}@${vehicle.date}`;
  const tripByVehicle = new Map(trips.map((trip, t) => [keyOf(vehicleOf(t)), t]));

  const transfers = transfersThatMayBeCaught(input.memory);
  const changeKey = (from: FoundRide, to: FoundRide) =>
    transferKey({ serviceJourneyId: from.journeyId, date: from.date }, from.to.id, { serviceJourneyId: to.journeyId, date: to.date }, to.from.id);
  /** Whether every change of a way is taken by what is remembered. Each change is asked about, so that none is forgotten. */
  const taken = (way: Way) =>
    way.rides
      .slice(1)
      .map((ride, k) => transfers.allowKey(changeKey(way.rides[k], ride), ride.marginSeconds!))
      .every(Boolean);

  /** A way named by its vehicles and stops, with the times as they are now. Null when it can no longer be made. */
  const retimed = (refs: RideRef[], boardedAt: number): Way | null => {
    const rides: FoundRide[] = [];
    let at: { stop: number; arrives: number } | null = null;
    let walkBefore = 0;
    for (const ref of refs) {
      const t = tripByVehicle.get(keyOf(ref));
      const [from, to] = [stopIndex.get(ref.from), stopIndex.get(ref.to)];
      if (t === undefined || from === undefined || to === undefined) return null;
      const on = trips[t].stops.indexOf(from);
      const off = on < 0 ? -1 : trips[t].stops.indexOf(to, on + 1);
      if (off < 0) return null;
      if (at === null) {
        // The first vehicle must be boarded where the card boards it now, and not have left.
        const walk = starts.get(from);
        if (walk === undefined || on !== boardedAt || trips[t].times[on] < nowSeconds) return null;
        walkBefore = walk;
        rides.push(rideOf(index, t, on, off, null));
      } else {
        const walk: number | undefined = from === at.stop ? 0 : index.walks[at.stop].find((one) => one.to === from)?.seconds;
        if (walk === undefined) return null;
        rides.push(rideOf(index, t, on, off, { arrives: at.arrives, walkSeconds: walk }));
      }
      at = { stop: to, arrives: trips[t].times[off] };
    }
    const walkAfter = at ? ends.get(at.stop) : undefined;
    if (at === null || walkAfter === undefined) return null;
    return { rides, leaveAt: rides[0].departs - walkBefore, arrival: at.arrives + walkAfter, walkSecondsBefore: walkBefore, walkSecondsAfter: walkAfter };
  };

  const toCard = (way: Way, arrivalIfMissed: number | null = null): TripCard => {
    const card = toTripCard(way, places, date, nowSeconds);
    if (arrivalIfMissed === null) return card;
    return {
      ...card,
      rows: card.rows.map((row) =>
        row.kind === 'ride' && row.transfer && row.transfer.marginSeconds < 0
          ? { ...row, transfer: { ...row.transfer, arrivalIfMissed: momentAt(date, arrivalIfMissed) } }
          : row,
      ),
    };
  };

  const regular: TripCard[] = [];
  const justLeft: TripCard[] = [];
  const ways: Record<string, RideRef[]> = {};
  const late: { vehicle: VehicleRef; leftSecondsAgo: number }[] = [];

  // Entur lists some departures twice, as two journeys with one timetable. They are one vehicle and one card:
  // the journey that reports is the one, and the other is asked about with it, since either may be the one.
  const runs = new Map<string, BoardingPoint[]>();
  for (const point of boardingPoints(index, input.origin, nowSeconds, CARDS_AHEAD_SECONDS, LATE_LOOKUP_SECONDS)) {
    const run = runKey(trips[point.trip]);
    const same = runs.get(run);
    if (same) same.push(point);
    else runs.set(run, [point]);
  }
  const twins = new Map<string, VehicleRef[]>();

  for (const same of runs.values()) {
    const point = same.find((one) => trips[one.trip].started) ?? same[0];
    const vehicle = vehicleOf(point.trip);
    if (same.length > 1) twins.set(keyOf(vehicle), same.filter((one) => one !== point).map((one) => vehicleOf(one.trip)));
    // Still on the timetable, and gone by it: it may be late and yet to come.
    if (point.leftSecondsAgo > 0 && trips[point.trip].aimed === undefined) late.push({ vehicle, leftSecondsAgo: point.leftSecondsAgo });
    if (point.leftSecondsAgo > JUST_LEFT_SECONDS) continue;

    const search = (transferSeconds: number): Way | null => {
      const found = earliestWith(index, point, ends, transferSeconds);
      return found && { rides: found.rides, leaveAt: point.leaveAt, arrival: found.arrival, walkSecondsBefore: point.walk, walkSecondsAfter: found.walkSecondsAfter };
    };
    const strict = search(PLAN_MIN_MARGIN_SECONDS);
    let caught: Way | null | undefined;
    const everyChangeCaught = () => (caught === undefined ? (caught = search(0)) : caught);
    // Failing a way with the minute, one with a change missed by no more than a minute is shown, in red, where the
    // rule takes the change: it may yet be caught. It is the way that is there first, as the old engine had it.
    const graced = strict ? null : search(-MISSED_GRACE_SECONDS);
    const found = strict ?? (graced && taken(graced) ? graced : everyChangeCaught());

    // One that has left is a card for going on board: the way on is worked out there.
    if (point.leftSecondsAgo > 0) {
      if (found) justLeft.push(toCard({ ...found, left: true }));
      continue;
    }

    const remembered = input.memory?.ways[keyOf(vehicle)];
    const before = remembered ? retimed(remembered, point.position) : null;
    const kept = before && (!found || before.arrival < found.arrival) ? before : null;
    const shown = kept && taken(kept) ? kept : found;
    if (shown) {
      const missed = shown.rides.some((ride) => ride.marginSeconds !== null && ride.marginSeconds < 0);
      regular.push(toCard(shown, missed ? (everyChangeCaught()?.arrival ?? null) : null));
    }
    // A way that is given up is remembered too, so that it comes back when its change is caught again.
    const remember = kept ?? shown;
    if (remember) ways[keyOf(vehicle)] = remember.rides.map((ride) => ({ journeyId: ride.journeyId, date: ride.date, from: ride.from.id, to: ride.to.id }));
  }

  // With the walks counted from where the phone is, a card whose walk is longer than the time there is, is one the
  // traveller does not catch. It is shown all the same, below the cards they do catch.
  const ranked = rankTrips(regular);
  const missedOnFoot = (card: { late: boolean }) => input.fromPosition === true && card.late;
  const every = [...cardsBestFirst(ranked.filter((card) => !missedOnFoot(card))), ...cardsBestFirst(ranked.filter(missedOnFoot))];

  // A trip that lasts far longer than the fastest one there is now, is not shown. The first card always is.
  const nowMs = now.getTime();
  const lasts = (card: TripCard) => (ms(card.arrival) - Math.max(nowMs, ms(card.leaveAt ?? card.departure.expected))) / 1000;
  const fastest = Math.min(...(every.length ? every : justLeft).map(lasts));
  const tooLong = (card: TripCard) => lasts(card) > TOO_LONG_FACTOR * fastest && lasts(card) >= fastest + TOO_LONG_SECONDS;
  const cards = every.filter((card, i) => i === 0 || !tooLong(card));
  const leftNow = justLeft.filter((card, i) => (every.length === 0 && i === 0) || !tooLong(card));
  const setAside = [...every, ...justLeft].filter((card) => !cards.includes(card) && !leftNow.includes(card));

  const best = cards[0] && holdsWithMargin(cards[0]) ? cards[0] : undefined;
  // A card the traveller does not catch starts before now, and so before every card they do catch: it beats none of them.
  const { shown, hidden } = hideBeaten(cards, best);

  // A vehicle that has just left stands where its card stood: shown unless another card beats it. It beats none itself.
  leftNow.sort((a, b) => ms(b.departure.expected) - ms(a.departure.expected));
  const others = [...cards, ...leftNow];
  const beaten = new Set(leftNow.filter((card) => others.some((other) => other !== card && beats(other, card))));
  const left = leftNow.filter((card) => !beaten.has(card));
  const everyHidden = [...hidden, ...beaten];

  const vehiclesOf = (card: TripCard): VehicleRef[] => rideRows(card).map((row) => ({ journeyId: row.serviceJourneyId, date: row.date }));
  // A vehicle whose card is not shown can still be boarded, and picked.
  const boarding = boardingOf([...shown, ...left, ...everyHidden, ...setAside], now);
  const lookUp = [
    ...[...shown, ...left].flatMap((card) => [...vehiclesOf(card), ...(twins.get(card.cardKey) ?? [])]),
    ...late
      .sort((a, b) => a.leftSecondsAgo - b.leftSecondsAgo)
      .slice(0, LATE_LOOKUPS)
      .map((one) => one.vehicle),
    ...(input.lookUpBoarding ? boarding.flatMap((stop) => stop.choices.map((choice) => ({ journeyId: choice.serviceJourneyId, date: choice.date }))) : []),
  ];
  const asked = new Set<string>();

  return {
    trips: shown,
    hidden: everyHidden,
    left,
    boarding,
    memory: { seen: [...new Set(every.flatMap(transfersOf))], removed: transfers.removed(), ways },
    lookUp: lookUp.filter((vehicle) => !asked.has(keyOf(vehicle)) && asked.add(keyOf(vehicle))),
  };
}

/**
 * The vehicles of the cards as the picker lists them: each at the stop where
 * its card boards it, those that leave within BOARDING_AHEAD_SECONDS and those
 * that have just left. One list per stop by name, the stop with the shortest
 * walk from the address first, and the vehicles in the order they leave.
 */
export function boardingOf(cards: TripCard[], now: Date): BoardingStop[] {
  const until = now.getTime() + BOARDING_AHEAD_SECONDS * 1000;
  const byName = new Map<string, BoardingStop & { walk: number }>();
  for (const card of cards) {
    const [first] = rideRows(card);
    if (!first || ms(first.departure.expected) > until) continue;
    const walk = card.rows[0].kind === 'walk' ? card.rows[0].seconds : 0;
    let at = byName.get(first.from.name);
    if (!at) {
      at = { stop: first.from, choices: [], walk };
      byName.set(first.from.name, at);
    }
    at.walk = Math.min(at.walk, walk);
    const choice: BoardingChoice = {
      serviceJourneyId: first.serviceJourneyId,
      date: first.date,
      line: first.line,
      destination: first.destination,
      stop: first.from,
      platform: first.fromPlatform,
      aimed: first.departure.aimed,
      expected: first.departure.expected,
      passed: card.left,
    };
    at.choices.push(choice);
  }
  return [...byName.values()]
    .sort((a, b) => a.walk - b.walk || a.stop.name.localeCompare(b.stop.name, 'nb'))
    .map(({ stop, choices }) => ({ stop, choices: choices.sort((a, b) => ms(a.expected) - ms(b.expected) || a.line.localeCompare(b.line)) }));
}

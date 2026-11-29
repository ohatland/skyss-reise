import { osloIso } from '@/core/oslo-time';
import { walkLinks } from '@/network/geometry';
import type { Timetable, TimetableTrip } from '@/network/timetable';
import type { Access, NetworkStop } from '@/network/types';

/**
 * A timetable laid out for searching: every hop between two stops in a row
 * as a connection, sorted by when it leaves, and the stops within walking
 * distance of each stop. Built once per timetable.
 */
export interface SearchIndex {
  timetable: Timetable;
  stops: NetworkStop[];
  /** Per connection, sorted by departure: when it leaves and arrives, the trip, and the position in the trip it leaves from. */
  departs: Float64Array;
  arrives: Float64Array;
  trip: Int32Array;
  position: Int32Array;
  /** Per stop index, the stops within walking distance. */
  walks: { to: number; seconds: number }[][];
}

export function indexTimetable(timetable: Timetable, stops: NetworkStop[], transferWalkMetres: number): SearchIndex {
  const count = timetable.trips.reduce((sum, trip) => sum + trip.stops.length - 1, 0);
  const order: { departs: number; trip: number; position: number }[] = new Array(count);
  let next = 0;
  timetable.trips.forEach((trip, t) => {
    for (let position = 0; position < trip.stops.length - 1; position++) order[next++] = { departs: trip.times[position], trip: t, position };
  });
  order.sort((a, b) => a.departs - b.departs);

  const index: SearchIndex = {
    timetable,
    stops,
    departs: new Float64Array(count),
    arrives: new Float64Array(count),
    trip: new Int32Array(count),
    position: new Int32Array(count),
    walks: [],
  };
  order.forEach((connection, i) => {
    index.departs[i] = connection.departs;
    index.arrives[i] = timetable.trips[connection.trip].times[connection.position + 1];
    index.trip[i] = connection.trip;
    index.position[i] = connection.position;
  });

  const indexOf = new Map(timetable.stops.map((id, i) => [id, i]));
  const nameOf = new Map(stops.map((stop) => [stop.id, stop.name]));
  const links = walkLinks(stops, transferWalkMetres);
  index.walks = timetable.stops.map((id) =>
    (links.get(id) ?? []).flatMap((link) => {
      const to = indexOf.get(link.to);
      // Two stop places with one name are one place to the traveller, such as the sides of a terminal:
      // changing between them is a change at one stop, with no walk to count.
      return to === undefined ? [] : [{ to, seconds: nameOf.get(id) === nameOf.get(link.to) ? 0 : link.seconds }];
    }),
  );
  return index;
}

/** One vehicle ridden in a trip found by the search, with times in seconds from midnight of the timetable's date. */
export interface FoundRide {
  line: string;
  mode: string;
  journeyId: string;
  /** The service date of the run. With the journey id it identifies the vehicle. */
  date: string;
  from: NetworkStop;
  to: NetworkStop;
  departs: number;
  arrives: number;
  /** The same by the timetable, where Entur's forecast is known and differs. Otherwise equal to the two above. */
  aimedDeparts: number;
  aimedArrives: number;
  /** Where the vehicle is headed: what its sign says where it is boarded, once Entur's forecast for it is looked up, and until then its last stop. */
  destination: string;
  /** The platforms it is boarded at and left at, where Entur's forecast for the vehicle has been looked up. */
  fromPlatform: string | null;
  toPlatform: string | null;
  /** True when the times are Entur's forecast for a vehicle that is under way. */
  live: boolean;
  /** The walk to this vehicle from where the last one was left, in seconds. None for the first, and on the same stop. */
  walkSecondsBefore: number;
  /** What is left after that walk before this vehicle leaves. Null for the first vehicle. */
  marginSeconds: number | null;
}

/** The way through that is there first for one vehicle to board: the card of that vehicle. */
export interface NextBusCard {
  /** The vehicle to board, and the best way on from it. */
  rides: FoundRide[];
  /** When the traveller must leave the address to catch it, and when they are there, door to door. */
  leaveAt: number;
  arrival: number;
  /** The walk from the address to the first stop and from the last stop to the address, in seconds. */
  walkSecondsBefore: number;
  walkSecondsAfter: number;
  /** The vehicle has left the stop where it is boarded. Absent for one that has not. */
  left?: boolean;
}

/**
 * One vehicle of the timetable ridden from one position in its run to another,
 * with the times as the timetable has them now. `before` is when the vehicle
 * before it was left and the walk from there; null for the first vehicle.
 */
export function rideOf(index: SearchIndex, t: number, on: number, off: number, before: { arrives: number; walkSeconds: number } | null): FoundRide {
  const trip = index.timetable.trips[t];
  return {
    line: trip.line,
    mode: trip.mode,
    journeyId: trip.journeyId,
    date: trip.date ?? index.timetable.date,
    from: index.stops[trip.stops[on]],
    to: index.stops[trip.stops[off]],
    departs: trip.times[on],
    arrives: trip.times[off],
    aimedDeparts: (trip.aimed ?? trip.times)[on],
    aimedArrives: (trip.aimed ?? trip.times)[off],
    destination: headingOf(index, trip, on),
    fromPlatform: trip.platforms?.[on] ?? null,
    toPlatform: trip.platforms?.[off] ?? null,
    live: trip.started === true,
    walkSecondsBefore: before?.walkSeconds ?? 0,
    marginSeconds: before ? trip.times[on] - before.arrives - before.walkSeconds : null,
  };
}

/** Where a vehicle is headed as the traveller reads it at a stop of its run: the sign, where it is known, otherwise the last stop. */
export function headingOf(index: SearchIndex, trip: TimetableTrip, position: number): string {
  return trip.signs?.[position] ?? index.stops[trip.stops[trip.stops.length - 1]].name;
}

interface Via {
  trip: number;
  /** Positions in the trip where it was boarded and left. */
  on: number;
  off: number;
  /** The walk from where it was left to this stop. */
  walkSeconds: number;
}

/**
 * The way through that is there first when the traveller boards one given
 * vehicle at one of its stops: that vehicle is ridden, and from there the
 * search is free. A change takes at least `transferSeconds` after any walk.
 * Null when the vehicle leads to no way through, or to none that is under way
 * by `until`, where that is given.
 */
export function earliestWith(
  index: SearchIndex,
  first: { trip: number; position: number },
  target: Map<number, number>,
  transferSeconds: number,
  until = Infinity,
): { arrival: number; rides: FoundRide[]; walkSecondsAfter: number } | null {
  const trips = index.timetable.trips;
  const ready = new Map<number, number>();
  const via = new Map<number, Via>();
  const boarded = new Map<number, number>([[first.trip, first.position]]);
  const start = trips[first.trip].times[first.position];

  let from = 0;
  let to = index.departs.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (index.departs[middle] < start) from = middle + 1;
    else to = middle;
  }

  let best = Infinity;
  let bestStop = -1;
  for (let i = from; i < index.departs.length && index.departs[i] <= best && index.departs[i] <= until; i++) {
    const t = index.trip[i];
    const position = index.position[i];
    const trip = trips[t];
    let on = boarded.get(t);
    if (on === undefined) {
      const at = ready.get(trip.stops[position]);
      if (at === undefined || at > index.departs[i]) continue;
      on = position;
      boarded.set(t, on);
    } else if (position < on) continue;

    const stop = trip.stops[position + 1];
    const arrives = index.arrives[i];
    if (arrives + transferSeconds < (ready.get(stop) ?? Infinity)) {
      ready.set(stop, arrives + transferSeconds);
      via.set(stop, { trip: t, on, off: position + 1, walkSeconds: 0 });
    }
    for (const walk of index.walks[stop]) {
      if (arrives + walk.seconds + transferSeconds < (ready.get(walk.to) ?? Infinity)) {
        ready.set(walk.to, arrives + walk.seconds + transferSeconds);
        via.set(walk.to, { trip: t, on, off: position + 1, walkSeconds: walk.seconds });
      }
    }
    const walkHome = target.get(stop);
    if (walkHome !== undefined && arrives + walkHome < best) {
      best = arrives + walkHome;
      bestStop = stop;
      // The way to the target stop is this very ride, whatever got there ready to board sooner.
      via.set(-1, { trip: t, on, off: position + 1, walkSeconds: 0 });
    }
  }
  if (bestStop === -1) return null;

  // Back from the target: each stop tells which vehicle brought the traveller there, and where it was boarded.
  const legs: Via[] = [];
  let step = via.get(-1)!;
  for (;;) {
    legs.unshift(step);
    if (step.trip === first.trip) break;
    const before = via.get(trips[step.trip].stops[step.on]);
    if (!before) return null;
    step = before;
  }

  const rides: FoundRide[] = legs.map((leg, k) => {
    const trip: TimetableTrip = trips[leg.trip];
    const on = k === 0 ? first.position : leg.on;
    const previous = k > 0 ? legs[k - 1] : null;
    // The walk to this vehicle is the one recorded on the way to the stop where it is boarded.
    const walkBefore = previous ? (via.get(trip.stops[on])?.walkSeconds ?? 0) : 0;
    return rideOf(index, leg.trip, on, leg.off, previous ? { arrives: trips[previous.trip].times[previous.off], walkSeconds: walkBefore } : null);
  });
  return { arrival: best, rides, walkSecondsAfter: target.get(bestStop)! };
}

/** Where one vehicle is boarded: the position in its run, when the traveller must leave the address for it, and the walk there. */
export interface BoardingPoint {
  trip: number;
  position: number;
  leaveAt: number;
  walk: number;
  /** The vehicle has left the stop where it is boarded, by this many seconds. Zero for one still to come. */
  leftSecondsAgo: number;
}

/**
 * Every vehicle that leaves a stop within reach of the start, and where it is
 * boarded: the stop that lets the traveller leave the address latest, of all
 * the stops within reach it calls at. A vehicle is offered until it has left
 * that stop, also after the traveller should have set out for it: they may be
 * on their way, and need to see how long there is.
 *
 * Once it has left that stop it has passed, though it may call at other stops
 * within reach after it: for each of those the traveller would have had to
 * set out sooner still. With `passedSeconds`, a vehicle that left the stop
 * within that time is given too: the traveller may be on it.
 */
export function boardingPoints(index: SearchIndex, origin: Access, nowSeconds: number, aheadSeconds: number, passedSeconds = 0): BoardingPoint[] {
  const indexOf = new Map(index.timetable.stops.map((id, i) => [id, i]));
  const starts = new Map<number, number>();
  for (const [id, walk] of Object.entries(origin)) {
    const stop = indexOf.get(id);
    if (stop !== undefined) starts.set(stop, walk);
  }
  const points: BoardingPoint[] = [];
  index.timetable.trips.forEach((trip, t) => {
    let best: { position: number; leaveAt: number; walk: number; leaves: number } | null = null;
    for (let position = 0; position < trip.stops.length - 1; position++) {
      const walk = starts.get(trip.stops[position]);
      if (walk === undefined) continue;
      const leaves = trip.times[position];
      if (!best || leaves - walk > best.leaveAt) best = { position, leaveAt: leaves - walk, walk, leaves };
    }
    if (!best) return;
    const { position, leaveAt, walk } = best;
    const leftSecondsAgo = nowSeconds - best.leaves;
    if (leftSecondsAgo > 0) {
      if (leftSecondsAgo <= passedSeconds) points.push({ trip: t, position, leaveAt, walk, leftSecondsAgo });
    } else if (leaveAt <= nowSeconds + aheadSeconds) points.push({ trip: t, position, leaveAt, walk, leftSecondsAgo: 0 });
  });
  return points;
}

export interface CardOptions {
  /** How far ahead a vehicle may leave to get a card, in seconds. */
  aheadSeconds: number;
  transferSeconds: number;
}

/**
 * One card per vehicle the traveller can board next: every vehicle that
 * leaves a stop within reach of the start in time to be caught, each with the
 * way on that is there first. The same vehicle at several stops is boarded
 * where the traveller can leave the address latest. Sorted by when the
 * traveller is there.
 */
export function nextBusCards(index: SearchIndex, origin: Access, target: Access, nowSeconds: number, options: CardOptions): NextBusCard[] {
  const indexOf = new Map(index.timetable.stops.map((id, i) => [id, i]));
  const ends = new Map<number, number>();
  for (const [id, walk] of Object.entries(target)) {
    const stop = indexOf.get(id);
    if (stop !== undefined) ends.set(stop, walk);
  }

  const cards: NextBusCard[] = [];
  for (const board of boardingPoints(index, origin, nowSeconds, options.aheadSeconds)) {
    const found = earliestWith(index, { trip: board.trip, position: board.position }, ends, options.transferSeconds);
    if (found) cards.push({ rides: found.rides, leaveAt: board.leaveAt, arrival: found.arrival, walkSecondsBefore: board.walk, walkSecondsAfter: found.walkSecondsAfter });
  }
  return cards.sort((a, b) => a.arrival - b.arrival || b.leaveAt - a.leaveAt);
}

/**
 * The cards worth showing: one is set aside when another lets the traveller
 * leave no earlier and be there no later, and is better on one of the two.
 */
export function worthShowing(cards: NextBusCard[]): { shown: NextBusCard[]; hidden: NextBusCard[] } {
  const beats = (other: NextBusCard, card: NextBusCard) =>
    other.leaveAt >= card.leaveAt && other.arrival <= card.arrival && (other.leaveAt > card.leaveAt || other.arrival < card.arrival);
  const shown: NextBusCard[] = [];
  const hidden: NextBusCard[] = [];
  for (const card of cards) (cards.some((other) => other !== card && beats(other, card)) ? hidden : shown).push(card);
  return { shown, hidden };
}

/** Seconds from midnight, Norwegian time, of the timetable's date to the moment given. */
export function secondsInto(date: string, now: Date): number {
  return (now.getTime() - new Date(osloIso(date, '00:00')).getTime()) / 1000;
}

/** The moment that is so many seconds from midnight of the date, ISO 8601. */
export function momentAt(date: string, seconds: number): string {
  return new Date(new Date(osloIso(date, '00:00')).getTime() + seconds * 1000).toISOString();
}

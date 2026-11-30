import { osloMidnight } from '@/core/oslo-time';
import { boundsTo, type Bounds } from '@/network/bounds';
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
  /** The stop it leaves from and the one it goes to. */
  from: Int32Array;
  to: Int32Array;
  /** Per stop index, the stops within walking distance. */
  walks: { to: number; seconds: number }[][];
  /** What a search writes down as it goes, kept from one search to the next: on board there are hundreds at a look, on a phone. */
  scratch: Scratch;
}

/** Empty between searches. */
interface Scratch {
  /** Per stop, when the traveller is there. Infinity where they have not come. */
  there: Float64Array;
  /** Per stop, what brought them there. */
  via: (Via | undefined)[];
  /** Per trip, how it was boarded. */
  boarded: (Boarded | undefined)[];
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
    from: new Int32Array(count),
    to: new Int32Array(count),
    walks: [],
    scratch: {
      there: new Float64Array(timetable.stops.length).fill(Infinity),
      via: new Array<Via | undefined>(timetable.stops.length).fill(undefined),
      boarded: new Array<Boarded | undefined>(timetable.trips.length).fill(undefined),
    },
  };
  order.forEach((connection, i) => {
    index.departs[i] = connection.departs;
    index.arrives[i] = timetable.trips[connection.trip].times[connection.position + 1];
    index.trip[i] = connection.trip;
    index.position[i] = connection.position;
    index.from[i] = timetable.trips[connection.trip].stops[connection.position];
    index.to[i] = timetable.trips[connection.trip].stops[connection.position + 1];
  });

  index.walks = walksBetween(timetable.stops, stops, transferWalkMetres);
  return index;
}

/** For each stop of a timetable, by index, the stops within walking distance. */
export function walksBetween(ids: string[], stops: NetworkStop[], transferWalkMetres: number): SearchIndex['walks'] {
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  const nameOf = new Map(stops.map((stop) => [stop.id, stop.name]));
  const links = walkLinks(stops, transferWalkMetres);
  return ids.map((id) =>
    (links.get(id) ?? []).flatMap((link) => {
      const to = indexOf.get(link.to);
      // Two stop places with one name are one place to the traveller, such as the sides of a terminal:
      // changing between them is a change at one stop, with no walk to count.
      return to === undefined ? [] : [{ to, seconds: nameOf.get(id) === nameOf.get(link.to) ? 0 : link.seconds }];
    }),
  );
}

/** The stops a trip can start or end at, with the walk of each, by the index a timetable has them under. */
export function byStopIndex(ids: string[], access: Access): Map<number, number> {
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  return new Map(
    Object.entries(access).flatMap(([id, walk]) => {
      const stop = indexOf.get(id);
      return stop === undefined ? [] : [[stop, walk] as [number, number]];
    }),
  );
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
export function headingOf(index: Pick<SearchIndex, 'stops'>, trip: TimetableTrip, position: number): string {
  return trip.signs?.[position] ?? index.stops[trip.stops[trip.stops.length - 1]].name;
}

interface Via {
  trip: number;
  /** Positions in the trip where it was boarded and left. */
  on: number;
  off: number;
  /** The walk from where it was left to this stop. */
  walkSeconds: number;
  /**
   * What brought the traveller to where the trip was boarded, as it was when
   * it was boarded. Null for the first vehicle. A vehicle is boarded once, so
   * following these back always ends at the first.
   */
  before: Via | null;
}

/** How a trip was boarded: the position in it, when the traveller was there to board it, and what brought them. */
interface Boarded {
  on: number;
  there: number;
  before: Via | null;
}

/** A way through, as the search finds it: the vehicles, when the traveller is there, and the walk from the last stop. */
export interface FoundWay {
  arrival: number;
  rides: FoundRide[];
  walkSecondsAfter: number;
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
): FoundWay | null {
  return searchFrom(index, first, target, transferSeconds, until, null);
}

/**
 * `earliestWith`, for many vehicles to one target: the same answers, in far
 * less time. How soon the traveller can be there from each connection is found
 * first, in one pass for each least time for a change. A search then looks at
 * the connections that are there as soon as its own vehicle can be, and no others.
 */
export function earliestFinder(index: SearchIndex, target: Map<number, number>, until: number) {
  const known = new Map<number, Bounds>();
  return (first: { trip: number; position: number }, transferSeconds: number): FoundWay | null => {
    let bounds = known.get(transferSeconds);
    if (!bounds) known.set(transferSeconds, (bounds = boundsTo(index, target, transferSeconds, until)));
    const arrival = bounds.soonest[bounds.connectionOf(first.trip, first.position)];
    if (arrival === Infinity) return null;
    const found = searchFrom(index, first, target, transferSeconds, until, { bounds, arrival });
    // A connection left out leads nowhere as soon as this, so it can have no part in a way that is. With less than no
    // time for a change the bound is sooner than some ways can be: what was left out may then matter.
    return found && found.arrival <= arrival ? found : searchFrom(index, first, target, transferSeconds, until, null);
  };
}

function searchFrom(
  index: SearchIndex,
  first: { trip: number; position: number },
  target: Map<number, number>,
  transferSeconds: number,
  until: number,
  within: { bounds: Bounds; arrival: number } | null,
): FoundWay | null {
  const trips = index.timetable.trips;
  const { departs } = index;
  const { there, via, boarded } = index.scratch;
  const stopsReached: number[] = [];
  const tripsBoarded: number[] = [first.trip];
  boarded[first.trip] = { on: first.position, there: -Infinity, before: null };

  const queue = within && connectionQueue(within.bounds, within.arrival, departs);

  /** Writes down a way to a stop that is there sooner than those before it. The caller has checked that it is. */
  const reach = (stop: number, at: number, i: number, trip: number, off: number, walkSeconds: number, ride: Boarded) => {
    if (via[stop] === undefined) stopsReached.push(stop);
    queue?.fromStop(stop, i, at + transferSeconds);
    there[stop] = at;
    via[stop] = { trip, on: ride.on, off, walkSeconds, before: ride.before };
  };

  const start = trips[first.trip].times[first.position];
  let low = 0;
  let high = departs.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (departs[middle] < start) low = middle + 1;
    else high = middle;
  }

  let best = Infinity;
  let last: Via | null = null;
  let i = queue ? queue.start(first.trip, first.position) : low;
  for (; i >= 0 && i < departs.length; i = queue ? queue.next() : i + 1) {
    const leaves = departs[i];
    if (!(leaves <= best && leaves <= until)) break;
    const t = index.trip[i];
    const position = index.position[i];
    let ride = boarded[t];
    if (ride === undefined) {
      const from = index.from[i];
      if (!(there[from] + transferSeconds <= leaves)) continue;
      const before = via[from];
      if (before === undefined) continue;
      ride = { on: position, there: there[from], before };
      boarded[t] = ride;
      tripsBoarded.push(t);
    } else if (position < ride.on) continue;

    queue?.stayOn(t, position, i);

    const stop = index.to[i];
    const arrives = index.arrives[i];
    // A vehicle that is boarded though it left before the traveller was there, by less than no time for the change,
    // does not take them back in time: they are nowhere sooner than they were there to board it. Counted otherwise,
    // a ride out and back would bring them to a stop before they came to it.
    const at = arrives > ride.there ? arrives : ride.there;
    if (at < there[stop]) reach(stop, at, i, t, position + 1, 0, ride);
    for (const walk of index.walks[stop]) if (at + walk.seconds < there[walk.to]) reach(walk.to, at + walk.seconds, i, t, position + 1, walk.seconds, ride);

    const walkHome = target.get(stop);
    if (walkHome !== undefined && arrives + walkHome < best) {
      best = arrives + walkHome;
      // The way to the target stop is this very ride, whatever got there ready to board sooner.
      last = { trip: t, on: ride.on, off: position + 1, walkSeconds: 0, before: ride.before };
    }
  }

  for (const stop of stopsReached) {
    there[stop] = Infinity;
    via[stop] = undefined;
  }
  for (const t of tripsBoarded) boarded[t] = undefined;
  if (last === null) return null;

  // Back from the target: each vehicle tells which one brought the traveller to it.
  const legs: Via[] = [];
  for (let step: Via | null = last; step; step = step.before) legs.unshift(step);

  const rides = legs.map((leg, k) => {
    const previous = k > 0 ? legs[k - 1] : null;
    return rideOf(index, leg.trip, leg.on, leg.off, previous && { arrives: trips[previous.trip].times[previous.off], walkSeconds: previous.walkSeconds });
  });
  return { arrival: best, rides, walkSecondsAfter: target.get(trips[last.trip].stops[last.off])! };
}

/**
 * The connections a search within the bounds may need, in the order they
 * leave: those of the vehicles boarded, and those from the stops reached, as
 * far as they can be there by `arrival`. Connections are numbered in the order
 * they leave, so the lowest number is the next.
 */
function connectionQueue(bounds: Bounds, arrival: number, departs: Float64Array) {
  const { soonest, stopStarts, stopConnections } = bounds;
  const heap: number[] = [];
  const queuedFrom = new Map<number, number>();
  let last = -1;

  const push = (connection: number) => {
    let k = heap.length;
    heap.push(connection);
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (heap[parent] <= connection) break;
      heap[k] = heap[parent];
      k = parent;
    }
    heap[k] = connection;
  };
  const pop = (): number => {
    const top = heap[0];
    const moved = heap.pop()!;
    const size = heap.length;
    if (size === 0) return top;
    let k = 0;
    for (;;) {
      let child = 2 * k + 1;
      if (child >= size) break;
      if (child + 1 < size && heap[child + 1] < heap[child]) child += 1;
      if (heap[child] >= moved) break;
      heap[k] = heap[child];
      k = child;
    }
    heap[k] = moved;
    return top;
  };

  return {
    start: (trip: number, position: number): number => (last = bounds.connectionOf(trip, position)),
    /** The next connection, or -1 when there are no more. One that is in the queue twice is given once. */
    next(): number {
      while (heap.length > 0) {
        const connection = pop();
        if (connection !== last) return (last = connection);
      }
      return -1;
    },
    /** The vehicle goes on from where this connection takes it. */
    stayOn(trip: number, position: number, connection: number) {
      const next = bounds.connectionOf(trip, position + 1);
      if (next > connection && soonest[next] <= arrival) push(next);
    },
    /** The stop is reached by this connection: those that leave it after that connection, at `from` or later. */
    fromStop(stop: number, connection: number, from: number) {
      const end = stopStarts[stop + 1];
      let low = stopStarts[stop];
      let high = end;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (stopConnections[middle] <= connection || departs[stopConnections[middle]] < from) low = middle + 1;
        else high = middle;
      }
      // From where those queued when the stop was reached before begin, they are in the queue already.
      const until = queuedFrom.get(stop) ?? end;
      for (let k = low; k < until; k++) {
        const next = stopConnections[k];
        if (departs[next] > arrival) break;
        if (soonest[next] <= arrival) push(next);
      }
      if (low < until) queuedFrom.set(stop, low);
    },
  };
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
  return (now.getTime() - osloMidnight(date)) / 1000;
}

/** The moment that is so many seconds from midnight of the date, ISO 8601. */
export function momentAt(date: string, seconds: number): string {
  return new Date(osloMidnight(date) + seconds * 1000).toISOString();
}

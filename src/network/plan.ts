import { osloDate, osloIso } from '@/core/oslo-time';
import type { EnturQueryOptions } from '@/entur/client';
import type { BoardingStop } from '@/core/boarding';
import type { TripCard } from '@/core/trips';
import { log } from '@/logging/logger';
import type { TripId } from '@/model/types';
import { CARDS_AHEAD_SECONDS, planFrontPage, type FrontMemory, type FrontPage } from '@/network/front';
import { expectedKey, fetchExpected, withRealtime, type Expected } from '@/network/realtime';
import { indexTimetable, secondsInto } from '@/network/search';
import { fetchTimetable, joinTimetables, type Timetable } from '@/network/timetable';
import type { Point } from '@/network/geometry';
import { startOf } from '@/network/trip';
import type { Network } from '@/network/types';

/** How many times the forecasts of the vehicles in the cards are looked up and the search run again. */
const ROUNDS = 2;

/**
 * A run belongs to the day it started, so a night bus after midnight is in
 * the timetable of the day before. Before this time of day that timetable is
 * searched too, for the runs still under way.
 */
export const DAY_BEFORE_UNTIL_SECONDS = 5 * 3600;

/** How long a way through is taken to last at most, when telling whether the search reaches into the next day. */
export const TRIP_AHEAD_SECONDS = 2 * 3600;

/**
 * The dates whose timetables a search at this time of day needs besides the
 * date's own: the day before in the small hours, and the day after when a trip
 * that starts within the time looked ahead may run past midnight.
 */
export function datesBeside(date: string, nowSeconds: number): string[] {
  const shifted = (days: number) => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  };
  return [
    ...(nowSeconds < DAY_BEFORE_UNTIL_SECONDS ? [shifted(-1)] : []),
    ...(nowSeconds + CARDS_AHEAD_SECONDS + TRIP_AHEAD_SECONDS > 86400 ? [shifted(1)] : []),
  ];
}

export interface NetworkPlan {
  tripType: TripId;
  at: string;
  /** One card per bus to board next, the best one on top. */
  trips: TripCard[];
  /** The cards another card beats. */
  hidden: TripCard[];
  /** One card per bus that left its stop within the last five minutes and that no card beats. */
  left: TripCard[];
  /** The buses to pick among when the traveller says which one they are on, per stop. */
  boarding: BoardingStop[];
  /** What to remember for the next plan of this trip type, so that cards do not come and go. */
  memory: FrontMemory;
  /** How the time went, in milliseconds: fetching the timetable (0 when it was at hand), fetching forecasts, and searching. */
  timing: { timetableMs: number; forecastMs: number; searchMs: number; vehiclesLookedUp: number; trips: number };
}

/** How many days' timetables are kept. The search needs three at most: the day, and the ones before and after. */
const TIMETABLES_KEPT = 4;
const timetables = new Map<string, Promise<Timetable>>();

/** The day's timetable for the network, fetched once per date and network and kept while the app is open. */
export function timetableFor(network: Network, date: string, options: EnturQueryOptions = {}): Promise<Timetable> {
  const key = `${date}|${network.builtAt}`;
  let found = timetables.get(key);
  if (!found) {
    // The timetable is shared by every screen that searches, so it is not given up with the one that asked first:
    // another may be waiting for the same answer, and would be told of a failure that is none.
    found = fetchTimetable(network, date, { ...options, signal: undefined });
    timetables.set(key, found);
    // A failed fetch is not kept, so that the next look tries again.
    found.catch(() => timetables.delete(key));
    // The oldest goes when there are too many, so that an app left open for days does not fill up.
    for (const old of [...timetables.keys()].slice(0, Math.max(0, timetables.size - TIMETABLES_KEPT))) timetables.delete(old);
  }
  return found;
}

export interface NetworkPlanDeps {
  entur?: EnturQueryOptions;
  /** What the last plan of the trip type left to remember. */
  memory?: FrontMemory | null;
  /** True for the picker: every bus that can be boarded then has its forecast looked up. */
  boarding?: boolean;
  /**
   * Where the phone is, when that is known. The walk to the first stop is then
   * counted from there, see `startOf`. It is not logged, and not sent to Entur.
   */
  position?: Point | null;
}

/**
 * The front page from the search in the route network at this moment. The
 * search runs on the timetable first; Entur's forecast is then looked up for
 * the vehicles of the cards that are shown and for those that may be late,
 * and the search run again with it, so that a delay moves the cards. A
 * vehicle that is in no shown card keeps its timetable. In the small hours
 * the runs of the day before that are still under way are searched too, and
 * late in the evening those of the day after. Throws when Entur cannot be reached.
 */
export async function planInNetwork(network: Network, tripType: TripId, now: Date = new Date(), deps: NetworkPlanDeps = {}): Promise<NetworkPlan> {
  const entur = deps.entur ?? {};
  const date = osloDate(now);
  const nowSeconds = secondsInto(date, now);
  const started = Date.now();
  const own = await timetableFor(network, date, entur);
  const beside: Timetable[] = [];
  for (const other of datesBeside(date, nowSeconds)) beside.push(await timetableFor(network, other, entur));
  const base = joinTimetables(own, beside, nowSeconds - 3600, nowSeconds + CARDS_AHEAD_SECONDS + TRIP_AHEAD_SECONDS);
  const timetableMs = Date.now() - started;

  const { origin, target, ends, fromPosition } = startOf(network, tripType, deps.position ?? null);
  const midnight = new Date(osloIso(date, '00:00')).getTime();

  let searchMs = 0;
  let forecastMs = 0;
  const expected = new Map<string, Expected>();
  let found: FrontPage | null = null;
  for (let round = 0; round <= ROUNDS; round++) {
    const searching = Date.now();
    const index = indexTimetable(expected.size ? withRealtime(base, expected) : base, network.stops, network.limits.transferWalkMetres);
    found = planFrontPage({ ends, index, origin, target, now, memory: deps.memory ?? null, lookUpBoarding: deps.boarding, fromPosition });
    searchMs += Date.now() - searching;
    if (round === ROUNDS) break;

    const unknown = found.lookUp.filter((vehicle) => !expected.has(expectedKey(vehicle.journeyId, vehicle.date, date)));
    if (unknown.length === 0) break;
    const fetching = Date.now();
    // A forecast is asked for by service date, and its times counted from the midnight the search counts from.
    for (const serviceDate of new Set(unknown.map((vehicle) => vehicle.date))) {
      const ids = unknown.filter((vehicle) => vehicle.date === serviceDate).map((vehicle) => vehicle.journeyId);
      const answered = await fetchExpected(ids, serviceDate, midnight, entur);
      // One Entur has no forecast for is not asked about again.
      for (const id of ids) expected.set(expectedKey(id, serviceDate, date), answered.get(id) ?? { calls: [], started: false, cancelled: false });
    }
    forecastMs += Date.now() - fetching;
  }

  const { trips, hidden, left, boarding, memory } = found!;
  const timing = { timetableMs, forecastMs, searchMs, vehiclesLookedUp: expected.size, trips: base.trips.length };
  log.event('network_planned', { tripType, cards: trips.length, hidden: hidden.length, justLeft: left.length, givenUp: memory.removed.length, ...timing });
  return { tripType, at: now.toISOString(), trips, hidden, left, boarding, memory, timing };
}

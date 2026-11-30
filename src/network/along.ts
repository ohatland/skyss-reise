import { placeShown, type BoardingChoice, type BoardingPlace, type BoardingStop } from '@/core/boarding';
import type { EnturQueryOptions } from '@/entur/client';
import { fetchJourneyCalls, type JourneyCall } from '@/entur/journey';
import type { TripId } from '@/model/types';
import { choiceAt, forecastOf, inOrder } from '@/network/boarding';
import { timetableAround } from '@/network/plan';
import { withRealtime, type Expected } from '@/network/realtime';
import { byStopIndex, earliestFinder, indexTimetable, secondsInto, walksBetween, type SearchIndex } from '@/network/search';
import { oneOfEachRun } from '@/network/timetable';
import { accessFor } from '@/network/trip';
import type { Network } from '@/network/types';
import { follow, type Following, type VehicleRef } from '@/onboard/vehicle';

/**
 * The vehicles a traveller may be on who has not said that they got off the
 * one before, or that they boarded it at all: those that have left the stops
 * they may have changed at, and those about to. See docs/design/ga-om-bord.md.
 */

/** How long ago a vehicle may have left and still be listed. */
export const ALONG_BACK_SECONDS = 30 * 60;

/** How far ahead vehicles are listed. */
export const ALONG_AHEAD_SECONDS = 15 * 60;

/** How long before the traveller was at the stop by the forecast a vehicle may have left it and be one they caught. */
const CAUGHT_SECONDS = 60;

/** A vehicle that left this long before by the timetable may be late: its forecast is asked for. */
const LATE_SECONDS = 15 * 60;

/** How far ahead a way on from a vehicle is looked for. */
const WAY_AHEAD_SECONDS = 3 * 3600;

/** A stop the traveller may have got off at, and when they were there. */
export interface Been {
  stopId: string;
  /** ISO 8601. */
  at: string;
  /** The trip told them to change there. */
  told?: boolean;
}

/**
 * The stops the vehicle has come to since the traveller boarded it, where they
 * can have got off, the last one last. A stop it is about to come to is one of
 * them: what Entur has measured is a little behind. `toldAt` is the stop the
 * plan told them to get off at.
 */
export function stopsComeTo(journey: JourneyCall[], following: Following, now: Date, toldAt: string | null = null): Been[] {
  const followed = follow(journey, following, now);
  if (!followed) return [];
  return followed.calls.flatMap((call, i) => {
    if (call.cancelled || !call.forAlighting || i <= (followed.boarding ?? -1)) return [];
    const at = call.actualArrival ?? call.expectedArrival;
    const come = followed.passed[i] || call.actualArrival !== null || new Date(at).getTime() <= now.getTime() + CAUGHT_SECONDS * 1000;
    return come ? [{ stopId: call.stopPlaceId, at, told: call.stopPlaceId === toldAt }] : [];
  });
}

/** A place the traveller may have changed at, by name, with the stops around it by index. */
interface Place {
  id: string;
  name: string;
  told: boolean;
  /** Where in the order they came to it last, and when they first did. */
  order: number;
  since: number;
  around: Set<number>;
}

type Stops = Pick<SearchIndex, 'timetable' | 'stops' | 'walks'>;

function placesOf({ timetable, stops, walks }: Stops, been: Been[]): Place[] {
  const stopIndex = new Map(timetable.stops.map((id, i) => [id, i]));
  const byName = new Map<string, Place>();
  been.forEach(({ stopId, at, told }, order) => {
    const stop = stopIndex.get(stopId);
    if (stop === undefined) return;
    const { name } = stops[stop];
    const before = byName.get(name);
    byName.set(name, {
      id: stopId,
      name,
      told: Boolean(told) || (before?.told ?? false),
      order,
      since: Math.min(secondsInto(timetable.date, new Date(at)) - CAUGHT_SECONDS, before?.since ?? Infinity),
      around: new Set([...(before?.around ?? []), stop, ...walks[stop].map((walk) => walk.to)]),
    });
  });
  return [...byName.values()].sort((a, b) => b.order - a.order);
}

/** The runs under way in the time listed, each departure once and without the vehicle the traveller was on, by index. */
function runsNow({ timetable: { trips, date } }: Stops, nowSeconds: number, own: VehicleRef | null, lateSeconds: number): number[] {
  const standsFor = oneOfEachRun(trips);
  const ownRun = own === null ? -1 : trips.findIndex((trip) => trip.journeyId === own.serviceJourneyId && (trip.date ?? date) === own.date);
  return trips.flatMap((trip, t) => {
    if (standsFor[t] !== t || (ownRun >= 0 && standsFor[ownRun] === t)) return [];
    const under = trip.times[trip.times.length - 1] >= nowSeconds - ALONG_BACK_SECONDS - lateSeconds && trip.times[0] <= nowSeconds + ALONG_AHEAD_SECONDS;
    return under ? [t] : [];
  });
}

/** Calls back for every run and position that left the place in the time listed. */
function departuresAt({ timetable: { trips } }: Stops, runs: number[], place: Place, nowSeconds: number, lateSeconds: number, take: (t: number, position: number) => void): void {
  const from = Math.max(place.since, nowSeconds - ALONG_BACK_SECONDS) - lateSeconds;
  for (const t of runs) {
    const trip = trips[t];
    for (let position = 0; position < trip.stops.length - 1; position++) {
      if (!place.around.has(trip.stops[position])) continue;
      if (trip.times[position] >= from && trip.times[position] <= nowSeconds + ALONG_AHEAD_SECONDS) take(t, position);
    }
  }
}

/**
 * The vehicles whose forecast is worth having for a place: those that left in
 * the time listed, and those that by the timetable left up to LATE_SECONDS
 * before and may be late.
 */
export function vehiclesAt(network: Stops, been: Been[], placeId: string, now: Date, own: VehicleRef | null = null): BoardingChoice[] {
  const place = placesOf(network, been).find((one) => one.id === placeId);
  if (!place) return [];
  const nowSeconds = secondsInto(network.timetable.date, now);
  const found: BoardingChoice[] = [];
  departuresAt(network, runsNow(network, nowSeconds, own, LATE_SECONDS), place, nowSeconds, LATE_SECONDS, (t, position) => found.push(choiceAt(network, network.timetable.trips[t], position, nowSeconds)));
  return found;
}

/**
 * The vehicles to pick among, for stops the traveller may have got off at, in
 * the order they came to them. One place per such stop by name, the last one
 * first, and in it one list per stop by name: the stop itself and those within
 * a walk of it, the one the fewest lines call at first, since that is where one
 * vehicle is soonest found. A stop within a walk of two places is at both.
 *
 * A vehicle is listed when it left after the traveller was there, at most
 * ALONG_BACK_SECONDS ago, or leaves within ALONG_AHEAD_SECONDS, and leads to
 * the target without riding back past the stop it left. `own` is the vehicle
 * the traveller was on.
 */
export function boardingAlong(index: SearchIndex, target: Map<number, number>, been: Been[], now: Date, own: VehicleRef | null = null): BoardingPlace[] {
  const { date, trips, stops } = index.timetable;
  const nowSeconds = secondsInto(date, now);
  const stopIndex = new Map(stops.map((id, i) => [id, i]));
  const places = placesOf(index, been);

  const near = new Set(places.flatMap((place) => [...place.around]));
  const linesAt = new Map<number, Set<string>>([...near].map((stop) => [stop, new Set()]));
  for (const trip of trips) for (const stop of trip.stops) linesAt.get(stop)?.add(trip.line);

  const runOf = new Map(trips.map((trip) => [`${trip.journeyId}|${trip.date ?? date}`, trip]));
  const find = earliestFinder(index, target, nowSeconds + WAY_AHEAD_SECONDS);
  /** Whether a vehicle, boarded at a position and now where it is, leads on without riding back past the stop it left. */
  const leadsFrom = (t: number, position: number): boolean => {
    const trip = trips[t];
    const ahead = trip.times.findIndex((time) => time >= nowSeconds);
    // It has come to its last stop.
    if (ahead < 0) return false;
    const way = find({ trip: t, position: Math.max(position, Math.min(ahead - 1, trip.stops.length - 2)) }, 0);
    if (!way) return false;
    const { name } = index.stops[trip.stops[position]];
    return way.rides.slice(1).every((ride) => {
      const run = runOf.get(`${ride.journeyId}|${ride.date}`)!;
      const [from, to] = [stopIndex.get(ride.from.id)!, stopIndex.get(ride.to.id)!];
      // By the time too: a run may call at a stop twice.
      const on = run.stops.findIndex((stop, i) => stop === from && run.times[i] === ride.departs);
      const off = run.stops.findIndex((stop, i) => i > on && stop === to && run.times[i] === ride.arrives);
      return !run.stops.slice(on + 1, off + 1).some((stop) => index.stops[stop].name === name);
    });
  };
  // Asked about once, also where the stop is at two places.
  const known = new Map<string, boolean>();
  const leadsOn = (t: number, position: number): boolean => {
    const key = `${t}|${position}`;
    const before = known.get(key);
    if (before !== undefined) return before;
    const leads = leadsFrom(t, position);
    known.set(key, leads);
    return leads;
  };

  const runs = runsNow(index, nowSeconds, own, 0);
  return places.flatMap((place) => {
    const lists = new Map<string, { stop: BoardingStop; lines: number }>();
    const listed = new Set<string>();
    departuresAt(index, runs, place, nowSeconds, 0, (t, position) => {
      const stop = trips[t].stops[position];
      const at = index.stops[stop];
      const key = `${t}|${at.name}`;
      if (listed.has(key) || !leadsOn(t, position)) return;
      listed.add(key);
      let list = lists.get(at.name);
      if (!list) lists.set(at.name, (list = { stop: { stop: { id: at.id, name: at.name }, choices: [] }, lines: 0 }));
      list.lines = Math.max(list.lines, linesAt.get(stop)!.size);
      list.stop.choices.push(choiceAt(index, trips[t], position, nowSeconds));
    });
    if (lists.size === 0) return [];
    const ordered = [...lists.values()].sort((a, b) => a.lines - b.lines || a.stop.stop.name.localeCompare(b.stop.stop.name, 'nb'));
    const { id, name, told } = place;
    return [{ id, name, told, stops: ordered.map(({ stop }) => ({ ...stop, choices: inOrder(stop.choices) })) }];
  });
}

export interface AlongOptions {
  /** The vehicle the traveller was on. */
  own?: VehicleRef | null;
  /** The place whose vehicles are shown, when the traveller has picked one. */
  picked?: string | null;
  entur?: EnturQueryOptions;
}

/**
 * The same against Entur, with the forecast for the vehicles of the place that
 * is shown: in town there are over a hundred at the others. Throws when Entur
 * cannot be reached.
 */
export async function fetchBoardingAlong(network: Network, tripType: TripId, been: Been[], date: string, now: Date = new Date(), options: AlongOptions = {}): Promise<BoardingPlace[]> {
  if (been.length === 0) return [];
  const own = options.own ?? null;
  const base = await timetableAround(network, date, secondsInto(date, now), options.entur);
  const target = byStopIndex(base.stops, accessFor(network, tripType).target);
  const walks = walksBetween(base.stops, network.stops, network.limits.transferWalkMetres);
  const expected = new Map<string, Expected>();
  const look = () => boardingAlong(indexTimetable(expected.size ? withRealtime(base, expected) : base, network.stops, network.limits.transferWalkMetres), target, been, now, own);
  const ask = async (id: string) => {
    const vehicles = vehiclesAt({ timetable: base, stops: network.stops, walks }, been, id, now, own);
    for (const [key, one] of await forecastOf(base, vehicles, options.entur ?? {})) expected.set(key, one);
  };

  // The place that is likely to be shown is asked about first. Where its vehicles turn out not to be listed, another
  // is shown, and that is asked about too.
  const likely = placesOf({ timetable: base, stops: network.stops, walks }, been);
  const first = likely.find((place) => place.id === options.picked) ?? likely.find((place) => place.told) ?? likely[0];
  if (!first) return [];
  await ask(first.id);
  const places = look();
  const shown = placeShown(places, options.picked ?? null);
  if (!shown || shown.id === first.id) return places;
  await ask(shown.id);
  return look();
}

/**
 * The vehicles a traveller may have changed to from the one they are followed
 * on. `toldAt` is the stop the plan told them to get off at. Throws when Entur
 * cannot be reached.
 */
export async function fetchBoardingFromVehicle(
  network: Network,
  tripType: TripId,
  following: Following,
  toldAt: string | null,
  now: Date = new Date(),
  options: Omit<AlongOptions, 'own'> = {},
): Promise<BoardingPlace[]> {
  const journey = await fetchJourneyCalls(following.serviceJourneyId, following.date, options.entur);
  return fetchBoardingAlong(network, tripType, stopsComeTo(journey, following, now, toldAt), following.date, now, { ...options, own: following });
}

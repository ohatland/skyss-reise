import { TICKET_AUTHORITIES } from '@/config';
import { nextWeekday } from '@/core/oslo-time';
import type { EnturQueryOptions } from '@/entur/client';
import { fetchStopLocations } from '@/entur/vehicles';
import { log } from '@/logging/logger';
import { COMMUTE } from '@/model/places';
import type { Place, TripEnds } from '@/model/types';
import { delimitLines } from '@/network/delimit';
import { fetchLineNetwork, fetchLinesNamed, fetchPassings, fetchSampleJourneys, type LineNetwork, type LinePattern, type Passing } from '@/network/entur';
import { metresBetween, walkSeconds, type Point } from '@/network/geometry';
import { DEFAULT_EXCLUDED, isAirportCoach, isExcluded, wantsAirportCoach } from '@/network/lines';
import type { Access, Network, NetworkLimits, NetworkPattern, NetworkStop } from '@/network/types';

/** Sorts line codes the way a timetable does: 23, 23E, 50E, 400. */
export function sortLines(lines: Iterable<string>): string[] {
  return [...new Set(lines)].sort((a, b) => {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    if (Number.isNaN(na) !== Number.isNaN(nb)) return Number.isNaN(na) ? 1 : -1;
    if (na !== nb && !Number.isNaN(na)) return na - nb;
    return a.localeCompare(b, 'nb');
  });
}

/**
 * The limits proposed after the exploration on 28 November 2026: with them
 * everything the traveller had ridden and saved was inside. See docs/plan.md.
 */
export const DEFAULT_LIMITS: NetworkLimits = {
  maxVehicles: 4,
  slowerFactor: 2.25,
  transferWalkMetres: 300,
  transferSeconds: 60,
  addressWalkMetres: 2000,
};

/** How far beyond the two addresses the area reaches, in degrees: about 7 km north and south, 11 km east and west. */
const AREA_MARGIN = { latitude: 0.06, longitude: 0.21 };

export interface Area {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** The area the network is built in: around the two addresses, with a margin for the ways through town. */
export function areaAround(points: Point[]): Area {
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  return {
    south: Math.min(...latitudes) - AREA_MARGIN.latitude,
    north: Math.max(...latitudes) + AREA_MARGIN.latitude,
    west: Math.min(...longitudes) - AREA_MARGIN.longitude,
    east: Math.max(...longitudes) + AREA_MARGIN.longitude,
  };
}

/** Where a place is: its own coordinates, or those of its stop. Null when the stop is not among the stops given. */
export function pointOf(place: Place, stops: Map<string, Point>): Point | null {
  if (place.coordinates) return place.coordinates;
  return (place.stopPlaceId && stops.get(place.stopPlaceId)) || null;
}

/** The stops a trip can start or end at for a place: the stop itself, or every stop within walking distance of the address. */
export function accessOf(place: Place, stops: NetworkStop[], addressWalkMetres: number): Access {
  if (place.stopPlaceIds?.length) return Object.fromEntries(place.stopPlaceIds.map((id) => [id, 0]));
  if (place.stopPlaceId) return { [place.stopPlaceId]: 0 };
  if (!place.coordinates) return {};
  const access: Access = {};
  for (const stop of stops) {
    const metres = metresBetween(place.coordinates, stop);
    if (metres <= addressWalkMetres) access[stop.id] = walkSeconds(metres);
  }
  return access;
}

/**
 * A variant with its run times, at the stops that are known: those Entur places
 * on the map. Null when fewer than two are left. The times count from when the
 * vehicle leaves the first stop that is kept.
 */
export function withRunTimes(pattern: LinePattern, passings: Passing[], known: Set<string>): NetworkPattern | null {
  const kept: Passing[] = [];
  for (const passing of passings) {
    if (!known.has(passing.stop)) continue;
    const last = kept[kept.length - 1];
    // Two platforms of one stop place in a row are one stop: arrive at the first, leave from the last.
    if (last?.stop === passing.stop) last.depart = passing.depart;
    else kept.push({ ...passing });
  }
  if (kept.length < 2) return null;
  const start = kept[0].depart;
  return {
    id: pattern.id,
    line: pattern.line,
    lineId: pattern.lineId,
    mode: pattern.mode,
    stops: kept.map((passing) => passing.stop),
    arrive: kept.map((passing) => passing.arrive - start),
    depart: kept.map((passing) => passing.depart - start),
  };
}

export interface BuildProgress {
  step: 'lines' | 'stops' | 'journeys' | 'times' | 'delimiting';
}

export interface BuildDeps {
  entur?: EnturQueryOptions;
  limits?: NetworkLimits;
  now?: Date;
  onProgress?: (progress: BuildProgress) => void;
  /** The two addresses. Home and work unless given. */
  places?: { home: Place; work: Place };
  /** The two places of a saved or a one-off trip, in place of home and work. Their stops are found by name. */
  ends?: TripEnds;
  /** The lines the traveller never wants. The airport coach unless given. */
  excluded?: string[];
  /** Leaves `network_built` out of the log, for a caller that logs the building itself. */
  silent?: boolean;
  /** How every line runs, from `fetchLines` with the same list, when the caller builds several networks and has fetched it once. */
  every?: LineNetwork;
}

/** What the airport coaches are called at Entur. */
const AIRPORT_COACH_NAME = 'Flybuss';

/**
 * How every line that may be in runs: those of the ticket's authorities, and
 * the airport coaches when the traveller has taken them off the list of lines
 * they never want. A line on the list is left out here, before the lines that
 * lead through are chosen, so that the fastest way is one the traveller would take.
 */
export async function fetchLines(excluded: string[], options?: EnturQueryOptions): Promise<LineNetwork> {
  const ticket = await fetchLineNetwork(TICKET_AUTHORITIES, options);
  const points = new Map(ticket.points);
  let patterns = ticket.patterns;
  if (wantsAirportCoach(excluded)) {
    const coaches = await fetchLinesNamed(AIRPORT_COACH_NAME, options);
    for (const [id, point] of coaches.points) points.set(id, point);
    // An airport coach run for one of the ticket's authorities is among the lines already.
    patterns = [...patterns, ...coaches.patterns.filter(isAirportCoach)];
  }
  return { points, patterns: patterns.filter((pattern) => !isExcluded(pattern, excluded)) };
}

/** How far from where Entur places a stop the other stop places with its name may be and still be that stop. */
const SAME_STOP_METRES = 500;

/**
 * A stop the traveller has picked, with every stop place that is that stop:
 * itself, and those near it with the same name. Entur's search gives a
 * terminal as one stop place that no line calls at, and the lines call at its
 * parts. A stop none of the lines call at is taken as an address, so that the
 * trip starts or ends at the stops around it. An address is given back as it is.
 */
export async function resolveStop(place: Place, points: Map<string, Point>, options: EnturQueryOptions = {}): Promise<Place> {
  const { stopPlaceId, coordinates, ...rest } = place;
  if (!stopPlaceId || !coordinates) return place;
  const near = [...points].filter(([id, point]) => id !== stopPlaceId && metresBetween(point, coordinates) <= SAME_STOP_METRES).map(([id]) => id);
  const named = (await fetchStopLocations(near, options)).filter((stop) => stop.name === place.name).map((stop) => stop.id);
  const ids = [...(points.has(stopPlaceId) ? [stopPlaceId] : []), ...named];
  return ids.length ? { ...rest, coordinates, stopPlaceId, stopPlaceIds: ids } : { ...rest, coordinates };
}

/**
 * Round one of the mapping: builds the route network between home and work
 * from Entur, with no departure times. It fetches how every line of the
 * ticket's authorities runs, the stops of the area, and the run times of one
 * journey per variant, and keeps the lines that can be part of a trip either
 * way within the limits. Throws when Entur cannot be reached.
 */
export async function buildNetwork(deps: BuildDeps = {}): Promise<Network> {
  const started = Date.now();
  const limits = deps.limits ?? DEFAULT_LIMITS;
  const now = deps.now ?? new Date();
  const date = nextWeekday(now);
  const progress = (step: BuildProgress['step']) => deps.onProgress?.({ step });

  const excluded = deps.excluded ?? DEFAULT_EXCLUDED;

  progress('lines');
  const every = deps.every ?? (await fetchLines(excluded, deps.entur));

  const ends = deps.ends && {
    from: await resolveStop(deps.ends.from, every.points, deps.entur),
    to: await resolveStop(deps.ends.to, every.points, deps.entur),
  };
  const { home, work } = ends ? { home: ends.from, work: ends.to } : (deps.places ?? { home: COMMUTE.from, work: COMMUTE.to });

  // The area is drawn around the two places.
  const points = [home, work].flatMap((place) => pointOf(place, every.points) ?? []);
  if (points.length < 2) throw new Error('The route network needs to know where home and work are');
  const area = areaAround(points);
  const inside = (stop: string) => {
    const point = every.points.get(stop);
    return Boolean(point && point.latitude >= area.south && point.latitude <= area.north && point.longitude >= area.west && point.longitude <= area.east);
  };
  // A variant with two stops or more in the area is a candidate, and is kept whole: a way through may leave the area.
  const candidates = every.patterns.filter((pattern) => pattern.stops.filter(inside).length >= 2);
  const known = new Set(every.points.keys());
  const located = (ids: Iterable<string>): NetworkStop[] =>
    [...new Set(ids)].flatMap((id) => {
      const point = every.points.get(id);
      return point ? [{ id, name: '', ...point }] : [];
    });

  progress('journeys');
  const samples = await fetchSampleJourneys([...new Set(candidates.map((pattern) => pattern.lineId))], date, deps.entur);
  progress('times');
  const passings = await fetchPassings([...new Set(samples.values())], deps.entur);

  const patterns = candidates.flatMap((pattern) => {
    const journey = samples.get(pattern.id);
    return (journey && withRunTimes(pattern, passings.get(journey) ?? [], known)) || [];
  });

  progress('delimiting');
  const stops = located(patterns.flatMap((pattern) => pattern.stops));
  const atHome = accessOf(home, stops, limits.addressWalkMetres);
  const atWork = accessOf(work, stops, limits.addressWalkMetres);
  const toWork = delimitLines(patterns, stops, atHome, atWork, limits);
  const fromWork = delimitLines(patterns, stops, atWork, atHome, limits);

  const lines = new Set([...toWork.lines, ...fromWork.lines]);
  const kept = patterns.filter((pattern) => lines.has(pattern.line));
  progress('stops');
  const named = new Map((await fetchStopLocations(located(kept.flatMap((pattern) => pattern.stops)).map((stop) => stop.id), deps.entur)).map((stop) => [stop.id, stop.name]));
  const network: Network = {
    builtAt: now.toISOString(),
    date,
    lines: sortLines([...lines]),
    patterns: kept,
    stops: located(kept.flatMap((pattern) => pattern.stops)).map((stop) => ({ ...stop, name: named.get(stop.id) ?? stop.id })),
    fastestSeconds: { toWork: toWork.fastestSeconds, fromWork: fromWork.fastestSeconds },
    limits,
    ...(ends ? { ends } : {}),
    excluded,
  };

  // Of a one-off trip only that it was searched for, and the time it took, is logged: see the one-off hook.
  if (deps.silent) return network;
  // Numbers only: how much was built and how long it took. Neither the places nor the lines.
  log.event('network_built', {
    lines: network.lines.length,
    patterns: network.patterns.length,
    stops: network.stops.length,
    candidates: candidates.length,
    fastestToWork: toWork.fastestSeconds,
    fastestFromWork: fromWork.fastestSeconds,
    ms: Date.now() - started,
  });
  return network;
}

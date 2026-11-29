import { placeName, walkMinutes } from '@/core/front-page';
import { delayText } from '@/core/map';
import { rowsOnBoard } from '@/core/on-board';
import { formatClock } from '@/core/time';
import { keepsTimetable, type PlannedTrip, type RideRow, type TripRow } from '@/core/trips';
import type { VehiclePosition } from '@/entur/vehicles';
import { COMMUTE } from '@/model/places';
import { placeRef, type Place, type StopRef, type TripId } from '@/model/types';
import { metresBetween, type Point } from '@/network/geometry';
import type { Network } from '@/network/types';

/**
 * One trip on the map: which of the vehicles that report are the trip's own,
 * the way each of them drives between where the traveller boards and gets
 * off, the walks, and the stops. See docs/design/kart.md.
 */

/** The way a vehicle drives from one stop to the next, as Entur has it. The stops are stop places. */
export interface StopSection {
  from: string;
  to: string;
  points: Point[];
}

/**
 * Reads a line written as an encoded polyline, with five decimals, which is
 * how Entur gives the way between two stops. A text that ends in the middle
 * of a number gives the points before it.
 */
export function decodePolyline(encoded: string): Point[] {
  const points: Point[] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    for (;;) {
      if (index >= encoded.length) return null;
      const byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
      if (byte < 0x20) break;
    }
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  for (;;) {
    const [north, east] = [next(), next()];
    if (north === null || east === null) return points;
    latitude += north;
    longitude += east;
    points.push({ latitude: latitude / 1e5, longitude: longitude / 1e5 });
  }
}

/**
 * The way a vehicle drives from the stop where the traveller boards to the
 * one where they get off, cut out of the way of its whole journey. Null when
 * the journey does not call at the two in that order, or a part of the way
 * between them is missing.
 */
export function sectionBetween(sections: StopSection[], fromStop: string, toStop: string): Point[] | null {
  const start = sections.findIndex((section) => section.from === fromStop);
  if (start < 0) return null;
  const end = sections.findIndex((section, index) => index >= start && section.to === toStop);
  if (end < 0) return null;
  const points: Point[] = [];
  for (const section of sections.slice(start, end + 1)) {
    if (section.points.length === 0) return null;
    points.push(...section.points);
  }
  return points.length >= 2 ? points : null;
}

/**
 * The same way as straight lines from stop to stop, from the route network:
 * the variant of the line that calls at the two stops in that order with the
 * fewest stops between. With no such variant, one line from the first stop to
 * the second. Empty when the network does not know where the two stops are.
 */
export function straightBetween(network: Pick<Network, 'patterns' | 'stops'> | null, ride: Pick<RideRow, 'line' | 'from' | 'to'>): Point[] {
  if (!network) return [];
  const where = new Map(network.stops.map((stop) => [stop.id, stop]));
  let best: string[] | null = null;
  for (const pattern of network.patterns) {
    if (pattern.line !== ride.line) continue;
    const start = pattern.stops.indexOf(ride.from.id);
    const end = start < 0 ? -1 : pattern.stops.indexOf(ride.to.id, start + 1);
    if (end < 0) continue;
    const stops = pattern.stops.slice(start, end + 1);
    if (!best || stops.length < best.length) best = stops;
  }
  const points = (best ?? [ride.from.id, ride.to.id]).flatMap((id): Point[] => {
    const stop = where.get(id);
    return stop ? [{ latitude: stop.latitude, longitude: stop.longitude }] : [];
  });
  return points.length >= 2 ? points : [];
}

/** One line on the map: a vehicle's way, or a walk, which is drawn dashed. */
export interface RouteLeg {
  key: string;
  kind: 'ride' | 'walk';
  points: Point[];
  /** For a vehicle: true when the way follows the road, false when it is straight lines between the stops. */
  road: boolean;
}

/** A stop of the trip, with what the traveller does there. */
export interface TripStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  role: 'board' | 'change' | 'leave';
}

export interface TripRoute {
  legs: RouteLeg[];
  stops: TripStop[];
  /** Every point of the route, which is what the map opens around. */
  points: Point[];
}

/** A change of platform shorter than this is not drawn as a walk. */
const SAME_SPOT_METRES = 5;

/** The traveller's own places, by the id a trip names them with: the two of the network, and those in the code for a network from before it had any. */
function placesOf(network: Pick<Network, 'ends'> | null): Map<string, Point> {
  const places: Place[] = [COMMUTE.from, COMMUTE.to, ...(network?.ends ? [network.ends.from, network.ends.to] : [])];
  return new Map(places.flatMap((place): [string, Point][] => (place.coordinates ? [[placeRef(place).id, place.coordinates]] : [])));
}

/**
 * The route of a trip: each vehicle's way from where the traveller boards to
 * where they get off, along the road where `sections` has the way of its
 * journey and as straight lines between the stops of the route network
 * otherwise; the walks, straight; and the stops where the traveller boards,
 * changes and gets off. A stop stands where the way of its vehicle begins or
 * ends, so that the dot lies on the line.
 */
export function tripRoute(rows: TripRow[], network: Pick<Network, 'patterns' | 'stops' | 'ends'> | null, sections: Map<string, StopSection[]> = new Map()): TripRoute {
  const stopAt = new Map((network?.stops ?? []).map((stop) => [stop.id, { latitude: stop.latitude, longitude: stop.longitude }]));
  const places = placesOf(network);
  const where = (ref: StopRef): Point | null => stopAt.get(ref.id) ?? places.get(ref.id) ?? null;

  // The vehicles first: the walks begin and end where their ways do.
  const rides = rows.map((row): RouteLeg | null => {
    if (row.kind !== 'ride') return null;
    const key = `${row.serviceJourneyId}|${row.from.id}`;
    const road = sectionBetween(sections.get(row.serviceJourneyId) ?? [], row.from.id, row.to.id);
    return { key, kind: 'ride', points: road ?? straightBetween(network, row), road: road !== null };
  });
  const startOf = (index: number): Point | null => rides[index]?.points[0] ?? null;
  const endOf = (index: number): Point | null => rides[index]?.points.at(-1) ?? null;

  const legs: RouteLeg[] = [];
  const stops: TripStop[] = [];
  const rideIndexes = rows.flatMap((row, index) => (row.kind === 'ride' ? [index] : []));
  const addStop = (ref: StopRef, point: Point | null, role: TripStop['role']) => {
    if (!point || stops.some((stop) => stop.id === ref.id)) return;
    stops.push({ id: ref.id, name: ref.name, ...point, role });
  };

  rows.forEach((row, index) => {
    if (row.kind === 'walk') {
      const from = (rows[index - 1]?.kind === 'ride' ? endOf(index - 1) : null) ?? where(row.from);
      const to = (rows[index + 1]?.kind === 'ride' ? startOf(index + 1) : null) ?? where(row.to);
      if (from && to) legs.push({ key: `walk|${index}`, kind: 'walk', points: [from, to], road: false });
      return;
    }
    const leg = rides[index]!;
    // Two vehicles in a row change at one stop: the few steps between the platforms join their ways.
    const before = rows[index - 1]?.kind === 'ride' ? endOf(index - 1) : null;
    const start = leg.points[0];
    if (before && start && metresBetween(before, start) > SAME_SPOT_METRES) legs.push({ key: `walk|${index}`, kind: 'walk', points: [before, start], road: false });
    if (leg.points.length >= 2) legs.push(leg);
    const [first, last] = [index === rideIndexes[0], index === rideIndexes.at(-1)];
    addStop(row.from, startOf(index) ?? where(row.from), first ? 'board' : 'change');
    addStop(row.to, endOf(index) ?? where(row.to), last ? 'leave' : 'change');
  });

  return { legs, stops, points: [...legs.flatMap((leg) => leg.points), ...stops] };
}

type RideId = Pick<RideRow, 'serviceJourneyId' | 'date'>;

/**
 * The vehicles of the trip among those that report: the ones on the very
 * journeys the trip rides, in the order it rides them. A vehicle that does
 * not say which day its journey is of is taken by the journey alone.
 */
export function vehiclesOfTrip(rides: RideId[], vehicles: VehiclePosition[]): VehiclePosition[] {
  return rides.flatMap((ride) => {
    const found = vehicles.find((vehicle) => vehicle.serviceJourneyId === ride.serviceJourneyId && (!vehicle.date || vehicle.date === ride.date));
    return found ? [found] : [];
  });
}

/** "50E", "50E og 410", "50E, 410 og 600". */
function listed(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} og ${names.at(-1)}`;
}

/**
 * Why a vehicle of the trip is not on the map, so that the map does not seem
 * empty for no reason: it has not started, it does not report where it is
 * now, or it is light rail or boat, which never do. Null when every vehicle
 * is shown, and before the first answer (`vehicles` null).
 */
export function missingVehiclesText(rides: (RideId & Pick<RideRow, 'line' | 'mode' | 'started'>)[], vehicles: VehiclePosition[] | null): string | null {
  if (!vehicles) return null;
  const shown = new Set(vehiclesOfTrip(rides, vehicles).map((vehicle) => vehicle.serviceJourneyId));
  const missing = rides.filter((ride) => !shown.has(ride.serviceJourneyId));
  const lines = (those: typeof missing) => listed([...new Set(those.map((ride) => ride.line))]);
  const never = missing.filter((ride) => keepsTimetable(ride.mode));
  const waiting = missing.filter((ride) => !keepsTimetable(ride.mode) && !ride.started);
  const silent = missing.filter((ride) => !keepsTimetable(ride.mode) && ride.started);
  const parts = [
    ...(waiting.length ? [`${lines(waiting)} har ikke startet ennå.`] : []),
    ...(silent.length ? [`${lines(silent)} melder ikke posisjon nå.`] : []),
    ...(never.length ? [`${lines(never)} melder aldri posisjon (bybane og båt).`] : []),
  ];
  return parts.length ? parts.join(' ') : null;
}

/** One row of the trip as a list, where there is no map: what, where and when. */
export interface LegLine {
  key: string;
  /** The line number, or empty for a walk. */
  line: string;
  text: string;
  /** "16:09–16:31" for a vehicle, "5 min" for a walk. */
  time: string;
}

/** The trip as a list: one row per walk and vehicle, with the stops where the traveller boards and gets off. */
export function legLines(rows: TripRow[]): LegLine[] {
  return rows.map((row, index) =>
    row.kind === 'ride'
      ? {
          key: `${row.serviceJourneyId}|${row.from.id}`,
          line: row.line,
          text: `${row.from.name} → ${row.to.name}`,
          time: `${formatClock(row.departure.expected)}–${formatClock(row.arrival.expected)}`,
        }
      : { key: `walk|${index}`, line: '', text: `Gå fra ${placeName(row.from)} til ${placeName(row.to)}`, time: `${walkMinutes(row.seconds)} min` },
  );
}

/** The heading of the screen: the lines of the trip in order, "50E → 410". "Til fots" for a trip without a vehicle. */
export function tripHeading(rows: TripRow[]): string {
  const lines = rows.flatMap((row) => (row.kind === 'ride' ? [row.line] : []));
  return lines.length ? lines.join(' → ') : 'Til fots';
}

/** A card that is shown on the map, and where it was pressed. */
export interface TripOnMap {
  trip: PlannedTrip;
  tripType: TripId;
  /**
   * Where the card stood: on the front page, on board while the traveller
   * waits at a stop, or on board while they are on a vehicle.
   */
  source: 'front' | 'waiting' | 'riding';
  /** The network the trip was found in. */
  network?: Network;
}

/**
 * The rows the map shows. A traveller who waits at a stop has left the first
 * vehicle of the card, so the map shows what comes after it.
 */
export function rowsOnMap(shown: Pick<TripOnMap, 'trip' | 'source'>): TripRow[] {
  return shown.source === 'waiting' ? rowsOnBoard(shown.trip) : shown.trip.rows;
}

/** The first vehicle the map's "Gå om bord" is for: the one that would be boarded next. Null on a vehicle, and with no vehicle left. */
export function rideToBoard(shown: Pick<TripOnMap, 'trip' | 'source'>): RideRow | null {
  if (shown.source === 'riding') return null;
  return rowsOnMap(shown).find((row): row is RideRow => row.kind === 'ride') ?? null;
}

/**
 * What the list says about one vehicle of the trip: its delay as it reports
 * it, or why it is not there. Empty before the first answer.
 */
export function rideVehicleText(ride: RideId & Pick<RideRow, 'mode' | 'started'>, vehicles: VehiclePosition[] | null): string {
  if (!vehicles) return '';
  const [found] = vehiclesOfTrip([ride], vehicles);
  if (found) return delayText(found.delaySeconds);
  if (keepsTimetable(ride.mode)) return 'melder aldri posisjon';
  return ride.started ? 'melder ikke posisjon nå' : 'har ikke startet';
}

/** What a screen reader says a press on a card does. */
export const SHOW_ON_MAP_HINT = 'Viser reisen i kartet';

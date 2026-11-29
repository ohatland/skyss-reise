import { osloIso } from '@/core/oslo-time';
import { enturQuery, type EnturQueryOptions } from '@/entur/client';
import type { Network } from '@/network/types';

/** One vehicle's run on a day: the stops it calls at, as indexes into the timetable's stops, and when it leaves each. */
export interface TimetableTrip {
  line: string;
  mode: string;
  journeyId: string;
  /**
   * The service date of the run, where it is another than the timetable's: a
   * run from the day before or after, joined in with its times moved. With the
   * journey id it identifies the vehicle.
   */
  date?: string;
  stops: number[];
  /** Seconds from midnight of the timetable's date. Past 86400 for a call after midnight. */
  times: number[];
  /** The timetable's own times, where `times` are Entur's forecast for a vehicle looked up. Absent otherwise. */
  aimed?: number[];
  /** The platform at each stop, where Entur's forecast for the vehicle has been looked up. Absent otherwise. */
  platforms?: (string | null)[];
  /** What the sign of the vehicle says at each stop, where Entur's forecast for it has been looked up. Absent otherwise. */
  signs?: (string | null)[];
  /** True once Entur has recorded that the vehicle left a stop: its forecast is then measured. */
  started?: boolean;
}

/** Every run of the network's lines on one date, by the timetable. No real time. */
export interface Timetable {
  date: string;
  /** Stop place ids. The trips refer to them by index. */
  stops: string[];
  trips: TimetableTrip[];
}

/**
 * Entur lists some departures twice, as two journeys with one timetable. They
 * are one vehicle to the traveller. Two runs with the same key are such a pair:
 * the same line, stops and timetable.
 */
export const runKey = (trip: TimetableTrip): string => `${trip.line}|${trip.stops.join(',')}|${(trip.aimed ?? trip.times).join(',')}`;

/**
 * For each run, the run that stands for it: itself, or of several that are the
 * same departure, the one that reports, and failing that the first. By index.
 */
export function oneOfEachRun(trips: TimetableTrip[]): number[] {
  const groups = new Map<string, number[]>();
  trips.forEach((trip, t) => {
    const key = runKey(trip);
    const same = groups.get(key);
    if (same) same.push(t);
    else groups.set(key, [t]);
  });
  const standsFor = new Array<number>(trips.length);
  for (const same of groups.values()) {
    const one = same.find((t) => trips[t].started) ?? same[0];
    for (const t of same) standsFor[t] = one;
  }
  return standsFor;
}

const TIMETABLE_QUERY = `
  query NetworkTimetable($ids: [ID], $date: Date) {
    lines(ids: $ids) {
      publicCode
      transportMode
      journeyPatterns {
        quays { stopPlace { id } }
        serviceJourneysForDate(date: $date) { id passingTimes { departure { time dayOffset } } }
      }
    }
  }
`;

export interface TimetableResponse {
  lines: ({
    publicCode: string | null;
    transportMode: string | null;
    journeyPatterns: ({
      quays: ({ stopPlace: { id: string } | null } | null)[];
      serviceJourneysForDate: { id: string; passingTimes: ({ departure: { time: string; dayOffset: number | null } | null } | null)[] }[] | null;
    } | null)[];
  } | null)[];
}

const secondsOf = (at: { time: string; dayOffset: number | null }): number => {
  const [hours, minutes, seconds = 0] = at.time.split(':').map(Number);
  return (at.dayOffset ?? 0) * 86400 + hours * 3600 + minutes * 60 + seconds;
};

/**
 * Adds the runs in an answer to a timetable under way. The stops of a variant
 * are listed once and its runs give one time per stop, in the same order. A
 * stop that is not in the network, or has no time, is left out of the run.
 */
export function addTrips(timetable: Timetable, response: TimetableResponse, known: Map<string, number>): void {
  for (const line of response.lines) {
    if (!line?.publicCode) continue;
    for (const pattern of line.journeyPatterns) {
      if (!pattern) continue;
      const stopOf = pattern.quays.map((quay) => (quay?.stopPlace ? known.get(quay.stopPlace.id) : undefined));
      for (const journey of pattern.serviceJourneysForDate ?? []) {
        // Without one time per stop there is no telling which time belongs to which stop.
        if (journey.passingTimes.length !== stopOf.length) continue;
        const stops: number[] = [];
        const times: number[] = [];
        journey.passingTimes.forEach((passing, i) => {
          const stop = stopOf[i];
          if (stop === undefined || !passing?.departure) return;
          // Two platforms of one stop place in a row are one stop: the time it leaves the last of them.
          if (stops[stops.length - 1] === stop) times[times.length - 1] = secondsOf(passing.departure);
          else {
            stops.push(stop);
            times.push(secondsOf(passing.departure));
          }
        });
        if (stops.length > 1) timetable.trips.push({ line: line.publicCode, mode: line.transportMode ?? 'bus', journeyId: journey.id, stops, times });
      }
    }
  }
}

/**
 * The timetable of every line in the network for one date: about 0.4 MB over
 * the wire and 7 MB unpacked for 94 lines, in a dozen requests. Throws when
 * Entur cannot be reached.
 */
export async function fetchTimetable(network: Network, date: string, options: EnturQueryOptions = {}): Promise<Timetable> {
  const timetable: Timetable = { date, stops: network.stops.map((stop) => stop.id), trips: [] };
  const known = new Map(timetable.stops.map((id, index) => [id, index]));
  const lineIds = [...new Set(network.patterns.map((pattern) => pattern.lineId))];
  for (let i = 0; i < lineIds.length; i += 8) {
    const response = await enturQuery<TimetableResponse>('network_timetable', TIMETABLE_QUERY, { ids: lineIds.slice(i, i + 8), date }, options);
    addTrips(timetable, response, known);
  }
  return timetable;
}

/** Seconds from midnight of one date to midnight of another, Norwegian time. A day, but for the two nights the clocks change. */
export function secondsBetweenDates(from: string, to: string): number {
  return (new Date(osloIso(to, '00:00')).getTime() - new Date(osloIso(from, '00:00')).getTime()) / 1000;
}

/**
 * A timetable with the runs of other days joined in, their times counted from
 * midnight of the first one's date and each marked with its own service date.
 * Of the other days, only the runs that are under way at some time between
 * `from` and `until` are taken, both in seconds from that midnight. This is
 * how a night bus, which belongs to the day before, is found after midnight.
 */
export function joinTimetables(base: Timetable, others: Timetable[], from: number, until: number): Timetable {
  const trips = [...base.trips];
  for (const other of others) {
    if (other.date === base.date) continue;
    const moved = secondsBetweenDates(base.date, other.date);
    const stopOf = other.stops.map((id) => base.stops.indexOf(id));
    for (const trip of other.trips) {
      if (trip.times[trip.times.length - 1] + moved < from || trip.times[0] + moved > until) continue;
      trips.push({
        ...trip,
        date: other.date,
        stops: trip.stops.map((stop) => stopOf[stop]),
        times: trip.times.map((time) => time + moved),
        ...(trip.aimed ? { aimed: trip.aimed.map((time) => time + moved) } : {}),
      });
    }
  }
  return { ...base, trips };
}

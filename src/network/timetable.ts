import { enturQuery, type EnturQueryOptions } from '@/entur/client';
import type { Network } from '@/network/types';

/** One vehicle's run on a day: the stops it calls at, as indexes into the timetable's stops, and when it leaves each. */
export interface TimetableTrip {
  line: string;
  mode: string;
  journeyId: string;
  stops: number[];
  /** Seconds from midnight of the service date. Past 86400 for a call after midnight. */
  times: number[];
  /** The timetable's own times, where `times` are Entur's forecast for a vehicle looked up. Absent otherwise. */
  aimed?: number[];
  /** The platform at each stop, where Entur's forecast for the vehicle has been looked up. Absent otherwise. */
  platforms?: (string | null)[];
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

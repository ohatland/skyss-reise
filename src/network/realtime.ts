import { osloMidnight } from '@/core/oslo-time';
import { enturQuery, type EnturQueryOptions } from '@/entur/client';
import type { Timetable, TimetableTrip } from '@/network/timetable';

/** What Entur expects of one vehicle today: when it leaves each stop place it calls at, in order. */
export interface Expected {
  calls: { stop: string; aimed: number; expected: number; platform: string | null; sign?: string | null }[];
  /** True once it has left a stop. */
  started: boolean;
  cancelled: boolean;
}

interface CallResponse {
  quay: { publicCode: string | null; stopPlace: { id: string } | null } | null;
  aimedDepartureTime: string;
  expectedDepartureTime: string;
  actualDepartureTime: string | null;
  cancellation: boolean | null;
  destinationDisplay?: { frontText: string | null } | null;
}

/** Entur's forecast for the calls of one vehicle, in seconds from midnight at `midnight`. */
export function toExpected(calls: CallResponse[], midnight: number): Expected {
  const seconds = (time: string) => (new Date(time).getTime() - midnight) / 1000;
  return {
    calls: calls.flatMap((call) =>
      call.quay?.stopPlace
        ? [
            {
              stop: call.quay.stopPlace.id,
              aimed: seconds(call.aimedDepartureTime),
              expected: seconds(call.expectedDepartureTime),
              platform: call.quay.publicCode || null,
              sign: call.destinationDisplay?.frontText || null,
            },
          ]
        : [],
    ),
    started: calls.some((call) => call.actualDepartureTime !== null),
    cancelled: calls.length > 0 && calls.every((call) => call.cancellation === true),
  };
}

/**
 * What a vehicle's forecast is kept under: the journey id for a run of the
 * timetable's own date, and with the service date for one joined in from
 * another day, since the same journey runs every day.
 */
export const expectedKey = (journeyId: string, date: string | undefined, timetableDate: string): string =>
  date === undefined || date === timetableDate ? journeyId : `${journeyId}@${date}`;

/** Entur's forecast for each of the given vehicles on the date, by journey id. Asked for twenty at a time. */
export async function fetchExpected(
  journeyIds: string[],
  date: string,
  midnight: number,
  options: EnturQueryOptions = {},
): Promise<Map<string, Expected>> {
  const found = new Map<string, Expected>();
  const fields = 'estimatedCalls(date: $date) { quay { publicCode stopPlace { id } } aimedDepartureTime expectedDepartureTime actualDepartureTime cancellation destinationDisplay { frontText } }';
  for (let i = 0; i < journeyIds.length; i += 20) {
    const ids = journeyIds.slice(i, i + 20);
    const query = `query NetworkExpected($date: Date) { ${ids.map((id, k) => `j${k}: serviceJourney(id: ${JSON.stringify(id)}) { ${fields} }`).join(' ')} }`;
    const response = await enturQuery<Record<string, { estimatedCalls: CallResponse[] | null } | null>>('network_expected', query, { date }, options);
    ids.forEach((id, k) => {
      const calls = response[`j${k}`]?.estimatedCalls;
      if (calls) found.set(id, toExpected(calls, midnight));
    });
  }
  return found;
}

/**
 * Entur's forecast for vehicles of several service dates, kept as `withRealtime`
 * reads it. A forecast is asked for by service date, and its times counted from
 * the midnight the timetable counts from. One Entur has no forecast for is
 * given an empty one, so that it is not asked about again.
 */
export async function fetchExpectedOf(
  vehicles: { journeyId: string; date: string }[],
  timetableDate: string,
  options: EnturQueryOptions = {},
): Promise<Map<string, Expected>> {
  const midnight = osloMidnight(timetableDate);
  const found = new Map<string, Expected>();
  for (const date of new Set(vehicles.map((vehicle) => vehicle.date))) {
    const ids = vehicles.filter((vehicle) => vehicle.date === date).map((vehicle) => vehicle.journeyId);
    const answered = await fetchExpected(ids, date, midnight, options);
    for (const id of ids) found.set(expectedKey(id, date, timetableDate), answered.get(id) ?? { calls: [], started: false, cancelled: false });
  }
  return found;
}

/**
 * A run with Entur's forecast in place of the timetable. The calls are matched
 * to the run's stops in order; a stop the forecast does not have keeps the
 * delay of the stop before it. Null for a run that is cancelled.
 */
export function withExpected(trip: TimetableTrip, expected: Expected, stops: string[]): TimetableTrip | null {
  if (expected.cancelled) return null;
  const aimed = trip.aimed ?? trip.times;
  const times: number[] = [];
  const platforms: (string | null)[] = [];
  const signs: (string | null)[] = [];
  let sign: string | null = null;
  let next = 0;
  let delay = 0;
  for (let i = 0; i < trip.stops.length; i++) {
    const id = stops[trip.stops[i]];
    let platform: string | null = null;
    for (let k = next; k < expected.calls.length; k++) {
      if (expected.calls[k].stop === id) {
        delay = expected.calls[k].expected - expected.calls[k].aimed;
        platform = expected.calls[k].platform;
        // The sign can change on the way. A stop the forecast does not have keeps that of the stop before it.
        sign = expected.calls[k].sign ?? sign;
        next = k + 1;
        break;
      }
    }
    platforms.push(platform);
    signs.push(sign);
    // Never before the stop it has just left: a forecast can have a vehicle catch up, not overtake itself.
    times.push(Math.max(aimed[i] + delay, times[i - 1] ?? -Infinity));
  }
  return { ...trip, times, aimed, platforms, signs, started: expected.started };
}

/** The timetable with Entur's forecast for the vehicles looked up, and without those that are cancelled. */
export function withRealtime(timetable: Timetable, expected: Map<string, Expected>): Timetable {
  return {
    ...timetable,
    trips: timetable.trips.flatMap((trip) => {
      const known = expected.get(expectedKey(trip.journeyId, trip.date, timetable.date));
      return known ? (withExpected(trip, known, timetable.stops) ?? []) : [trip];
    }),
  };
}

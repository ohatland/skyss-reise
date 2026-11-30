import { BOARDING_AHEAD_SECONDS, type BoardingChoice, type BoardingStop } from '@/core/boarding';
import type { EnturQueryOptions } from '@/entur/client';
import { timetableFor } from '@/network/plan';
import { fetchExpectedOf, withRealtime, type Expected } from '@/network/realtime';
import { headingOf, indexTimetable, momentAt, secondsInto, type SearchIndex } from '@/network/search';
import { oneOfEachRun, runKey, type Timetable, type TimetableTrip } from '@/network/timetable';
import type { Network } from '@/network/types';

/** How long ago a vehicle may have left the stop and still be listed, as one the traveller may be on. */
export const PASSED_SECONDS = 2 * 60;

/** A vehicle that left this long ago by the timetable may be late and still to come: its forecast is asked for. */
const LATE_SECONDS = 15 * 60;

/** A vehicle to pick: one run, boarded at a position of it. */
export function choiceAt(index: Pick<SearchIndex, 'timetable' | 'stops'>, trip: TimetableTrip, position: number, nowSeconds: number): BoardingChoice {
  const { date } = index.timetable;
  const at = index.stops[trip.stops[position]];
  const leaves = trip.times[position];
  return {
    serviceJourneyId: trip.journeyId,
    date: trip.date ?? date,
    line: trip.line,
    destination: headingOf(index, trip, position),
    stop: { id: at.id, name: at.name },
    platform: trip.platforms?.[position] ?? null,
    aimed: momentAt(date, (trip.aimed ?? trip.times)[position]),
    expected: momentAt(date, leaves),
    passed: leaves < nowSeconds,
  };
}

/** The vehicles of one stop in the order they leave. */
export const inOrder = (choices: BoardingChoice[]): BoardingChoice[] =>
  [...choices].sort((a, b) => new Date(a.expected).getTime() - new Date(b.expected).getTime() || a.line.localeCompare(b.line));

/**
 * Entur's forecast for the vehicles listed. Of a departure Entur lists twice,
 * either journey may be the one that reports: both are asked about.
 */
export async function forecastOf(base: Timetable, listed: BoardingChoice[], entur: EnturQueryOptions): Promise<Map<string, Expected>> {
  const keyOf = (journeyId: string, date: string) => `${journeyId}@${date}`;
  const wanted = new Set(listed.map((choice) => keyOf(choice.serviceJourneyId, choice.date)));
  const runs = new Set(base.trips.filter((trip) => wanted.has(keyOf(trip.journeyId, trip.date ?? base.date))).map(runKey));
  const asked = new Map(
    base.trips
      .filter((trip) => runs.has(runKey(trip)))
      .map((trip) => [keyOf(trip.journeyId, trip.date ?? base.date), { journeyId: trip.journeyId, date: trip.date ?? base.date }]),
  );
  return fetchExpectedOf([...asked.values()], base.date, entur);
}

/**
 * The vehicles a traveller who waits at a stop may board: every run in the
 * network that leaves the stop, or one within a walk of it, from
 * `passedSeconds` back to BOARDING_AHEAD_SECONDS ahead. One list per stop by
 * name, the stop waited at first, and each vehicle once per stop.
 */
export function boardingInNetwork(index: SearchIndex, stopId: string, now: Date, passedSeconds = PASSED_SECONDS): BoardingStop[] {
  const { date, stops, trips } = index.timetable;
  const waiting = stops.indexOf(stopId);
  if (waiting < 0) return [];
  const nowSeconds = secondsInto(date, now);
  const near = new Set([waiting, ...index.walks[waiting].map((walk) => walk.to)]);

  // By name: a terminal is several stop places with one name, and to the traveller it is one stop.
  const byName = new Map<string, BoardingStop>();
  const listed = new Set<string>();
  for (const stop of [waiting, ...near]) {
    const { name } = index.stops[stop];
    if (!byName.has(name)) byName.set(name, { stop: { id: index.stops[stop].id, name }, choices: [] });
  }
  // The same departure listed twice by Entur is one vehicle, and one row.
  const standsFor = oneOfEachRun(trips);
  for (const [t, trip] of trips.entries()) {
    if (standsFor[t] !== t) continue;
    for (let position = 0; position < trip.stops.length - 1; position++) {
      if (!near.has(trip.stops[position])) continue;
      const leaves = trip.times[position];
      if (leaves < nowSeconds - passedSeconds || leaves > nowSeconds + BOARDING_AHEAD_SECONDS) continue;
      const at = index.stops[trip.stops[position]];
      const key = `${trip.journeyId}|${at.name}`;
      if (listed.has(key)) continue;
      listed.add(key);
      byName.get(at.name)!.choices.push(choiceAt(index, trip, position, nowSeconds));
    }
  }
  return [...byName.values()]
    .map((one) => ({ ...one, choices: inOrder(one.choices) }))
    .filter((one) => one.choices.length > 0);
}

/**
 * The same against Entur: the day's timetable for the network, with the
 * forecast for the vehicles that leave the stops in the time listed, and for
 * those that by the timetable left up to a quarter of an hour ago and may be
 * late. Lines that are not in the network are not listed. Throws when Entur
 * cannot be reached.
 */
export async function fetchBoardingInNetwork(
  network: Network,
  stopId: string,
  date: string,
  now: Date = new Date(),
  entur: EnturQueryOptions = {},
): Promise<BoardingStop[]> {
  const base = await timetableFor(network, date, entur);
  const scheduled = boardingInNetwork(indexTimetable(base, network.stops, network.limits.transferWalkMetres), stopId, now, LATE_SECONDS);
  const expected = await forecastOf(base, scheduled.flatMap((stop) => stop.choices), entur);
  return boardingInNetwork(indexTimetable(withRealtime(base, expected), network.stops, network.limits.transferWalkMetres), stopId, now);
}

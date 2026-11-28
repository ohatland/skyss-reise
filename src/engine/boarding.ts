import type { TripPath } from '@/engine/paths';
import type { Ride } from '@/engine/rides';
import type { StopRef, TransitLeg } from '@/model/types';

/** How far ahead the vehicles to board are listed. */
export const BOARDING_AHEAD_SECONDS = 30 * 60;

/** One vehicle the traveller can say they are on: where and when it is boarded. */
export interface BoardingChoice {
  serviceJourneyId: string;
  /** Service date of the journey. With the journey id it identifies the vehicle. */
  date: string;
  line: string;
  destination: string;
  stop: StopRef;
  /** Platform letter where the stop has one, otherwise null. */
  platform: string | null;
  /** Timetable, ISO 8601 with offset. */
  aimed: string;
  /** Entur's forecast, equal to the timetable when it has nothing better. */
  expected: string;
  /** The vehicle has passed the stop: its departure is behind the moment asked about. */
  passed: boolean;
}

/** The vehicles to board at one stop, in the order they leave. */
export interface BoardingStop {
  stop: StopRef;
  choices: BoardingChoice[];
}

/**
 * The vehicles the traveller may be on or about to board: every departure
 * from a stop where one of the paths starts riding, on the lines saved for
 * that stretch, from `passedSeconds` back to BOARDING_AHEAD_SECONDS ahead.
 * One list per stop by name, the stops in the order the paths have them, and each
 * vehicle once per stop however many paths ride it.
 *
 * With `everyStop`, the stops where the paths change vehicle are listed too,
 * for a traveller who waits at one of them.
 */
export function boardingChoices(
  paths: TripPath[],
  ridesFor: (leg: TransitLeg) => Ride[],
  now: Date,
  passedSeconds: number,
  everyStop = false,
): BoardingStop[] {
  const from = now.getTime() - passedSeconds * 1000;
  const to = now.getTime() + BOARDING_AHEAD_SECONDS * 1000;
  const stops = new Map<string, { stop: StopRef; byVehicle: Map<string, BoardingChoice> }>();

  const legs = paths.flatMap((path) => {
    const transit = path.legs.filter((leg): leg is TransitLeg => leg.kind === 'transit');
    return everyStop ? transit : transit.slice(0, 1);
  });
  for (const first of legs) {
    // By name: a terminal is several stop places with one name, and to the traveller it is one stop.
    let at = stops.get(first.from.name);
    if (!at) {
      at = { stop: first.from, byVehicle: new Map() };
      stops.set(first.from.name, at);
    }
    for (const ride of ridesFor(first)) {
      const leaves = new Date(ride.boarding.expected).getTime();
      if (leaves < from || leaves > to) continue;
      const key = `${ride.serviceJourneyId}@${ride.date}`;
      if (at.byVehicle.has(key)) continue;
      at.byVehicle.set(key, {
        serviceJourneyId: ride.serviceJourneyId,
        date: ride.date,
        line: ride.line,
        destination: ride.destination,
        stop: ride.boarding.stop,
        platform: ride.boarding.platform,
        aimed: ride.boarding.aimed,
        expected: ride.boarding.expected,
        passed: leaves < now.getTime(),
      });
    }
  }

  return [...stops.values()]
    .map(({ stop, byVehicle }) => ({
      stop,
      choices: [...byVehicle.values()].sort(
        (a, b) => new Date(a.expected).getTime() - new Date(b.expected).getTime() || a.line.localeCompare(b.line),
      ),
    }))
    .filter((one) => one.choices.length > 0);
}

/**
 * For each stop the traveller gets off at, by name, the names of the stops
 * they board at next: the stop itself, and the ones the paths walk to from it.
 * A change is often between two stop places with different names, such as
 * the two sides of a road, and a traveller who waits at the one may board at the other.
 */
export function stopsToBoardFrom(paths: TripPath[]): Record<string, string[]> {
  const next = new Map<string, Set<string>>();
  for (const path of paths) {
    let alighted: string | null = null;
    for (const leg of path.legs) {
      if (leg.kind !== 'transit') continue;
      if (alighted !== null) {
        const names = next.get(alighted) ?? new Set([alighted]);
        names.add(leg.from.name);
        next.set(alighted, names);
      }
      alighted = leg.to.name;
    }
  }
  return Object.fromEntries([...next].map(([name, names]) => [name, [...names]]));
}

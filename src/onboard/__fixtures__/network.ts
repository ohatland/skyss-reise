import { DAY } from '@/entur/__fixtures__/calls';
import type { StopCall } from '@/entur/calls';
import type { JourneyCall } from '@/entur/journey';
import { TRIP_TYPES } from '@/model/places';
import type { StopRef, TripTypeId } from '@/model/types';
import { planOnBoardInNetwork } from '@/network/onboard';
import { indexTimetable, secondsInto } from '@/network/search';
import type { TimetableTrip } from '@/network/timetable';
import type { Access, NetworkStop } from '@/network/types';
import type { OnBoardPlan, PlanMemory } from '@/onboard/follow';
import type { Following } from '@/onboard/vehicle';

/** How far two stops may be apart for a change between them on foot, as the app has it. */
export const TRANSFER_WALK_METRES = 300;

/**
 * The stops of a route network, about 1.1 km apart, so that none is within a
 * walk of another. One given as `[stop, beside]` lies about 110 m from that one.
 */
export function stopsApart(places: (StopRef | [StopRef, StopRef])[]): NetworkStop[] {
  const stops: NetworkStop[] = [];
  places.forEach((entry, step) => {
    const [place, beside] = Array.isArray(entry) ? entry : [entry, null];
    const by = beside ? stops.find((one) => one.id === beside.id)! : null;
    stops.push({ ...place, latitude: by ? by.latitude : 60 + step * 0.01, longitude: by ? by.longitude + 0.002 : 5 });
  });
  return stops;
}

/**
 * The runs of a timetable from the calls of their vehicles, as the search has
 * them once Entur's forecast is looked up: the forecast as the times, with the
 * timetable and the platforms beside it. A vehicle with a cancelled call is
 * left out, as a cancelled run is.
 */
export function runsOf(calls: StopCall[], stops: NetworkStop[], date = DAY): TimetableTrip[] {
  const byJourney = new Map<string, StopCall[]>();
  for (const call of calls) byJourney.set(call.serviceJourneyId, [...(byJourney.get(call.serviceJourneyId) ?? []), call]);
  const seconds = (time: string) => secondsInto(date, new Date(time));
  return [...byJourney.values()]
    .filter((run) => !run.some((call) => call.cancelled))
    .map((run) => {
      const ordered = [...run].sort((a, b) => a.position - b.position);
      return {
        line: ordered[0].line,
        mode: ordered[0].transportMode,
        journeyId: ordered[0].serviceJourneyId,
        stops: ordered.map((call) => stops.findIndex((one) => one.id === call.stopPlaceId)),
        times: ordered.map((call) => seconds(call.expectedDeparture)),
        aimed: ordered.map((call) => seconds(call.aimedDeparture)),
        platforms: ordered.map((call) => call.platform),
        started: ordered[0].started,
      };
    });
}

/** A route network to follow a vehicle in: its stops, and the stops where the trip ends with the walk from each. */
export interface World {
  tripType: TripTypeId;
  stops: NetworkStop[];
  target: Access;
}

export interface Look {
  /** Every call of the vehicle the traveller is on. */
  journey: JourneyCall[];
  /** The calls of the vehicles that leave the stops onward. */
  calls: StopCall[];
  following: Following;
  /** ISO 8601. */
  now: string;
  memory?: PlanMemory | null;
}

/** The plan on board at a moment, from the search in the route network. */
export const lookIn =
  (world: World) =>
  ({ journey, calls, following, now, memory = null }: Look): OnBoardPlan =>
    planOnBoardInNetwork({
      tripType: world.tripType,
      ends: TRIP_TYPES[world.tripType],
      index: indexTimetable({ date: DAY, stops: world.stops.map((one) => one.id), trips: runsOf(calls, world.stops) }, world.stops, TRANSFER_WALK_METRES),
      target: world.target,
      journey,
      following,
      now: new Date(now),
      memory,
    }).plan;

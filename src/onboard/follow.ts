import { PLAN_MIN_MARGIN_SECONDS } from '@/core/transfer';
import { cardsOf, keepsTimetable, type PlannedTrip, type TripCard } from '@/core/trips';
import { fetchStopCalls, lineIdsFor } from '@/entur/calls';
import type { EnturQueryOptions } from '@/entur/client';
import { fetchJourneyCalls, type JourneyCall } from '@/entur/journey';
import type { TripId } from '@/model/types';
import { vehicleKey, type TransferMemory } from '@/network/transfers';
import type { FollowedVehicle, Following, VehicleRef } from '@/onboard/vehicle';

const ms = (time: string) => new Date(time).getTime();

/** Cards that are there later than this after the active plan are kept for "show more". */
export const SHOW_WITHIN_SECONDS = 30 * 60;

/**
 * How well the active plan holds: every change has the margin asked for, or
 * every change is caught but one with less than that, or a change is forecast
 * as missed and its card still stands.
 */
export type PlanHolds = 'withMargin' | 'withoutMargin' | 'missed';

/**
 * Why the active plan is the one it is:
 * - `first`: there was no plan to hold on to.
 * - `held`: the plan from the last look still holds, and no other trip is there a whole minute sooner.
 * - `earlier`: another trip that holds as well is there sooner, counted in whole minutes as the time is shown.
 * - `failed`: the plan from the last look no longer holds as it must: a change of it has too little time, or is gone.
 */
export type PlanReason = 'first' | 'held' | 'earlier' | 'failed';

/**
 * What a trip on board remembers from one look to the next, so that the plan
 * is held on to and a card that was given up does not flicker back. Plain data,
 * kept with the rest of what is known about the trip.
 */
export interface PlanMemory extends TransferMemory {
  /** The active plan at the last look: its id, and its vehicles. Null when there was none. */
  held: { id: string; vehicles: VehicleRef[] } | null;
  /**
   * The trip each card showed at the last look, by the card's key. Kept by the
   * search in the route network, so that a card holds on to a way on whose
   * change further ahead is forecast as missed, as long as the rule lets it.
   */
  ways?: Record<string, string>;
}

/** The ways on from the vehicle the traveller is on, at one moment. */
export interface OnBoardPlan {
  tripType: TripId;
  /** The moment the plan is for, ISO 8601. */
  at: string;
  /**
   * What the app was told about where the traveller is. `followInNetwork` puts
   * the journey that reports here when it was asked for its silent twin.
   */
  following: Following;
  /** The vehicle followed. Null when Entur does not know the journey. */
  vehicle: FollowedVehicle | null;
  /**
   * The active plan: the trip that gets the traveller there first among those
   * where every change has at least a minute of transfer time. Where a way
   * onward has a first departure that is too tight, the plan may be a later
   * departure along it. Where no trip has the margin, the first without a
   * missed change, and failing that the first of all.
   *
   * With the memory of the last look, the plan is held on to while it holds
   * as well as the best trip does: it gives way only to a trip that is there a
   * whole minute sooner, or when it no longer holds. It is the first of
   * `trips`. Null when there is no trip on.
   */
  activePlan: TripCard | null;
  /** How well the active plan holds. Null when there is none. */
  planHolds: PlanHolds | null;
  /** Why the active plan is the one it is. Null when there is none. */
  planReason: PlanReason | null;
  /**
   * The cards to show: the active plan first, then the others by when the
   * traveller is there. The first row of each trip is the vehicle they are on,
   * to where they get off it. Trips that end on the same last vehicle before
   * the way to the address are one card, as before departure, with the others
   * behind it in `alternatives`. No card is left out because another is better.
   */
  trips: TripCard[];
  /** The cards that are there more than half an hour after the active plan, by when. For "show more". */
  hidden: TripCard[];
  /** What to remember for the next look. */
  memory: PlanMemory;
}

/**
 * The plan held at the last look as it reads from the vehicle the traveller is
 * on now. Once they have changed to the next vehicle of the plan, the plan is
 * what is left of it. Null when the vehicle is not one of the plan's.
 */
export function heldFrom(held: PlanMemory['held'], vehicle: VehicleRef): PlanMemory['held'] {
  if (!held) return null;
  const index = held.vehicles.findIndex((one) => vehicleKey(one) === vehicleKey(vehicle));
  if (index < 0) return null;
  return { id: held.id.split('|').slice(index).join('|'), vehicles: held.vehicles.slice(index) };
}

const transferMargins = (trip: PlannedTrip): number[] =>
  trip.rows.flatMap((row) => (row.kind === 'ride' && row.transfer ? [row.transfer.marginSeconds] : []));

/** How well a trip holds as a plan. A trip without a change holds with margin. */
export function planHolds(trip: PlannedTrip): PlanHolds {
  const tightest = Math.min(...transferMargins(trip));
  if (tightest >= PLAN_MIN_MARGIN_SECONDS) return 'withMargin';
  return tightest >= 0 ? 'withoutMargin' : 'missed';
}

/**
 * Lays out the cards around the active plan: the plan's card first, with the
 * plan as the trip it shows, then the other cards by arrival, and those more
 * than half an hour behind the plan apart. `ranked` are the trips by rank, the
 * plan among them.
 */
export function cardsAroundPlan(
  ranked: PlannedTrip[],
  best: PlannedTrip | undefined,
): Pick<OnBoardPlan, 'activePlan' | 'planHolds' | 'trips' | 'hidden'> {
  if (!best) return { activePlan: null, planHolds: null, trips: [], hidden: [] };

  // Put first, the plan becomes the trip its card shows, and that card the first one.
  const [activePlan, ...others] = cardsOf([best, ...ranked.filter((trip) => trip !== best)]);
  const latest = ms(activePlan.arrival) + SHOW_WITHIN_SECONDS * 1000;
  return {
    activePlan,
    planHolds: planHolds(activePlan),
    trips: [activePlan, ...others.filter((card) => ms(card.arrival) <= latest)],
    hidden: others.filter((card) => ms(card.arrival) > latest),
  };
}

/** How long after its timetabled start a vehicle that has reported nothing is taken to be silent. */
const SILENT_AFTER_SECONDS = 60;

/**
 * Entur at times lists one departure as two journeys with the same timetable,
 * and only one of them reports once the vehicle is under way. A card picked
 * before the vehicle started may hold the other, which then stays on the
 * timetable however late the vehicle is. For a journey that should have
 * started and has no departure measured, this looks at its last stop for a journey
 * of the same line, platform and timetable that is under way, and gives its
 * calls. Null when there is none, and for light rail and boat, which never
 * report.
 */
export async function reportingTwin(
  journey: JourneyCall[],
  now: Date,
  entur: EnturQueryOptions | undefined,
): Promise<JourneyCall[] | null> {
  const first = journey[0];
  const last = journey[journey.length - 1];
  const silent =
    journey.length > 1 &&
    !keepsTimetable(first.transportMode) &&
    !journey.some((call) => call.actualDeparture) &&
    ms(first.aimedDeparture) + SILENT_AFTER_SECONDS * 1000 < now.getTime();
  if (!silent) return null;

  const ids = await lineIdsFor([first.line], entur ?? {});
  const atLastStop = await fetchStopCalls([last.stopPlaceId], ids, now, entur);
  const twin = atLastStop.find(
    (call) =>
      call.started &&
      !call.cancelled &&
      call.serviceJourneyId !== last.serviceJourneyId &&
      call.date === last.date &&
      call.line === last.line &&
      call.quayId === last.quayId &&
      ms(call.aimedArrival) === ms(last.aimedArrival),
  );
  if (!twin) return null;

  const calls = await fetchJourneyCalls(twin.serviceJourneyId, twin.date, entur);
  // The same timetable all the way, not only at the last stop.
  const same =
    calls.length === journey.length &&
    calls.every((call, index) => call.quayId === journey[index].quayId && ms(call.aimedDeparture) === ms(journey[index].aimedDeparture));
  return same ? calls : null;
}

import { osloIso } from '@/core/oslo-time';
import type { EnturQueryOptions } from '@/entur/client';
import { fetchJourneyCalls } from '@/entur/journey';
import { log } from '@/logging/logger';
import { isPrivate } from '@/model/places';
import type { TripId } from '@/model/types';
import { planOnBoardInNetwork, type NetworkOnBoard } from '@/network/onboard';
import { timetableFor } from '@/network/plan';
import { fetchExpected, withRealtime, type Expected } from '@/network/realtime';
import { indexTimetable } from '@/network/search';
import { accessFor, endsOf } from '@/network/trip';
import type { Network } from '@/network/types';
import { reportingTwin, type OnBoardPlan, type PlanMemory } from '@/onboard/follow';
import type { Following } from '@/onboard/vehicle';

/** How many times the forecasts of the vehicles in the cards are looked up and the search run again. */
const ROUNDS = 2;

/**
 * Follows the vehicle the traveller is on with the search in the route
 * network: Entur's forecast for that vehicle, and from it one card per
 * vehicle they can change to at a stop ahead. The search runs on the
 * timetable of the vehicle's service date first; the forecast is then looked
 * up for the vehicles of the cards shown, and for those that would be caught
 * if they are late, and the search run again. Throws when Entur cannot be reached.
 *
 * A vehicle in no shown card, and not among the late ones asked about, stays
 * on its timetable.
 */
export async function followInNetwork(
  network: Network,
  tripType: TripId,
  following: Following,
  now: Date = new Date(),
  deps: { entur?: EnturQueryOptions; memory?: PlanMemory | null } = {},
): Promise<OnBoardPlan> {
  const started = Date.now();
  const entur = deps.entur ?? {};
  const { date } = following;
  const base = await timetableFor(network, date, entur);
  const timetableMs = Date.now() - started;

  const fetching = Date.now();
  let journey = await fetchJourneyCalls(following.serviceJourneyId, date, entur);
  const twin = await reportingTwin(journey, now, entur);
  if (twin) {
    journey = twin;
    following = { ...following, serviceJourneyId: twin[0].serviceJourneyId, date: twin[0].date };
  }
  let forecastMs = Date.now() - fetching;

  const { target } = accessFor(network, tripType);
  const midnight = new Date(osloIso(date, '00:00')).getTime();
  const expected = new Map<string, Expected>();
  let searchMs = 0;
  let found: NetworkOnBoard | null = null;
  for (let round = 0; round <= ROUNDS; round++) {
    const searching = Date.now();
    const index = indexTimetable(expected.size ? withRealtime(base, expected) : base, network.stops, network.limits.transferWalkMetres);
    found = planOnBoardInNetwork({ tripType, ends: endsOf(network, tripType), index, target, journey, following, now, memory: deps.memory ?? null });
    searchMs += Date.now() - searching;
    if (round === ROUNDS) break;

    const unknown = found.lookUp.filter((id) => !expected.has(id));
    if (unknown.length === 0) break;
    const asking = Date.now();
    for (const [id, one] of await fetchExpected(unknown, date, midnight, entur)) expected.set(id, one);
    // One Entur has no forecast for is not asked about again.
    for (const id of unknown) if (!expected.has(id)) expected.set(id, { calls: [], started: false, cancelled: false });
    forecastMs += Date.now() - asking;
  }

  const plan = found!.plan;
  log.event('vehicle_followed', {
    engine: 'network',
    tripType,
    // Where a trip between the traveller's own places goes is not logged, and the line would tell.
    line: isPrivate(tripType) ? undefined : plan.vehicle?.line,
    found: plan.vehicle !== null,
    twin: twin !== null,
    live: plan.vehicle?.live,
    gotOff: Boolean(following.gotOffAt),
    stopsAhead: plan.vehicle?.stops.length,
    cards: plan.trips.length,
    hidden: plan.hidden.length,
    planHolds: plan.planHolds,
    planReason: plan.planReason,
    givenUp: plan.memory.removed.length,
    vehiclesLookedUp: expected.size,
    timetableMs,
    forecastMs,
    searchMs,
    ms: Date.now() - started,
  });
  return plan;
}

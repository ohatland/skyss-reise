import { osloDate, osloIso } from '@/core/oslo-time';
import type { EnturQueryOptions } from '@/entur/client';
import type { TripCard } from '@/engine/trips';
import { log } from '@/logging/logger';
import type { TripTypeId } from '@/model/types';
import { toTripCard } from '@/network/cards';
import { accessFor, CARDS_AHEAD_SECONDS } from '@/network/compare';
import { fetchExpected, withRealtime, type Expected } from '@/network/realtime';
import { indexTimetable, nextBusCards, secondsInto, worthShowing, type NextBusCard } from '@/network/search';
import { fetchTimetable, type Timetable } from '@/network/timetable';
import type { Network } from '@/network/types';

/** How many times the forecasts of the vehicles in the cards are looked up and the search run again. */
const ROUNDS = 2;

export interface NetworkPlan {
  tripType: TripTypeId;
  at: string;
  /** One card per bus to board next, the one that is there first on top. */
  trips: TripCard[];
  /** The cards another card beats. */
  hidden: TripCard[];
  /** How the time went, in milliseconds: fetching the timetable (0 when it was at hand), fetching forecasts, and searching. */
  timing: { timetableMs: number; forecastMs: number; searchMs: number; vehiclesLookedUp: number; trips: number };
}

const timetables = new Map<string, Promise<Timetable>>();

/** The day's timetable for the network, fetched once per date and network and kept while the app is open. */
export function timetableFor(network: Network, date: string, options: EnturQueryOptions = {}): Promise<Timetable> {
  const key = `${date}|${network.builtAt}`;
  let found = timetables.get(key);
  if (!found) {
    found = fetchTimetable(network, date, options);
    timetables.set(key, found);
    // A failed fetch is not kept, so that the next look tries again.
    found.catch(() => timetables.delete(key));
  }
  return found;
}

/**
 * The cards from the search in the route network at this moment. The search
 * runs on the timetable first; Entur's forecast is then looked up for the
 * vehicles of the cards that are shown, and the search run again with it, so
 * that a delay moves the cards. A vehicle that is in no shown card keeps its
 * timetable. Throws when Entur cannot be reached.
 */
export async function planInNetwork(network: Network, tripType: TripTypeId, now: Date = new Date(), entur: EnturQueryOptions = {}): Promise<NetworkPlan> {
  const date = osloDate(now);
  const started = Date.now();
  const base = await timetableFor(network, date, entur);
  const timetableMs = Date.now() - started;

  const { origin, target } = accessFor(network, tripType);
  const midnight = new Date(osloIso(date, '00:00')).getTime();
  const nowSeconds = secondsInto(date, now);
  const search = (timetable: Timetable) =>
    worthShowing(
      nextBusCards(indexTimetable(timetable, network.stops, network.limits.transferWalkMetres), origin, target, nowSeconds, {
        aheadSeconds: CARDS_AHEAD_SECONDS,
        transferSeconds: network.limits.transferSeconds,
      }),
    );

  let searchMs = 0;
  let forecastMs = 0;
  const expected = new Map<string, Expected>();
  let found: { shown: NextBusCard[]; hidden: NextBusCard[] } = { shown: [], hidden: [] };
  for (let round = 0; round <= ROUNDS; round++) {
    const searching = Date.now();
    found = search(expected.size ? withRealtime(base, expected) : base);
    searchMs += Date.now() - searching;
    if (round === ROUNDS) break;

    const unknown = [...new Set(found.shown.flatMap((card) => card.rides.map((ride) => ride.journeyId)))].filter((id) => !expected.has(id));
    if (unknown.length === 0) break;
    const fetching = Date.now();
    for (const [id, one] of await fetchExpected(unknown, date, midnight, entur)) expected.set(id, one);
    // One Entur has no forecast for is not asked about again.
    for (const id of unknown) if (!expected.has(id)) expected.set(id, { calls: [], started: false, cancelled: false });
    forecastMs += Date.now() - fetching;
  }

  const timing = { timetableMs, forecastMs, searchMs, vehiclesLookedUp: expected.size, trips: base.trips.length };
  log.event('network_planned', { tripType, cards: found.shown.length, hidden: found.hidden.length, ...timing });
  return {
    tripType,
    at: now.toISOString(),
    trips: found.shown.map((card) => toTripCard(card, tripType, date, nowSeconds)),
    hidden: found.hidden.map((card) => toTripCard(card, tripType, date, nowSeconds)),
    timing,
  };
}

import { osloIso } from '@/core/oslo-time';
import { formatClock } from '@/core/time';
import { formatMargin } from '@/core/transfer';
import { planTrips, type PlanDeps } from '@/engine/plan';
import { holdsWithMargin } from '@/engine/trips';
import { HOME, WORK } from '@/model/places';
import type { TripTypeId } from '@/model/types';
import { accessOf } from '@/network/build';
import { momentAt, nextBusCards, secondsInto, worthShowing, type SearchIndex } from '@/network/search';
import type { Access, Network } from '@/network/types';

/** How far ahead the new engine looks for a vehicle to board, as the picker does. */
export const CARDS_AHEAD_SECONDS = 60 * 60;

/** The stops a trip of the type starts and ends at in the network, with the walks. */
export function accessFor(network: Network, tripType: TripTypeId): { origin: Access; target: Access } {
  const atHome = accessOf(HOME, network.stops, network.limits.addressWalkMetres);
  const atWork = accessOf(WORK, network.stops, network.limits.addressWalkMetres);
  return tripType === 'toWork' ? { origin: atHome, target: atWork } : { origin: atWork, target: atHome };
}

/** What one engine offers at one moment: how many cards, and the one that is there first. */
export interface Offer {
  cards: number;
  hidden: number;
  /** When the traveller is there by the card that is there first, ISO 8601, and the lines it rides. */
  arrival: string;
  lines: string[];
  /** The same card ride by ride, for telling why the two engines differ: line, stops, times and transfer time. */
  detail: string[];
}

export interface Comparison {
  tripType: TripTypeId;
  /** The moment compared, ISO 8601. */
  at: string;
  /** Today's engine, on the saved alternatives. Null when it has no card. */
  saved: Offer | null;
  /** The search in the network. Null when it finds no way through. */
  network: Offer | null;
  /** How many seconds sooner the network is there. Negative when today's engine is there first. Null when one has nothing. */
  soonerSeconds: number | null;
}

/** What the search in the network offers at a moment. Timetable only. */
export function networkOffer(index: SearchIndex, network: Network, tripType: TripTypeId, now: Date): Offer | null {
  const { origin, target } = accessFor(network, tripType);
  const { shown, hidden } = worthShowing(
    nextBusCards(index, origin, target, secondsInto(index.timetable.date, now), {
      aheadSeconds: CARDS_AHEAD_SECONDS,
      transferSeconds: network.limits.transferSeconds,
    }),
  );
  const [first] = shown;
  if (!first) return null;
  const clock = (seconds: number) => formatClock(momentAt(index.timetable.date, seconds));
  return {
    cards: shown.length,
    hidden: hidden.length,
    arrival: momentAt(index.timetable.date, first.arrival),
    lines: first.rides.map((ride) => ride.line),
    detail: [
      `gå ${Math.round(first.walkSecondsBefore / 60)} min`,
      ...first.rides.map(
        (ride) =>
          `${ride.line} ${ride.from.name} ${clock(ride.departs)} – ${ride.to.name} ${clock(ride.arrives)}` +
          (ride.marginSeconds === null ? '' : ` (${formatMargin(ride.marginSeconds)}, gå ${Math.round(ride.walkSecondsBefore)} s)`),
      ),
      `gå ${Math.round(first.walkSecondsAfter / 60)} min`,
    ],
  };
}

/** What today's engine offers at a moment, from the saved alternatives and Entur's calls. */
export async function savedOffer(tripType: TripTypeId, now: Date, deps: PlanDeps = {}): Promise<Offer | null> {
  const plan = await planTrips(tripType, now, deps);
  // Only cards that hold: one with a transfer under a minute is no fair match for a search that takes none.
  const cards = [...plan.trips, ...plan.hidden].filter(holdsWithMargin).sort((a, b) => new Date(a.arrival).getTime() - new Date(b.arrival).getTime());
  const [first] = cards;
  if (!first) return null;
  return {
    cards: plan.trips.length,
    hidden: plan.hidden.length,
    arrival: first.arrival,
    lines: first.rows.flatMap((row) => (row.kind === 'ride' ? [row.line] : [])),
    detail: first.rows.map((row) =>
      row.kind === 'walk'
        ? `gå ${Math.round(row.seconds / 60)} min ${row.from.name} – ${row.to.name}`
        : `${row.line} ${row.from.name} ${formatClock(row.departure.expected)} – ${row.to.name} ${formatClock(row.arrival.expected)}` +
          (row.transfer ? ` (${formatMargin(row.transfer.marginSeconds)}, gå ${Math.round(row.transfer.walkSeconds)} s)` : ''),
    ),
  };
}

/** The moments to compare at for a trip type on the timetable's date: every half hour through the commute. */
export function momentsFor(tripType: TripTypeId, date: string): Date[] {
  const clocks =
    tripType === 'toWork'
      ? ['06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00']
      : ['14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30'];
  return clocks.map((clock) => new Date(osloIso(date, clock)));
}

/**
 * Runs both engines at the same moments. Both then count on the timetable,
 * since the moments are ahead in time and no vehicle is under way.
 */
export async function compareEngines(index: SearchIndex, network: Network, tripType: TripTypeId, deps: PlanDeps = {}): Promise<Comparison[]> {
  const results: Comparison[] = [];
  for (const at of momentsFor(tripType, index.timetable.date)) {
    const saved = await savedOffer(tripType, at, deps);
    const found = networkOffer(index, network, tripType, at);
    results.push({
      tripType,
      at: at.toISOString(),
      saved,
      network: found,
      soonerSeconds: saved && found ? (new Date(saved.arrival).getTime() - new Date(found.arrival).getTime()) / 1000 : null,
    });
  }
  return results;
}

import { HERE } from '@/model/places';
import type { Place, TripEnds } from '@/model/types';
import { metresBetween } from '@/network/geometry';
import type { Network } from '@/network/types';

/** How far the traveller may have moved for a network built from where they were to still be the one for the trip. */
export const MOVED_METRES = 500;

/** A network older than this is built again when its trip is searched for, since the lines may have changed. */
export const NETWORK_MAX_AGE_MS = 7 * 24 * 60 * 60_000;

/** How many places are remembered as used last. */
export const RECENT_PLACES = 5;

export const isHere = (place: Place): boolean => place.id === HERE.id;

/** Whether two places are one. The traveller's position is while they have not moved far. */
export function samePlace(a: Place, b: Place): boolean {
  if (a.id !== b.id) return false;
  if (!isHere(a)) return true;
  return Boolean(a.coordinates && b.coordinates && metresBetween(a.coordinates, b.coordinates) <= MOVED_METRES);
}

/** The place to count from: the position as it is now, and otherwise the place as the network has it, with its stops found. */
const kept = (known: Place, asked: Place): Place => (isHere(asked) ? asked : known);

/**
 * The network at hand for a trip, when it is one for that trip: between the
 * same two places, either way, and not too old. The lines of a network are
 * those of both ways, so a trip turned round needs no new one. Null when a
 * network must be built.
 */
export function adoptNetwork(network: Network | null, asked: TripEnds, now: Date): Network | null {
  if (!network?.ends || now.getTime() - new Date(network.builtAt).getTime() > NETWORK_MAX_AGE_MS) return null;
  const { from, to } = network.ends;
  if (samePlace(from, asked.from) && samePlace(to, asked.to)) {
    return { ...network, ends: { from: kept(from, asked.from), to: kept(to, asked.to) } };
  }
  if (samePlace(from, asked.to) && samePlace(to, asked.from)) {
    const { toWork, fromWork } = network.fastestSeconds;
    return { ...network, ends: { from: kept(to, asked.from), to: kept(from, asked.to) }, fastestSeconds: { toWork: fromWork, fromWork: toWork } };
  }
  return null;
}

/** Whether the lines lead from the one place to the other at all. */
export function leadsThrough(network: Network): boolean {
  return network.fastestSeconds.toWork !== null;
}

/** The places used last with those of a new trip in front, each place once. The traveller's position is not one of them. */
export function withRecent(recent: Place[], ends: TripEnds): Place[] {
  const used = [ends.to, ends.from].filter((place) => !isHere(place));
  return [...used, ...recent.filter((place) => !used.some((one) => one.id === place.id))].slice(0, RECENT_PLACES);
}

/** "Min posisjon → Åsane terminal". */
export function tripLine(ends: TripEnds): string {
  return `${ends.from.name} → ${ends.to.name}`;
}

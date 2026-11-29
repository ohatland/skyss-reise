import { HERE, TRIP_TYPES } from '@/model/places';
import type { TripEnds, TripId } from '@/model/types';
import { accessOf } from '@/network/build';
import { metresBetween, walkSeconds, type Point } from '@/network/geometry';
import type { Access, Network } from '@/network/types';

/** Where a trip in the network starts and ends. Throws for a one-off trip in a network that was built for none. */
export function endsOf(network: Pick<Network, 'ends'>, trip: TripId): TripEnds {
  if (trip !== 'oneOff') return TRIP_TYPES[trip];
  if (!network.ends) throw new Error('The network has no one-off trip');
  return network.ends;
}

/** The stops a trip starts and ends at in the network, with the walks. */
export function accessFor(network: Pick<Network, 'ends' | 'stops' | 'limits'>, trip: TripId): { origin: Access; target: Access } {
  const { from, to } = endsOf(network, trip);
  const reach = network.limits.addressWalkMetres;
  return { origin: accessOf(from, network.stops, reach), target: accessOf(to, network.stops, reach) };
}

/** A walk shorter than this is none: the traveller is at the stop, as near as the phone can tell. */
export const AT_STOP_SECONDS = 60;

/** Where a search starts and ends, and the places its cards name. */
export interface TripStart {
  origin: Access;
  target: Access;
  ends: TripEnds;
  /** True when the walks of `origin` are from where the phone is, and not from the address. */
  fromPosition: boolean;
}

/**
 * Where a trip in the network starts and ends, with the walk to each stop it
 * can start at counted from where the phone is, when that is known and the
 * traveller is where the trip starts: within the reach of an address from the
 * address, or from one of the stops when the trip starts at a stop. The stops
 * are those of the address all the same. The cards then start at "Min
 * posisjon". Anywhere else, and with no position, the walks are those from
 * the address.
 *
 * The position is used for this and nothing else: it is not kept, logged or sent.
 */
export function startOf(network: Pick<Network, 'ends' | 'stops' | 'limits'>, trip: TripId, position: Point | null = null): TripStart {
  const ends = endsOf(network, trip);
  const { origin, target } = accessFor(network, trip);
  const fixed: TripStart = { origin, target, ends, fromPosition: false };
  if (!position) return fixed;

  const stops = network.stops.filter((stop) => origin[stop.id] !== undefined);
  const { from } = ends;
  const atStop = Boolean(from.stopPlaceIds?.length || from.stopPlaceId);
  const anchors: Point[] = atStop ? stops : from.coordinates ? [from.coordinates] : [];
  if (!anchors.some((anchor) => metresBetween(position, anchor) <= network.limits.addressWalkMetres)) return fixed;

  const walks: Access = {};
  for (const stop of stops) {
    const walk = walkSeconds(metresBetween(position, stop));
    walks[stop.id] = walk < AT_STOP_SECONDS ? 0 : walk;
  }
  return { origin: walks, target, ends: { from: HERE, to: ends.to }, fromPosition: true };
}

/** Tells one trip from another: two one-off trips are not the same trip, and nothing is carried over between them. */
export function tripKey(trip: TripId, network: Pick<Network, 'ends' | 'builtAt'> | null): string {
  return trip === 'oneOff' && network?.ends ? `${trip}|${network.ends.from.id}|${network.ends.to.id}|${network.builtAt}` : trip;
}

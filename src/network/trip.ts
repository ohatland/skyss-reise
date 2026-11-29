import { TRIP_TYPES } from '@/model/places';
import type { TripEnds, TripId } from '@/model/types';
import { accessOf } from '@/network/build';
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

/** Tells one trip from another: two one-off trips are not the same trip, and nothing is carried over between them. */
export function tripKey(trip: TripId, network: Pick<Network, 'ends' | 'builtAt'> | null): string {
  return trip === 'oneOff' && network?.ends ? `${trip}|${network.ends.from.id}|${network.ends.to.id}|${network.builtAt}` : trip;
}

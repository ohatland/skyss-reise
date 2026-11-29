import { useEffect, useState } from 'react';

import { useActive } from '@/hooks/use-active';
import type { SavedTrip, TripId } from '@/model/types';
import type { Network } from '@/network/types';
import { loadNetworkFor } from '@/storage/one-off';
import { loadLastTrip, loadTrips } from '@/storage/trips';

export interface Trips {
  /** The saved trips, in the traveller's order. Null until they have been read from the phone. */
  trips: SavedTrip[] | null;
  /** The saved trip the front page showed last, when the trips were first read. */
  last: string | null;
}

/**
 * The saved trips, read when the screen comes into view: the traveller may
 * have made, changed or deleted one on the screen they come back from.
 */
export function useTrips(): Trips {
  const active = useActive();
  const [state, setState] = useState<Trips>({ trips: null, last: null });

  useEffect(() => {
    if (!active) return;
    let current = true;
    Promise.all([loadTrips(), loadLastTrip()]).then(([trips, last]) => {
      // The trip shown last is asked for once: after that the screen knows which it shows.
      if (current) setState((before) => ({ trips, last: before.trips === null ? last : before.last }));
    });
    return () => {
      current = false;
    };
  }, [active]);

  return state;
}

export interface TripNetwork {
  /** The network of the trip. Null when none is built, and until it has been read. */
  network: Network | null;
  /** True once the phone has been read for this trip. */
  loaded: boolean;
}

const NOT_READ: TripNetwork & { key: string } = { network: null, loaded: false, key: '' };

/**
 * The route network of a trip, read when the screen comes into view: that of
 * the saved trip with the id given, or of the one-off trip. Without a trip
 * nothing is read.
 */
export function useTripNetwork(trip: TripId | null, saved: string | null): TripNetwork {
  const active = useActive();
  const key = trip ? `${trip === 'oneOff' ? trip : 'saved'}|${saved ?? ''}` : '';
  const [state, setState] = useState(NOT_READ);

  useEffect(() => {
    if (!active || !trip) return;
    let current = true;
    loadNetworkFor(trip, saved).then((network) => {
      if (current) setState({ network, loaded: true, key });
    });
    return () => {
      current = false;
    };
  }, [active, trip, saved, key]);

  return state.key === key && key ? { network: state.network, loaded: state.loaded } : { network: null, loaded: false };
}

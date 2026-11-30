import { useMemo } from 'react';

import type { BoardingPlace } from '@/core/boarding';
import { osloDate } from '@/core/oslo-time';
import { useLook, type Look } from '@/hooks/use-look';
import type { TripId } from '@/model/types';
import { fetchBoardingAlong, fetchBoardingFromVehicle } from '@/network/along';
import { changesComeTo } from '@/network/seen-changes';
import { tripKey } from '@/network/trip';
import type { Network } from '@/network/types';
import type { OnBoardSession } from '@/onboard/session';

/**
 * The vehicles of a later leg, per place the traveller may have changed at, the
 * last one first: those they may have changed to from the vehicle the session
 * has them on, or, without a session, at the changes in the cards the front
 * page has shown for the trip. The forecast is that of the place shown, which
 * is `picked` once the traveller has picked one. Nothing is fetched without a network.
 */
export function useBoardingAlong(tripType: TripId, network: Network | null, riding: OnBoardSession | null, picked: string | null): Look<BoardingPlace[]> {
  const fetch = useMemo(
    () =>
      network
        ? (now: Date, signal: AbortSignal) => {
            const options = { entur: { signal }, picked };
            return riding
              ? fetchBoardingFromVehicle(network, tripType, riding.following, riding.expected?.alightAt.id ?? null, now, options)
              : fetchBoardingAlong(network, tripType, changesComeTo(tripKey(tripType, network), now), osloDate(now), now, options);
          }
        : null,
    [tripType, network, riding, picked],
  );
  return useLook('fetchBoardingAlong', fetch);
}

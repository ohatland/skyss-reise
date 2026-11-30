import { useMemo } from 'react';

import type { BoardingStop } from '@/core/boarding';
import { useLook, type Look } from '@/hooks/use-look';
import { fetchBoardingInNetwork } from '@/network/boarding';
import type { Network } from '@/network/types';

/**
 * The vehicles a traveller who waits at a stop may board, by stop, from the
 * route network. Nothing is fetched without a stop.
 */
export function useNetworkBoarding(waiting: { stopId: string; date: string; network?: Network } | null): Look<BoardingStop[]> {
  const stopId = waiting?.stopId ?? null;
  const date = waiting?.date ?? null;
  // That of the trip under way.
  const network = waiting?.network ?? null;

  const fetch = useMemo(
    () =>
      stopId && date
        ? async (now: Date, signal: AbortSignal) => {
            if (!network) throw new Error('No route network is built');
            return fetchBoardingInNetwork(network, stopId, date, now, { signal });
          }
        : null,
    [stopId, date, network],
  );
  return useLook('fetchBoardingInNetwork', fetch);
}

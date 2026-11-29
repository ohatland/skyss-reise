import { useCallback, useEffect, useRef, useState } from 'react';

import { REFRESH_INTERVAL_MS } from '@/config';
import type { BoardingStop } from '@/core/boarding';
import { useActive } from '@/hooks/use-active';
import { isAborted } from '@/entur/client';
import { log } from '@/logging/logger';
import { fetchBoardingInNetwork } from '@/network/boarding';
import type { Network } from '@/network/types';
import { loadNetwork } from '@/storage/network';

export interface NetworkBoarding {
  /** The vehicles to board, by stop. Null until the first answer. */
  stops: BoardingStop[] | null;
  /** When the list was made, ISO 8601. */
  at: string | null;
  failed: boolean;
  refresh: () => void;
}

/**
 * The vehicles a traveller who waits at a stop may board, from the route
 * network: fetched when the screen comes into view and every
 * REFRESH_INTERVAL_MS while it stays there. Nothing is fetched without a stop.
 */
export function useNetworkBoarding(waiting: { stopId: string; date: string; network?: Network } | null): NetworkBoarding {
  const active = useActive();
  const [found, setFound] = useState<{ stops: BoardingStop[]; at: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const looking = useRef<AbortController | null>(null);
  const stopId = waiting?.stopId ?? null;
  const date = waiting?.date ?? null;
  // That of a one-off trip under way. Otherwise the saved one.
  const own = waiting?.network ?? null;

  const look = useCallback(() => {
    if (!stopId || !date) return;
    looking.current?.abort();
    const current = new AbortController();
    looking.current = current;
    (async () => {
      const network = own ?? (await loadNetwork());
      if (!network) throw new Error('No route network is built');
      const now = new Date();
      const stops = await fetchBoardingInNetwork(network, stopId, date, now, { signal: current.signal });
      if (current.signal.aborted) return;
      setFound({ stops, at: now.toISOString() });
      setFailed(false);
    })().catch((error: unknown) => {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where: 'fetchBoardingInNetwork' });
      setFailed(true);
    });
  }, [stopId, date, own]);

  useEffect(() => {
    if (!active) return;
    look();
    const timer = setInterval(look, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      looking.current?.abort();
    };
  }, [active, look]);

  return { stops: found?.stops ?? null, at: found?.at ?? null, failed, refresh: look };
}

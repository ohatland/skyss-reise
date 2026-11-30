import { useCallback, useEffect, useRef, useState } from 'react';

import { REFRESH_INTERVAL_MS } from '@/config';
import { isAborted } from '@/entur/client';
import { useActive } from '@/hooks/use-active';
import { log } from '@/logging/logger';

export interface Look<T> {
  /** What was found last, and when, ISO 8601. Kept while it is fetched anew, and when that fails. Null until the first answer. */
  found: { value: T; at: string } | null;
  /** Set when the latest fetch failed. */
  failed: boolean;
  refresh: () => void;
}

/**
 * Fetches when the screen comes into view, and every REFRESH_INTERVAL_MS while
 * it stays there. `fetch` is kept between renders by the caller; nothing is
 * fetched when it is null. `where` names it in the log.
 */
export function useLook<T>(where: string, fetch: ((now: Date, signal: AbortSignal) => Promise<T>) | null): Look<T> {
  const active = useActive();
  const [found, setFound] = useState<{ value: T; at: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const looking = useRef<AbortController | null>(null);

  const look = useCallback(() => {
    if (!fetch) return;
    looking.current?.abort();
    const current = new AbortController();
    looking.current = current;
    (async () => {
      const now = new Date();
      const value = await fetch(now, current.signal);
      if (current.signal.aborted) return;
      setFound({ value, at: now.toISOString() });
      setFailed(false);
    })().catch((error: unknown) => {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where });
      setFailed(true);
    });
  }, [where, fetch]);

  useEffect(() => {
    if (!active) return;
    look();
    const timer = setInterval(look, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      looking.current?.abort();
    };
  }, [active, look]);

  return { found, failed, refresh: look };
}

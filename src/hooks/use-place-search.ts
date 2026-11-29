import { useEffect, useState } from 'react';

import { searchPlaces } from '@/entur/stops';
import type { Place } from '@/model/types';

/** How long the traveller must have stopped typing before Entur is asked. */
const PAUSE_MS = 300;

export interface PlaceSearch {
  hits: Place[];
  failed: boolean;
  /** An answer for this text has come. */
  done: boolean;
}

const NOTHING: PlaceSearch = { hits: [], failed: false, done: false };

/** The stops and addresses that match what is typed, asked for as the traveller types. The last answer stays until the next. */
export function usePlaceSearch(text: string): PlaceSearch {
  const query = text.trim();
  const [found, setFound] = useState<PlaceSearch & { query: string }>({ ...NOTHING, query: '' });

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(query, { signal: controller.signal })
        .then((hits) => setFound({ hits, failed: false, done: true, query }))
        .catch(() => {
          if (!controller.signal.aborted) setFound({ hits: [], failed: true, done: true, query });
        });
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  if (query.length < 2) return NOTHING;
  return { hits: found.hits, failed: found.failed, done: found.done && found.query === query };
}

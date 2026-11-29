import { useCallback, useEffect, useRef, useState } from 'react';

import { REFRESH_INTERVAL_MS } from '@/config';
import { useActive } from '@/hooks/use-active';
import { log } from '@/logging/logger';
import type { TripTypeId } from '@/model/types';
import type { FrontMemory } from '@/network/front';
import { planInNetwork, type NetworkPlan } from '@/network/plan';
import { loadNetwork } from '@/storage/network';

/** What is known for one trip type. */
interface Known {
  /** The latest plan that arrived. Kept while a new one is fetched, and when fetching fails. */
  plan: NetworkPlan | null;
  /** True when no route network is built, so there is nothing to search in. */
  noNetwork: boolean;
  /** Set when the latest fetch failed. */
  failed: boolean;
}

const NOTHING: Known = { plan: null, noNetwork: false, failed: false };

export interface NetworkPlanState extends Known {
  /** True until the first answer, or failure, for this trip type has arrived. */
  loading: boolean;
  refresh: () => void;
}

const latest: Partial<Record<TripTypeId, NetworkPlan>> = {};

/** The plan a screen showed last for the trip type, for another screen that builds on its cards, such as the map. */
export function latestNetworkPlan(tripType: TripTypeId): NetworkPlan | null {
  return latest[tripType] ?? null;
}

/**
 * The front page from the search in the route network for a trip type,
 * fetched when the screen comes into view and every REFRESH_INTERVAL_MS while
 * it stays in view with the app in the foreground. The plan already shown
 * stays until a new one has arrived, so nothing blinks while fetching, and
 * stays with a failure flag when a fetch fails. What is known for the other
 * trip type is kept, so switching back shows it at once while it is refreshed.
 *
 * What each plan leaves to remember is passed on to the next plan of the same
 * trip type, so that a card whose change was given up does not come and go.
 *
 * With `boarding`, the forecast is looked up for every bus that can be
 * boarded, for the picker. With `enabled` false nothing is fetched.
 */
export function useNetworkPlan(tripType: TripTypeId, options: { boarding?: boolean; enabled?: boolean } = {}): NetworkPlanState {
  const active = useActive();
  const boarding = options.boarding === true;
  const enabled = options.enabled !== false;
  const [known, setKnown] = useState<Partial<Record<TripTypeId, Known>>>({});
  const [settled, setSettled] = useState<Partial<Record<TripTypeId, boolean>>>({});
  const controller = useRef<AbortController | null>(null);
  const memory = useRef<Partial<Record<TripTypeId, FrontMemory>>>({});

  const refresh = useCallback(() => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;

    const update = (next: Partial<Known>) => {
      if (current.signal.aborted) return;
      setKnown((all) => ({ ...all, [tripType]: { ...NOTHING, ...all[tripType], ...next } }));
      setSettled((all) => (all[tripType] ? all : { ...all, [tripType]: true }));
    };

    (async () => {
      const network = await loadNetwork();
      if (!network) {
        update({ plan: null, noNetwork: true, failed: false });
        return;
      }
      const plan = await planInNetwork(network, tripType, new Date(), { entur: { signal: current.signal }, memory: memory.current[tripType], boarding });
      if (current.signal.aborted) return;
      memory.current[tripType] = plan.memory;
      latest[tripType] = plan;
      update({ plan, noNetwork: false, failed: false });
    })().catch((error: unknown) => {
      if (current.signal.aborted) return;
      log.error(error, { where: 'useNetworkPlan', tripType });
      update({ failed: true });
    });
  }, [tripType, boarding]);

  useEffect(() => {
    if (!active || !enabled) return;
    refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      controller.current?.abort();
    };
  }, [active, enabled, refresh]);

  const current = known[tripType] ?? NOTHING;
  return { ...current, loading: !settled[tripType], refresh };
}

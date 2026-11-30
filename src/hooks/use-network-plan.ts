import { useCallback, useEffect, useRef, useState } from 'react';

import { REFRESH_INTERVAL_MS } from '@/config';
import { useActive } from '@/hooks/use-active';
import { isAborted } from '@/entur/client';
import { positionForWalk } from '@/location/position';
import { log } from '@/logging/logger';
import type { TripId } from '@/model/types';
import type { FrontMemory } from '@/network/front';
import { planInNetwork, type NetworkPlan } from '@/network/plan';
import { noteChanges } from '@/network/seen-changes';
import { tripKey } from '@/network/trip';
import type { Network } from '@/network/types';
import { loadNetworkFor } from '@/storage/one-off';

/** What is known for one trip. */
interface Known {
  /** The latest plan that arrived. Kept while a new one is fetched, and when fetching fails. */
  plan: NetworkPlan | null;
  /** The network the plan was found in. */
  network: Network | null;
  /** True when no route network is built, so there is nothing to search in. */
  noNetwork: boolean;
  /** Set when the latest fetch failed. */
  failed: boolean;
}

const NOTHING: Known = { plan: null, network: null, noNetwork: false, failed: false };

export interface NetworkPlanState extends Known {
  /** True until the first answer, or failure, for this trip has arrived. */
  loading: boolean;
  refresh: () => void;
}

const latest: Partial<Record<TripId, { key: string; plan: NetworkPlan }>> = {};

/** The plan a screen showed last for the trip in the network, for another screen that builds on its cards, such as the map. */
export function latestNetworkPlan(tripType: TripId, network: Network): NetworkPlan | null {
  const found = latest[tripType];
  return found?.key === tripKey(tripType, network) ? found.plan : null;
}

/**
 * The front page from the search in the route network for a trip,
 * fetched when the screen comes into view and every REFRESH_INTERVAL_MS while
 * it stays in view with the app in the foreground. The plan already shown
 * stays until a new one has arrived, so nothing blinks while fetching, and
 * stays with a failure flag when a fetch fails. What is known for the other
 * trip type is kept, so switching back shows it at once while it is refreshed.
 *
 * What each plan leaves to remember is passed on to the next plan of the same
 * trip type, so that a card whose change was given up does not come and go.
 *
 * Of the one-off trip, the network is the last one searched for. `network`
 * tells which that is, so that nothing is carried over when it changes.
 *
 * With `boarding`, the forecast is looked up for every bus that can be
 * boarded, for the picker. With `enabled` false nothing is fetched.
 */
export function useNetworkPlan(tripType: TripId, options: { boarding?: boolean; enabled?: boolean; network?: Network | null } = {}): NetworkPlanState {
  const active = useActive();
  const boarding = options.boarding === true;
  const enabled = options.enabled !== false;
  const given = options.network ?? null;
  const key = tripKey(tripType, given);
  const [known, setKnown] = useState<Partial<Record<string, Known>>>({});
  const [settled, setSettled] = useState<Partial<Record<string, boolean>>>({});
  const controller = useRef<AbortController | null>(null);
  const memory = useRef<Partial<Record<string, FrontMemory>>>({});

  const refresh = useCallback(() => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;

    const update = (next: Partial<Known>) => {
      if (current.signal.aborted) return;
      setKnown((all) => ({ ...all, [key]: { ...NOTHING, ...all[key], ...next } }));
      setSettled((all) => (all[key] ? all : { ...all, [key]: true }));
    };

    (async () => {
      // Read while the network is, so that the cards do not wait for it. Used for the walk to the first stop only.
      const locating = positionForWalk();
      const network = given ?? (await loadNetworkFor(tripType));
      if (!network) {
        update({ plan: null, network: null, noNetwork: true, failed: false });
        return;
      }
      const plan = await planInNetwork(network, tripType, new Date(), { entur: { signal: current.signal }, memory: memory.current[key], boarding, position: await locating });
      if (current.signal.aborted) return;
      memory.current[key] = plan.memory;
      latest[tripType] = { key: tripKey(tripType, network), plan };
      noteChanges(tripKey(tripType, network), [...plan.trips, ...plan.left]);
      update({ plan, network, noNetwork: false, failed: false });
    })().catch((error: unknown) => {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where: 'useNetworkPlan', tripType });
      update({ failed: true });
    });
  }, [tripType, key, given, boarding]);

  useEffect(() => {
    if (!active || !enabled) return;
    refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      controller.current?.abort();
    };
  }, [active, enabled, refresh]);

  const current = known[key] ?? NOTHING;
  return { ...current, loading: !settled[key], refresh };
}

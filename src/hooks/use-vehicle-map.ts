import { useCallback, useEffect, useRef, useState } from 'react';

import { MAP_REFRESH_INTERVAL_MS } from '@/config';
import { fetchVehiclePositions, type StopLocation, type VehiclePosition } from '@/entur/vehicles';
import { useActive } from '@/hooks/use-active';
import { latestNetworkPlan } from '@/hooks/use-network-plan';
import { isAborted } from '@/entur/client';
import { log } from '@/logging/logger';
import type { TripId } from '@/model/types';
import { linesAndStopsOf } from '@/network/cards';
import { planInNetwork } from '@/network/plan';
import { loadNetworkFor } from '@/storage/one-off';

/** The cards of the front page are searched for anew when those at hand are older than this. */
export const MAP_PLAN_MAX_AGE_MS = 2 * 60_000;

export interface VehicleMapState {
  /** The vehicles on the lines of the cards that say where they are. Null before the first answer. */
  vehicles: VehiclePosition[] | null;
  /** The stops where the cards board and leave their vehicles. */
  stops: StopLocation[];
  /** True when no route network is built, so there are no cards to take the lines from. */
  noNetwork: boolean;
  /** True when the front page has no cards now, so there are no lines to show. */
  noLines: boolean;
  /** Set when the latest look at Entur failed. The vehicles shown are then from the look before. */
  failed: boolean;
  /** When the vehicles shown were fetched, ISO 8601. */
  at: string | null;
  refresh: () => void;
}

/**
 * The lines and stops of the cards on the front page for the trip, a saved
 * one by its id or the one-off trip: those
 * shown, those behind "show more", and those of vehicles that have just left.
 * The cards the front page showed last are used while they are fresh;
 * otherwise the search is run. Null when no route network is built.
 */
export async function linesAndStops(tripType: TripId, saved: string | null, signal?: AbortSignal, now: Date = new Date()): Promise<{ lines: string[]; stops: StopLocation[] } | null> {
  const network = await loadNetworkFor(tripType, saved);
  if (!network) return null;
  const known = latestNetworkPlan(tripType, network);
  const plan = known && now.getTime() - new Date(known.at).getTime() <= MAP_PLAN_MAX_AGE_MS ? known : await planInNetwork(network, tripType, now, { entur: { signal } });
  return linesAndStopsOf([...plan.trips, ...plan.left, ...plan.hidden], network.stops);
}

/**
 * Where the vehicles on the lines of the front page's cards are, fetched when
 * the screen comes into view and every MAP_REFRESH_INTERVAL_MS while it stays
 * in view with the app in the foreground. With `everyBus`, every bus that
 * reports is fetched, whatever its line, and every stop of the route network
 * is shown.
 */
export function useVehicleMap(tripType: TripId, saved: string | null, everyBus = false): VehicleMapState {
  const active = useActive();
  const [state, setState] = useState<Omit<VehicleMapState, 'refresh'>>({ vehicles: null, stops: [], noNetwork: false, noLines: false, failed: false, at: null });
  const looking = useRef<AbortController | null>(null);

  const look = useCallback(() => {
    looking.current?.abort();
    const current = new AbortController();
    looking.current = current;

    (async () => {
      if (everyBus) {
        const [network, vehicles] = await Promise.all([loadNetworkFor(tripType, saved), fetchVehiclePositions(null, { signal: current.signal })]);
        if (current.signal.aborted) return;
        setState({ vehicles, stops: network?.stops ?? [], noNetwork: false, noLines: false, failed: false, at: new Date().toISOString() });
        log.event('map_refreshed', { vehicles: vehicles.length, lines: 0, everyBus: true });
        return;
      }
      const found = await linesAndStops(tripType, saved, current.signal);
      if (current.signal.aborted) return;
      if (!found || found.lines.length === 0) {
        setState({ vehicles: [], stops: [], noNetwork: !found, noLines: Boolean(found), failed: false, at: null });
        return;
      }
      const vehicles = await fetchVehiclePositions(found.lines, { signal: current.signal });
      if (current.signal.aborted) return;
      setState({ vehicles, stops: found.stops, noNetwork: false, noLines: false, failed: false, at: new Date().toISOString() });
      log.event('map_refreshed', { vehicles: vehicles.length, lines: found.lines.length });
    })().catch((error: unknown) => {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where: 'useVehicleMap' });
      setState((before) => ({ ...before, failed: true }));
    });
  }, [tripType, saved, everyBus]);

  useEffect(() => {
    if (!active) return;
    look();
    const timer = setInterval(look, MAP_REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      looking.current?.abort();
    };
  }, [active, look]);

  return { ...state, refresh: look };
}

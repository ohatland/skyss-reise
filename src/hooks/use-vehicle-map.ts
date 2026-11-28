import { useCallback, useEffect, useRef, useState } from 'react';

import { MAP_REFRESH_INTERVAL_MS } from '@/config';
import { tripPaths } from '@/engine/paths';
import { callsNeeded } from '@/engine/plan';
import { fetchStopLocations, fetchVehiclePositions, type StopLocation, type VehiclePosition } from '@/entur/vehicles';
import { useActive } from '@/hooks/use-active';
import { log } from '@/logging/logger';
import { TRIP_TYPES } from '@/model/places';
import type { TripTypeId } from '@/model/types';
import { loadRoutes } from '@/storage/alternatives';

export interface VehicleMapState {
  /** The vehicles on the saved lines that say where they are. Null before the first answer. */
  vehicles: VehiclePosition[] | null;
  /** The stops the saved alternatives ride between. */
  stops: StopLocation[];
  /** True when no alternatives are saved, so there are no lines to show. */
  noRoutes: boolean;
  /** Set when the latest look at Entur failed. The vehicles shown are then from the look before. */
  failed: boolean;
  /** When the vehicles shown were fetched, ISO 8601. */
  at: string | null;
  refresh: () => void;
}

/** The lines and stops of every saved alternative, both ways. */
export async function linesAndStops(): Promise<{ lines: string[]; stopPlaceIds: string[] }> {
  const routes = await loadRoutes();
  const needed = (Object.keys(TRIP_TYPES) as TripTypeId[]).map((tripType) => callsNeeded(tripPaths(routes, tripType)));
  return {
    lines: [...new Set(needed.flatMap((one) => one.lines))],
    stopPlaceIds: [...new Set(needed.flatMap((one) => one.stopPlaceIds))],
  };
}

/**
 * Where the vehicles on the saved lines are, fetched when the screen comes
 * into view and every MAP_REFRESH_INTERVAL_MS while it stays in view with the
 * app in the foreground. Where the stops are is fetched once.
 */
export function useVehicleMap(): VehicleMapState {
  const active = useActive();
  const [state, setState] = useState<Omit<VehicleMapState, 'refresh'>>({ vehicles: null, stops: [], noRoutes: false, failed: false, at: null });
  const looking = useRef<AbortController | null>(null);
  const stopsKnown = useRef(false);

  const look = useCallback(() => {
    looking.current?.abort();
    const current = new AbortController();
    looking.current = current;

    (async () => {
      const { lines, stopPlaceIds } = await linesAndStops();
      if (lines.length === 0) {
        if (!current.signal.aborted) setState({ vehicles: [], stops: [], noRoutes: true, failed: false, at: null });
        return;
      }
      const [vehicles, stops] = await Promise.all([
        fetchVehiclePositions(lines, { signal: current.signal }),
        stopsKnown.current ? null : fetchStopLocations(stopPlaceIds, { signal: current.signal }),
      ]);
      if (current.signal.aborted) return;
      if (stops) stopsKnown.current = true;
      setState((before) => ({ vehicles, stops: stops ?? before.stops, noRoutes: false, failed: false, at: new Date().toISOString() }));
      log.event('map_refreshed', { vehicles: vehicles.length, lines: lines.length });
    })().catch((error: unknown) => {
      if (current.signal.aborted) return;
      log.error(error, { where: 'useVehicleMap' });
      setState((before) => ({ ...before, failed: true }));
    });
  }, []);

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

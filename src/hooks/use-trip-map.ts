import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { MAP_REFRESH_INTERVAL_MS } from '@/config';
import { rowsOnMap, tripRoute, vehiclesOfTrip, type TripOnMap, type TripRoute } from '@/core/trip-map';
import { keepsTimetable, type RideRow } from '@/core/trips';
import { isAborted } from '@/entur/client';
import { fetchJourneySections } from '@/entur/geometry';
import { fetchJourneyVehicles, type VehiclePosition } from '@/entur/vehicles';
import { useActive } from '@/hooks/use-active';
import { log } from '@/logging/logger';

/**
 * The card the map shows. Kept here and not in the address of the screen: a
 * trip is too large for it, and the places of a one-off trip do not belong
 * there. It is gone when the page is loaded again in the browser, and the
 * screen then goes back to the front page.
 */
let shown: TripOnMap | null = null;

/** Sets the card the map is to show, right before the screen is opened. */
export function showTripOnMap(trip: TripOnMap): void {
  shown = trip;
}

/** The card the map is to show. Null when none has been set, as after a reload. */
export function tripOnMap(): TripOnMap | null {
  return shown;
}

export interface TripMapState {
  /** The route to draw. Null until the way of the vehicles has been fetched, or given up. */
  route: TripRoute | null;
  /** The vehicles of the trip that say where they are. Null before the first answer. */
  vehicles: VehiclePosition[] | null;
  /** Set when the latest look for the vehicles failed. Those shown are then from the look before. */
  failed: boolean;
  /** When the vehicles shown were fetched, ISO 8601. */
  at: string | null;
  refresh: () => void;
}

/**
 * One trip on the map. The way its vehicles drive is fetched from Entur once,
 * when the map opens; when that fails, the route is straight lines between
 * the stops of the route network. Where the trip's vehicles are is fetched
 * when the screen comes into view and every MAP_REFRESH_INTERVAL_MS while it
 * stays in view with the app in the foreground.
 */
export function useTripMap(trip: TripOnMap | null): TripMapState {
  const active = useActive();
  const rows = useMemo(() => (trip ? rowsOnMap(trip) : []), [trip]);
  const rides = useMemo(() => rows.filter((row): row is RideRow => row.kind === 'ride'), [rows]);
  const [route, setRoute] = useState<TripRoute | null>(null);
  const [state, setState] = useState<Pick<TripMapState, 'vehicles' | 'failed' | 'at'>>({ vehicles: null, failed: false, at: null });
  const looking = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!trip) return;
    const current = new AbortController();
    (async () => {
      const network = trip.network ?? null;
      const sections = await fetchJourneySections(
        rides.map((ride) => ride.serviceJourneyId),
        { signal: current.signal },
      ).catch((error: unknown) => {
        // Logged by the call itself. The route is then drawn from the route network.
        if (isAborted(error, current.signal)) throw error;
        return undefined;
      });
      if (current.signal.aborted) return;
      const found = tripRoute(rows, network, sections);
      setRoute(found);
      // Neither the stops nor the lines of a trip are logged: only how much of it could be drawn.
      log.event('trip_map_opened', {
        tripType: trip.tripType,
        source: trip.source,
        rides: rides.length,
        alongRoad: found.legs.filter((leg) => leg.kind === 'ride' && leg.road).length,
        geometryFetched: sections !== undefined,
      });
    })().catch((error: unknown) => {
      if (isAborted(error, current.signal)) return;
      log.error(error, { where: 'useTripMap.route' });
      setRoute(tripRoute(rows, null));
    });
    return () => current.abort();
  }, [trip, rows, rides]);

  // Light rail and boats never report, so a trip on those alone has nothing to ask for.
  const reports = rides.some((ride) => !keepsTimetable(ride.mode));

  const look = useCallback(() => {
    looking.current?.abort();
    const current = new AbortController();
    looking.current = current;
    // Only the vehicles of the trip are asked for, and of those only the ones that report.
    const journeys = rides.filter((ride) => !keepsTimetable(ride.mode)).map((ride) => ride.serviceJourneyId);
    fetchJourneyVehicles(journeys, { signal: current.signal })
      .then((all) => {
        if (current.signal.aborted) return;
        setState({ vehicles: vehiclesOfTrip(rides, all), failed: false, at: new Date().toISOString() });
      })
      .catch((error: unknown) => {
        if (isAborted(error, current.signal)) return;
        log.error(error, { where: 'useTripMap' });
        setState((before) => ({ ...before, failed: true }));
      });
  }, [rides]);

  useEffect(() => {
    if (!active || !trip || !reports) return;
    look();
    const timer = setInterval(look, MAP_REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      looking.current?.abort();
    };
  }, [active, trip, reports, look]);

  return { route, ...state, vehicles: reports ? state.vehicles : [], refresh: look };
}

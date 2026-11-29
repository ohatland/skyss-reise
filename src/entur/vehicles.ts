import { ENTUR_VEHICLES_URL } from '@/config';
import { enturQuery, type EnturQueryOptions } from '@/entur/client';

/** A vehicle that reports where it is. */
export interface VehiclePosition {
  /** The operator's id of the vehicle itself. */
  vehicleId: string;
  line: string;
  destination: string;
  /** The journey it is on, as the journey planner knows it. */
  serviceJourneyId: string;
  date: string;
  latitude: number;
  longitude: number;
  /** Compass direction it is heading, in degrees, or null when it does not say. */
  bearing: number | null;
  /** Seconds behind the timetable as the vehicle reports it. Negative when early or waiting to start. */
  delaySeconds: number;
  /** When it last reported, ISO 8601. */
  updatedAt: string;
}

const VEHICLES_QUERY = `
  query Vehicles($codespace: String!, $maxAge: Duration!) {
    vehicles(codespaceId: $codespace, maxDataAge: $maxAge) {
      vehicleId
      lastUpdated
      delay
      bearing
      destinationName
      line { publicCode }
      serviceJourney { id date }
      location { latitude longitude }
    }
  }
`;

export interface VehiclesResponse {
  vehicles: ({
    vehicleId: string | null;
    lastUpdated: string | null;
    delay: number | null;
    bearing: number | null;
    destinationName: string | null;
    line: { publicCode: string | null } | null;
    serviceJourney: { id: string | null; date: string | null } | null;
    location: { latitude: number | null; longitude: number | null } | null;
  } | null)[];
}

/**
 * The vehicles on the given lines that say where they are, or on every line
 * when no lines are given. One that lacks a
 * position or a line is left out. Entur can list a vehicle twice, on the
 * journey it is finishing and the one it starts next: the latest report is kept.
 */
export function toVehiclePositions(response: VehiclesResponse, lines: string[] | null): VehiclePosition[] {
  const wanted = lines && new Set(lines);
  const found = response.vehicles.flatMap((vehicle): VehiclePosition[] => {
    const line = vehicle?.line?.publicCode;
    const { latitude, longitude } = vehicle?.location ?? {};
    if (!vehicle || !line || (wanted && !wanted.has(line)) || typeof latitude !== 'number' || typeof longitude !== 'number') return [];
    // Entur answers 0,0 for a vehicle whose position is not known.
    if (latitude === 0 && longitude === 0) return [];
    return [
      {
        vehicleId: vehicle.vehicleId ?? `${vehicle.serviceJourney?.id ?? line}`,
        line,
        destination: vehicle.destinationName ?? '',
        serviceJourneyId: vehicle.serviceJourney?.id ?? '',
        date: vehicle.serviceJourney?.date ?? '',
        latitude,
        longitude,
        bearing: vehicle.bearing,
        delaySeconds: vehicle.delay ?? 0,
        updatedAt: vehicle.lastUpdated ?? '',
      },
    ];
  });

  const latest = new Map<string, VehiclePosition>();
  for (const vehicle of found) {
    const known = latest.get(vehicle.vehicleId);
    if (!known || vehicle.updatedAt > known.updatedAt) latest.set(vehicle.vehicleId, vehicle);
  }
  return [...latest.values()];
}

/**
 * Where Skyss' vehicles on the given lines are now: those that reported
 * within the last two minutes. The service filters on one line at most, so
 * all of the operator's vehicles are fetched in one request and the lines
 * picked out here. With null for the lines, all of them are given. The light
 * rail and the boats do not report.
 */
export async function fetchVehiclePositions(lines: string[] | null, options: EnturQueryOptions = {}): Promise<VehiclePosition[]> {
  if (lines && lines.length === 0) return [];
  const response = await enturQuery<VehiclesResponse>(
    'vehicle_positions',
    VEHICLES_QUERY,
    { codespace: 'SKY', maxAge: 'PT2M' },
    { ...options, url: ENTUR_VEHICLES_URL },
  );
  return toVehiclePositions(response, lines);
}

const JOURNEY_VEHICLES_QUERY = `
  query JourneyVehicles($journeys: [ServiceJourneyIdAndDate], $maxAge: Duration!) {
    vehicles(serviceJourneyIdAndDates: $journeys, maxDataAge: $maxAge) {
      vehicleId
      lastUpdated
      delay
      bearing
      destinationName
      line { publicCode }
      serviceJourney { id date }
      location { latitude longitude }
    }
  }
`;

/**
 * Where the vehicles on the given journeys are now: those that reported
 * within the last two minutes. The service is asked for these journeys alone,
 * which is a fraction of all of the operator's vehicles. No date is given with
 * a journey: the caller tells the day of the one it means from the answer.
 */
export async function fetchJourneyVehicles(serviceJourneyIds: string[], options: EnturQueryOptions = {}): Promise<VehiclePosition[]> {
  const ids = [...new Set(serviceJourneyIds)];
  if (ids.length === 0) return [];
  const response = await enturQuery<VehiclesResponse>(
    'journey_vehicles',
    JOURNEY_VEHICLES_QUERY,
    { journeys: ids.map((id) => ({ id })), maxAge: 'PT2M' },
    { ...options, url: ENTUR_VEHICLES_URL },
  );
  return toVehiclePositions(response, null);
}

/** Where a stop is. */
export interface StopLocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

const STOP_LOCATIONS_QUERY = `
  query StopLocations($ids: [String]!) {
    stopPlaces(ids: $ids) { id name latitude longitude }
  }
`;

export interface StopLocationsResponse {
  stopPlaces: ({ id: string; name: string; latitude: number | null; longitude: number | null } | null)[];
}

export function toStopLocations(response: StopLocationsResponse): StopLocation[] {
  return response.stopPlaces.flatMap((stop) =>
    stop && typeof stop.latitude === 'number' && typeof stop.longitude === 'number'
      ? [{ id: stop.id, name: stop.name, latitude: stop.latitude, longitude: stop.longitude }]
      : [],
  );
}

/** Where the given stop places are, from the journey planner. */
export async function fetchStopLocations(stopPlaceIds: string[], options: EnturQueryOptions = {}): Promise<StopLocation[]> {
  if (stopPlaceIds.length === 0) return [];
  return toStopLocations(await enturQuery<StopLocationsResponse>('stop_locations', STOP_LOCATIONS_QUERY, { ids: stopPlaceIds }, options));
}

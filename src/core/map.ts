import type { MarginStatus } from '@/core/transfer';

/** Under this a vehicle counts as on time. */
export const ON_TIME_SECONDS = 60;
/** From this a delay is shown in red. */
export const LATE_SECONDS = 5 * 60;

/** "i rute", or "+4 min" for a vehicle that is behind its timetable. Early is on time. */
export function delayText(delaySeconds: number): string {
  if (delaySeconds < ON_TIME_SECONDS) return 'i rute';
  return `+${Math.round(delaySeconds / 60)} min`;
}

/** What goes on the marker: "50E" on time, "50E +4" when late. Also tells when the marker must be drawn again. */
export function markerText(line: string, delaySeconds: number): string {
  return delaySeconds < ON_TIME_SECONDS ? line : `${line} +${Math.round(delaySeconds / 60)}`;
}

/** The delay as it stands beside the line number in the label: "+4", or null for a bus on time, which has none. */
export function delayBadge(delaySeconds: number): string | null {
  return delaySeconds < ON_TIME_SECONDS ? null : `+${Math.round(delaySeconds / 60)}`;
}

/** The way a bus is heading, as a compass bearing from 0 up to 360 (0 north, 90 east). Null when the bus does not tell. */
export function headingDegrees(bearing: number | null): number | null {
  if (bearing === null || !Number.isFinite(bearing)) return null;
  return ((bearing % 360) + 360) % 360;
}

/** The colour of a delay, by the names the transfer times use: on time, late, and five minutes or more. */
export function delayStatus(delaySeconds: number): MarginStatus {
  if (delaySeconds < ON_TIME_SECONDS) return 'good';
  return delaySeconds < LATE_SECONDS ? 'tight' : 'missed';
}

export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

/** Bergen, for a map with nothing to show yet. */
export const DEFAULT_REGION: MapRegion = { latitude: 60.36, longitude: 5.3, latitudeDelta: 0.25, longitudeDelta: 0.25 };

/** The region that holds every point, with some air around them. */
export function regionAround(points: { latitude: number; longitude: number }[]): MapRegion {
  if (points.length === 0) return DEFAULT_REGION;
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const [south, north] = [Math.min(...latitudes), Math.max(...latitudes)];
  const [west, east] = [Math.min(...longitudes), Math.max(...longitudes)];
  return {
    latitude: (south + north) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: Math.max((north - south) * 1.3, 0.02),
    longitudeDelta: Math.max((east - west) * 1.3, 0.02),
  };
}

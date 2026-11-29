import { ENTUR_CLIENT_NAME } from '@/config';
import { log } from '@/logging/logger';
import { metresBetween } from '@/network/geometry';
import type { Place, StopRef } from '@/model/types';

const GEOCODER_URL = 'https://api.entur.io/geocoder/v1/autocomplete';

/** Vestland county, so that a search for a stop name does not return its namesakes elsewhere. */
const COUNTY = 'KVE:TopographicPlace:46';

export interface StopHit extends StopRef {
  /** Name with municipality, to tell stops with the same name apart: "Grana, Bergen". */
  label: string;
}

interface GeocoderResponse {
  features: {
    properties: { id: string; name: string; label?: string; locality?: string; category?: string[] };
    geometry?: { coordinates: number[] };
  }[];
}

export function toStopHits(response: GeocoderResponse): StopHit[] {
  return response.features
    .filter((feature) => feature.properties.id.startsWith('NSR:StopPlace:'))
    .map(({ properties }) => ({
      id: properties.id,
      name: properties.name,
      label: properties.label ?? properties.name,
    }));
}

/** How many places are suggested, and how many are asked for: Entur also answers with shops and districts, which are left out. */
const PLACES_SUGGESTED = 8;
const PLACES_ASKED = 20;

/** Stops with one name are one stop to the traveller when they are this near each other. */
const SAME_STOP_METRES = 500;

/** What Entur calls a street address, and a street without a number. */
const ADDRESS_CATEGORIES = ['vegadresse', 'street'];

/** The stops and addresses in an answer, with where they are, in Entur's order. Stops that share a name at one place are one. */
export function toPlaces(response: GeocoderResponse): Place[] {
  const hits: Place[] = [];
  for (const { properties, geometry } of response.features) {
    const [longitude, latitude] = geometry?.coordinates ?? [];
    if (typeof latitude !== 'number' || typeof longitude !== 'number') continue;
    const coordinates = { latitude, longitude };
    const { id, name, locality, category } = properties;
    const place: Place = { id, name, coordinates, ...(locality ? { municipality: locality } : {}) };
    if (id.startsWith('NSR:StopPlace:')) {
      const known = hits.some((hit) => hit.stopPlaceId && hit.name === name && metresBetween(hit.coordinates!, coordinates) <= SAME_STOP_METRES);
      if (!known) hits.push({ ...place, stopPlaceId: id });
    } else if (category?.some((one) => ADDRESS_CATEGORIES.includes(one))) {
      hits.push(place);
    }
  }
  return hits.slice(0, PLACES_SUGGESTED);
}

interface SearchOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/** Asks Entur's place search for what matches the text. Nothing but the text is sent, and the text is not logged. */
async function askGeocoder(operation: string, text: string, params: Record<string, string>, options: SearchOptions): Promise<GeocoderResponse> {
  const doFetch = options.fetchImpl ?? fetch;
  const query = new URLSearchParams({ text, ...params, 'boundary.county_ids': COUNTY });
  const started = Date.now();
  try {
    const response = await doFetch(`${GEOCODER_URL}?${query}`, {
      headers: { 'ET-Client-Name': ENTUR_CLIENT_NAME },
      signal: options.signal,
    });
    if (!response.ok) throw new Error(`Entur geocoder answered ${response.status}`);
    const answer = (await response.json()) as GeocoderResponse;
    log.event('entur_call', { operation, ms: Date.now() - started, ok: true });
    return answer;
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    if (!aborted) {
      log.event('entur_call', { operation, ms: Date.now() - started, ok: false });
      log.error(error, { operation });
    }
    throw error;
  }
}

/** Stops whose name matches what the traveller has typed so far. */
export async function searchStops(text: string, options: SearchOptions = {}): Promise<StopHit[]> {
  const query = text.trim();
  if (query.length < 2) return [];
  return toStopHits(await askGeocoder('stop_search', query, { layers: 'venue', size: '8' }, options));
}

/** Stops and addresses whose name matches what the traveller has typed so far. */
export async function searchPlaces(text: string, options: SearchOptions = {}): Promise<Place[]> {
  const query = text.trim();
  if (query.length < 2) return [];
  return toPlaces(await askGeocoder('place_search', query, { layers: 'venue,address', size: String(PLACES_ASKED) }, options));
}

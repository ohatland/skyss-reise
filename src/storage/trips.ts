import AsyncStorage from '@react-native-async-storage/async-storage';

import { log } from '@/logging/logger';
import { COMMUTE } from '@/model/places';
import type { Place, SavedTrip } from '@/model/types';
import type { Network } from '@/network/types';
import { excludedOf } from '@/network/lines';
import { withoutExcludedLines } from '@/storage/excluded-lines';

const TRIPS_KEY = 'trips:v1';
const LAST_KEY = 'last-trip:v1';
/** One network per saved trip, each under its own key: a network is about half a megabyte. */
const networkKey = (id: string) => `trip-network:v1:${id}`;
/**
 * Where the one route network was kept before trips could be saved. It is the
 * network of the trip the app began with, see `COMMUTE`.
 */
export const LEGACY_NETWORK_KEY = 'network:v1';

/** What is noted of each network, so that a list of the trips need not read the networks. */
const BUILT_KEY = 'trip-built:v1';
/** What the engine before the route network kept, which nothing reads any more. */
const OLD_KEYS = ['alternatives:v1', 'alternatives:v2', 'alternatives:v3', 'alternatives:v4', 'mapping-settings:v1'];

/** What a list tells of a network: how many lines, when it was built, and the list of lines never wanted that it was built with. */
export interface NetworkSummary {
  lines: number;
  builtAt: string;
  excluded: string[];
}

const summaryOf = (network: Network): NetworkSummary => ({ lines: network.lines.length, builtAt: network.builtAt, excluded: excludedOf(network) });

/** What is noted so far, by trip. Null for a trip known to have no network. Undefined until it has been read from the phone. */
let built: Record<string, NetworkSummary | null> | undefined;

async function loadBuilt(): Promise<Record<string, NetworkSummary | null>> {
  if (built) return built;
  let found: Record<string, NetworkSummary | null> = {};
  try {
    const stored: unknown = JSON.parse((await AsyncStorage.getItem(BUILT_KEY)) ?? '{}');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) found = stored as Record<string, NetworkSummary | null>;
  } catch (error) {
    log.error(error, { where: 'loadBuilt' });
  }
  built ??= found;
  return built;
}

/** Notes what a network is, or that the trip has none, or with `undefined` that the trip is gone. Never throws: what is noted can be worked out again. */
async function note(id: string, network: Network | null | undefined): Promise<void> {
  const next = { ...(await loadBuilt()) };
  if (network === undefined) delete next[id];
  else next[id] = network && summaryOf(network);
  built = next;
  await AsyncStorage.setItem(BUILT_KEY, JSON.stringify(next)).catch((error: unknown) => log.error(error, { where: 'note' }));
}

/**
 * What a list tells of the network of a saved trip, without reading the
 * network. Null when none is built. For a network from before this was noted,
 * the network is read once, and noted.
 */
export async function loadNetworkSummary(id: string): Promise<NetworkSummary | null> {
  const known = (await loadBuilt())[id];
  if (known !== undefined) return known;
  const network = await loadStoredTripNetwork(id);
  await note(id, network);
  return network && summaryOf(network);
}

/** The trips as they are now. Undefined until they have been read from the phone. */
let trips: SavedTrip[] | undefined;
/** The networks read so far, as they are stored, by trip. Null for a trip that has none. */
const networks = new Map<string, Network | null>();

const isPlace = (value: unknown): value is Place => {
  const place = value as Place | null;
  return typeof place?.id === 'string' && typeof place.name === 'string';
};

const isTrip = (value: unknown): value is SavedTrip => {
  const trip = value as SavedTrip | null;
  return typeof trip?.id === 'string' && typeof trip.name === 'string' && isPlace(trip.from) && isPlace(trip.to);
};

/**
 * The saved trips, in the traveller's order. On a phone from before trips
 * could be saved there is no list: the first one is then made, with the trip
 * between the two places in the code, which is what the phone showed. A list
 * that is there is never replaced, also when it is empty: the traveller has
 * then deleted every trip. With storage that cannot be read there are none,
 * and nothing is written.
 */
export async function loadTrips(): Promise<SavedTrip[]> {
  if (trips !== undefined) return trips;
  let found: SavedTrip[];
  try {
    const stored = await AsyncStorage.getItem(TRIPS_KEY);
    // Once per start, and not waited for: what the old engine kept is taken off the phone.
    void AsyncStorage.multiRemove(OLD_KEYS).catch((error: unknown) => log.error(error, { where: 'loadTrips.oldKeys' }));
    if (stored === null) {
      found = [COMMUTE];
      // The trip is the first one also when it cannot be written just now. It is then made again the next time.
      await AsyncStorage.setItem(TRIPS_KEY, JSON.stringify(found)).catch((error: unknown) => log.error(error, { where: 'loadTrips.first' }));
    } else {
      const list: unknown = JSON.parse(stored);
      found = Array.isArray(list) ? list.filter(isTrip) : [];
    }
  } catch (error) {
    log.error(error, { where: 'loadTrips' });
    return [];
  }
  // A trip saved meanwhile is the newer.
  if (trips === undefined) trips = found;
  return trips;
}

/** Writes the list. Throws when storage cannot be written. */
async function writeTrips(next: SavedTrip[]): Promise<void> {
  await AsyncStorage.setItem(TRIPS_KEY, JSON.stringify(next));
  trips = next;
}

/** An id for a new trip. It says nothing of the trip. */
export function newTripId(now: Date = new Date()): string {
  return `t-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Saves a trip: in place of the one with its id, or last in the list when it
 * is new. With a network, that is saved as the trip's network first: it is the
 * large one, and the one there may be no room for. When the list cannot be
 * written after it, the network the trip had is put back, so that a trip is
 * not left with the network of other places. Without a network, the one the
 * trip has is kept: only the name has changed. Throws when storage cannot be
 * written, such as when it is full; the trip is then as it was.
 */
export async function saveTrip(trip: SavedTrip, network?: Network): Promise<SavedTrip[]> {
  const before = await loadTrips();
  const had = network ? await loadStoredTripNetwork(trip.id) : null;
  if (network) await saveTripNetwork(trip.id, network);
  const next = before.some((one) => one.id === trip.id) ? before.map((one) => (one.id === trip.id ? trip : one)) : [...before, trip];
  try {
    await writeTrips(next);
  } catch (error) {
    if (network) await putBack(trip.id, had);
    throw error;
  }
  return next;
}

/** Gives a trip the network it had before one was saved in its place. When that cannot be done either, the new one stands. */
async function putBack(id: string, had: Network | null): Promise<void> {
  try {
    if (had) await AsyncStorage.setItem(networkKey(id), JSON.stringify(had));
    else await AsyncStorage.removeItem(networkKey(id));
    networks.set(id, had);
    await note(id, had);
  } catch (error) {
    log.error(error, { where: 'saveTrip.putBack' });
  }
}

/** Deletes a trip, and its network with it. Throws when storage cannot be written. */
export async function deleteTrip(id: string): Promise<SavedTrip[]> {
  const next = (await loadTrips()).filter((one) => one.id !== id);
  await writeTrips(next);
  networks.set(id, null);
  await note(id, undefined);
  try {
    await AsyncStorage.multiRemove([networkKey(id), ...(id === COMMUTE.id ? [LEGACY_NETWORK_KEY] : [])]);
    if ((await AsyncStorage.getItem(LAST_KEY)) === id) await AsyncStorage.removeItem(LAST_KEY);
  } catch (error) {
    // The trip is gone from the list. What is left of it takes up room, and nothing reads it.
    log.error(error, { where: 'deleteTrip' });
  }
  return next;
}

/**
 * The network from before trips could be saved, as the network of the trip
 * the app began with: it is given the places it was built between, and moved
 * to that trip's key. When it cannot be moved, as with storage that is full,
 * it stays where it is and is read from there the next time too.
 */
async function adoptLegacyNetwork(): Promise<Network | null> {
  const stored = await AsyncStorage.getItem(LEGACY_NETWORK_KEY);
  if (stored === null) return null;
  const legacy = JSON.parse(stored) as Network;
  const network: Network = { ...legacy, ends: legacy.ends ?? { from: COMMUTE.from, to: COMMUTE.to } };
  try {
    await AsyncStorage.setItem(networkKey(COMMUTE.id), JSON.stringify(network));
    await AsyncStorage.removeItem(LEGACY_NETWORK_KEY);
  } catch (error) {
    log.error(error, { where: 'adoptLegacyNetwork' });
  }
  return network;
}

/** The network of a saved trip as it is stored, with every line it was built with. Null when none is built, or storage cannot be read. */
export async function loadStoredTripNetwork(id: string): Promise<Network | null> {
  const known = networks.get(id);
  if (known !== undefined) return known;
  try {
    const stored = await AsyncStorage.getItem(networkKey(id));
    const found = stored !== null ? (JSON.parse(stored) as Network) : id === COMMUTE.id ? await adoptLegacyNetwork() : null;
    // A network saved meanwhile is the newer.
    if (!networks.has(id)) networks.set(id, found);
    return networks.get(id) ?? null;
  } catch (error) {
    log.error(error, { where: 'loadTripNetwork' });
    return null;
  }
}

/** The network of a saved trip for the screens: without the lines the traveller never wants. Null when none is built. */
export async function loadTripNetwork(id: string): Promise<Network | null> {
  const stored = await loadStoredTripNetwork(id);
  return stored && withoutExcludedLines(stored);
}

/** Saves the network of a trip in place of the one before. Throws when storage cannot be written. */
export async function saveTripNetwork(id: string, network: Network): Promise<void> {
  await AsyncStorage.setItem(networkKey(id), JSON.stringify(network));
  networks.set(id, network);
  await note(id, network);
  // The network from before trips could be saved is that of this trip, and is now replaced.
  if (id === COMMUTE.id) await AsyncStorage.removeItem(LEGACY_NETWORK_KEY).catch((error: unknown) => log.error(error, { where: 'saveTripNetwork' }));
}

/** The saved trip the front page showed last. Null when there is none, or it is deleted. */
export async function loadLastTrip(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_KEY);
  } catch (error) {
    log.error(error, { where: 'loadLastTrip' });
    return null;
  }
}

/** Remembers the saved trip the front page shows, for when the app is opened next. */
export async function rememberLastTrip(id: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_KEY, id);
  } catch (error) {
    log.error(error, { where: 'rememberLastTrip' });
  }
}

/** Forgets what is held in memory, so that a test starts from what is stored. */
export function forgetTrips(): void {
  trips = undefined;
  built = undefined;
  networks.clear();
}

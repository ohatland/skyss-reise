import AsyncStorage from '@react-native-async-storage/async-storage';

import { log } from '@/logging/logger';
import type { Place, TripEnds, TripId } from '@/model/types';
import { withRecent } from '@/network/one-off';
import type { Network } from '@/network/types';
import { withoutExcludedLines } from '@/storage/excluded-lines';
import { loadTripNetwork } from '@/storage/trips';

/** The network of the last one-off trip. Kept apart from those of the saved trips, which it must never replace. */
const NETWORK_KEY = 'one-off-network:v1';
const RECENT_KEY = 'recent-places:v1';

/** The trip at hand, with the position as it was read last. Undefined until it has been read from the phone. */
let current: Network | null | undefined;

/** The last one-off trip as it is stored, with every line it was built with. */
async function loadStoredOneOff(): Promise<Network | null> {
  if (current !== undefined) return current;
  try {
    const stored = await AsyncStorage.getItem(NETWORK_KEY);
    const found = stored ? (JSON.parse(stored) as Network) : null;
    // A search that finished meanwhile is the newer.
    if (current === undefined) current = found;
    return current;
  } catch (error) {
    log.error(error, { where: 'loadOneOff' });
    return null;
  }
}

/**
 * The last one-off trip that was searched for, with its network, without the
 * lines the traveller never wants. Null when there is none, or storage cannot be read.
 */
export async function loadOneOff(): Promise<Network | null> {
  const stored = await loadStoredOneOff();
  return stored && withoutExcludedLines(stored);
}

/** The trip as it is now, for every screen, without writing it to the phone: for a position that has been read again. */
export function keepOneOff(network: Network): void {
  current = network;
}

/** Saves the trip in place of the one before. It is the trip at hand also when it cannot be written. */
export async function saveOneOff(network: Network): Promise<void> {
  current = network;
  try {
    await AsyncStorage.setItem(NETWORK_KEY, JSON.stringify(network));
  } catch (error) {
    log.error(error, { where: 'saveOneOff' });
  }
}

/** The network a trip is searched for in: that of the saved trip with the id given, or of the one-off trip. Null when there is none. */
export function loadNetworkFor(trip: TripId, saved?: string | null): Promise<Network | null> {
  if (trip === 'oneOff') return loadOneOff();
  return saved ? loadTripNetwork(saved) : Promise.resolve(null);
}

/** The places used last, the latest first. */
export async function loadRecentPlaces(): Promise<Place[]> {
  try {
    const stored = await AsyncStorage.getItem(RECENT_KEY);
    return stored ? (JSON.parse(stored) as Place[]) : [];
  } catch (error) {
    log.error(error, { where: 'loadRecentPlaces' });
    return [];
  }
}

/** Remembers the places of a trip as used last, and gives the list. */
export async function rememberPlaces(ends: TripEnds): Promise<Place[]> {
  const recent = withRecent(await loadRecentPlaces(), ends);
  try {
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(recent));
  } catch (error) {
    log.error(error, { where: 'rememberPlaces' });
  }
  return recent;
}

/** Forgets what is held in memory, so that a test starts from what is stored. */
export function forgetOneOff(): void {
  current = undefined;
}

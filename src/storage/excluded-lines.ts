import AsyncStorage from '@react-native-async-storage/async-storage';

import { log } from '@/logging/logger';
import { DEFAULT_EXCLUDED, toExcluded, withoutLines } from '@/network/lines';
import type { Network } from '@/network/types';

const STORAGE_KEY = 'excluded-lines:v1';

/** The list as it is now. Undefined until it has been read from the phone. */
let current: string[] | undefined;

/**
 * The lines the traveller never wants, for every trip. On a phone that has no
 * list it is the airport coach. An empty list is a list: the traveller has
 * then taken the airport coach off it.
 */
export async function loadExcludedLines(): Promise<string[]> {
  if (current !== undefined) return current;
  let found = DEFAULT_EXCLUDED;
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored !== null) found = toExcluded(JSON.parse(stored)) ?? DEFAULT_EXCLUDED;
  } catch (error) {
    log.error(error, { where: 'loadExcludedLines' });
  }
  // A list saved meanwhile is the newer.
  if (current === undefined) current = found;
  return current;
}

/** Saves the list in place of the one before. It is the list at hand also when it cannot be written. */
export async function saveExcludedLines(list: string[]): Promise<void> {
  current = list;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (error) {
    log.error(error, { where: 'saveExcludedLines' });
  }
}

const shown = new WeakMap<Network, { excluded: string[]; network: Network }>();

/**
 * A network as the screens are to have it: without the lines on the list. The
 * same network and list give the same object, so that a screen does not take
 * it for a new trip.
 */
export async function withoutExcludedLines(network: Network): Promise<Network> {
  const excluded = await loadExcludedLines();
  const known = shown.get(network);
  if (known?.excluded === excluded) return known.network;
  const without = withoutLines(network, excluded);
  shown.set(network, { excluded, network: without });
  return without;
}

/** Forgets what is held in memory, so that a test starts from what is stored. */
export function forgetExcludedLines(): void {
  current = undefined;
}

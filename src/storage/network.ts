import AsyncStorage from '@react-native-async-storage/async-storage';

import { log } from '@/logging/logger';
import type { Network } from '@/network/types';

const STORAGE_KEY = 'network:v1';

/** The saved route network, or null when none is built or storage cannot be read. */
export async function loadNetwork(): Promise<Network | null> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as Network) : null;
  } catch (error) {
    log.error(error, { where: 'loadNetwork' });
    return null;
  }
}

/** Saves the network in place of the one before. Throws when storage cannot be written, such as when it is full. */
export async function saveNetwork(network: Network): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(network));
}

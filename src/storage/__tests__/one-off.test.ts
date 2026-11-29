import AsyncStorage from '@react-native-async-storage/async-storage';

import { setLogSinks } from '@/logging/logger';
import { HERE } from '@/model/places';
import { DEFAULT_LIMITS } from '@/network/build';
import type { Network } from '@/network/types';
import { loadNetwork, saveNetwork } from '@/storage/network';
import { forgetOneOff, keepOneOff, loadNetworkFor, loadOneOff, loadRecentPlaces, rememberPlaces, saveOneOff } from '@/storage/one-off';

const storage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;
const place = (id: string) => ({ id, name: id });
const network = (lines: string[], ends?: Network['ends']): Network => ({
  builtAt: '2026-11-29T11:00:00Z',
  date: '2026-11-30',
  lines,
  patterns: [],
  stops: [],
  fastestSeconds: { toWork: 1, fromWork: 1 },
  limits: DEFAULT_LIMITS,
  ...(ends ? { ends } : {}),
});
const commute = network(['410']);
const oneOff = network(['3'], { from: place('a'), to: place('b') });

beforeEach(async () => {
  setLogSinks([]);
  forgetOneOff();
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('the one-off trip', () => {
  it('is remembered, and never touches the network of the commutes', async () => {
    await saveNetwork(commute);
    await saveOneOff(oneOff);
    forgetOneOff();
    expect(await loadOneOff()).toEqual(oneOff);
    expect(await loadNetwork()).toEqual(commute);
    expect(await loadNetworkFor('oneOff')).toEqual(oneOff);
    expect(await loadNetworkFor('toWork')).toEqual(commute);
    expect(await loadNetworkFor('fromWork')).toEqual(commute);
  });

  it('is none until one is searched for, also when the commutes have a network', async () => {
    await saveNetwork(commute);
    expect(await loadNetworkFor('oneOff')).toBeNull();
  });

  it('is there although it cannot be written', async () => {
    storage.setItem.mockRejectedValueOnce(new Error('fullt'));
    await saveOneOff(oneOff);
    expect(await loadOneOff()).toEqual(oneOff);
  });

  it('is changed for a new position without being written', async () => {
    await saveOneOff(oneOff);
    jest.clearAllMocks();
    keepOneOff({ ...oneOff, lines: ['4'] });
    expect((await loadOneOff())?.lines).toEqual(['4']);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});

describe('the places used last', () => {
  it('are saved without the position', async () => {
    await rememberPlaces({ from: HERE, to: place('b') });
    await rememberPlaces({ from: place('c'), to: place('b') });
    expect((await loadRecentPlaces()).map((one) => one.id)).toEqual(['b', 'c']);
  });

  it('are none when storage cannot be read', async () => {
    storage.getItem.mockRejectedValueOnce(new Error('lagringsfeil'));
    expect(await loadRecentPlaces()).toEqual([]);
  });
});

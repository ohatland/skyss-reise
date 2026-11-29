import AsyncStorage from '@react-native-async-storage/async-storage';

import { setLogSinks } from '@/logging/logger';
import { HERE } from '@/model/places';
import { DEFAULT_LIMITS } from '@/network/build';
import type { Network } from '@/network/types';
import { forgetExcludedLines, saveExcludedLines } from '@/storage/excluded-lines';
import { forgetTrips, loadTripNetwork, saveTripNetwork } from '@/storage/trips';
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
  forgetTrips();
  forgetExcludedLines();
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('the one-off trip', () => {
  it('is remembered, and never touches the network of a saved trip', async () => {
    await saveTripNetwork('jobb', commute);
    await saveOneOff(oneOff);
    forgetOneOff();
    forgetTrips();
    expect(await loadOneOff()).toEqual(oneOff);
    expect(await loadTripNetwork('jobb')).toEqual(commute);
    expect(await loadNetworkFor('oneOff')).toEqual(oneOff);
    expect(await loadNetworkFor('toWork', 'jobb')).toEqual(commute);
    expect(await loadNetworkFor('fromWork', 'jobb')).toEqual(commute);
    // A saved trip is told by its id: with none, there is no network to search in.
    expect(await loadNetworkFor('out')).toBeNull();
    expect(await loadNetworkFor('out', 'en-annen')).toBeNull();
  });

  it('is none until one is searched for, also when a saved trip has a network', async () => {
    await saveTripNetwork('jobb', commute);
    expect(await loadNetworkFor('oneOff')).toBeNull();
  });

  it('is without the lines the traveller never wants, while what is stored has them', async () => {
    const pattern = (line: string) => ({ id: line, line, lineId: `SKY:Line:${line}`, mode: 'bus', stops: ['a', 'b'], arrive: [0, 60], depart: [0, 60] });
    const both = { ...oneOff, lines: ['3', '4'], patterns: [pattern('3'), pattern('4')] };
    await saveOneOff(both);
    await saveExcludedLines(['4']);
    expect((await loadOneOff())?.lines).toEqual(['3']);
    expect((await loadOneOff())?.patterns.map((one) => one.line)).toEqual(['3']);
    // Shown twice, it is one and the same trip.
    expect(await loadOneOff()).toBe(await loadOneOff());
    await saveExcludedLines([]);
    expect((await loadOneOff())?.lines).toEqual(['3', '4']);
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

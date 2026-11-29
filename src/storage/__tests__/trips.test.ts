import AsyncStorage from '@react-native-async-storage/async-storage';

import { setLogSinks } from '@/logging/logger';
import { COMMUTE, HOME, WORK, tripIdOf } from '@/model/places';
import type { SavedTrip } from '@/model/types';
import { buildNetwork, DEFAULT_LIMITS, fetchLines } from '@/network/build';
import { DEFAULT_EXCLUDED, isBuiltWith } from '@/network/lines';
import { accessFor, endsOf } from '@/network/trip';
import type { Network, NetworkPattern } from '@/network/types';
import { forgetExcludedLines, loadExcludedLines, saveExcludedLines } from '@/storage/excluded-lines';
import { rebuildStale, staleTrips } from '@/storage/rebuild';
import {
  deleteTrip,
  forgetTrips,
  LEGACY_NETWORK_KEY,
  loadLastTrip,
  loadNetworkSummary,
  loadStoredTripNetwork,
  loadTripNetwork,
  loadTrips,
  newTripId,
  rememberLastTrip,
  saveTrip,
  saveTripNetwork,
} from '@/storage/trips';

jest.mock('@/network/build', () => ({ ...jest.requireActual('@/network/build'), buildNetwork: jest.fn(), fetchLines: jest.fn(async () => ({ points: new Map(), patterns: [] })) }));

const storage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;
const pattern = (line: string, lineId = `SKY:Line:${line}`): NetworkPattern => ({ id: `p-${line}`, line, lineId, mode: 'bus', stops: ['a', 'b'], arrive: [0, 60], depart: [0, 60] });
const network = (lines: string[], more: Partial<Network> = {}): Network => ({
  builtAt: '2026-11-29T11:00:00Z',
  date: '2026-11-30',
  lines,
  patterns: lines.map((line) => pattern(line)),
  stops: [{ id: HOME.stopPlaceId!, name: 'Krokåsskiftet', latitude: 60.4, longitude: 5.0 }],
  fastestSeconds: { toWork: 1800, fromWork: 2000 },
  limits: DEFAULT_LIMITS,
  ...more,
});
/** The network as the app saved it before trips could be saved: no places, no list of lines. */
const legacy = network(['23E', '50E', '410']);
const cabin: SavedTrip = { id: 't-1', name: 'Hytta', from: { id: 'a', name: 'Hjemme' }, to: { id: 'b', name: 'Hytta' } };
const cabinNetwork = network(['3'], { ends: { from: cabin.from, to: cabin.to } });
const keys = async () => [...(await AsyncStorage.getAllKeys())].sort();
const stored = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null') as unknown;
/** The next time the list of trips is written, it fails, while a network is written as it should be. */
const failListOnce = () => {
  const real = storage.setItem.getMockImplementation()!;
  storage.setItem.mockImplementation((key, ...rest) => {
    if (key !== 'trips:v1') return real(key, ...rest);
    storage.setItem.mockImplementation(real);
    return Promise.reject(new Error('fullt'));
  });
};
/** The app is opened again: nothing is held in memory. */
const reopen = () => {
  forgetTrips();
  forgetExcludedLines();
};

beforeEach(async () => {
  setLogSinks([]);
  reopen();
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('the move from the one network to saved trips', () => {
  it('makes the first trip "Jobb", between the places in the code, on a phone with the network from before', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    expect(await loadTrips()).toEqual([{ id: 'jobb', name: 'Jobb', from: HOME, to: WORK }]);
    expect(await stored('trips:v1')).toEqual([COMMUTE]);
  });

  it('gives that trip the network that was built, with nothing built again and nothing lost', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    const [trip] = await loadTrips();
    const moved = await loadTripNetwork(trip.id);
    // Every line, variant, stop and time is as it was. The places it was built between are added.
    expect(moved).toEqual({ ...legacy, ends: { from: HOME, to: WORK } });
    // It is moved to the trip's own key, and the old key is gone.
    expect(await keys()).toEqual(['trip-network:v1:jobb', 'trips:v1']);
    expect(await stored('trip-network:v1:jobb')).toEqual(moved);
    reopen();
    expect(await loadTripNetwork('jobb')).toEqual(moved);
  });

  it('leaves the trip as the app showed it: the same places both ways, logged as before, built with the airport coach left out', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    const moved = (await loadTripNetwork((await loadTrips())[0].id))!;
    expect(endsOf(moved, 'toWork')).toEqual(endsOf(legacy, 'toWork'));
    expect(endsOf(moved, 'fromWork')).toEqual({ from: WORK, to: HOME });
    expect(accessFor(moved, 'toWork')).toEqual(accessFor(legacy, 'toWork'));
    expect([tripIdOf(moved.ends!, false), tripIdOf(moved.ends!, true)]).toEqual(['toWork', 'fromWork']);
    expect(isBuiltWith(moved, await loadExcludedLines())).toBe(true);
    expect(await staleTrips(await loadTrips())).toEqual([]);
  });

  it('runs once: opened again, the list and the network are read as they are', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await loadTripNetwork((await loadTrips())[0].id);
    reopen();
    jest.clearAllMocks();
    expect(await loadTrips()).toEqual([COMMUTE]);
    expect(await loadTripNetwork('jobb')).toMatchObject({ lines: legacy.lines });
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it('keeps the old network where it is when it cannot be moved, and reads it from there', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await loadTrips();
    storage.setItem.mockRejectedValueOnce(new Error('fullt'));
    expect(await loadTripNetwork('jobb')).toMatchObject({ lines: legacy.lines, ends: { from: HOME, to: WORK } });
    expect(await keys()).toEqual([LEGACY_NETWORK_KEY, 'trips:v1']);
    // The next time the app is opened there is room, and it is moved.
    reopen();
    expect(await loadTripNetwork('jobb')).toMatchObject({ lines: legacy.lines });
    expect(await keys()).toEqual(['trip-network:v1:jobb', 'trips:v1']);
  });

  it('does not lose the old network when the phone cannot be read just then', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    storage.getItem.mockRejectedValueOnce(new Error('lagringsfeil'));
    expect(await loadTrips()).toEqual([]);
    expect(await keys()).toEqual([LEGACY_NETWORK_KEY]);
    expect(await loadTrips()).toEqual([COMMUTE]);
    expect(await loadTripNetwork('jobb')).toMatchObject({ lines: legacy.lines });
  });

  it('makes "Jobb" with no network on a phone that never built one', async () => {
    expect(await loadTrips()).toEqual([COMMUTE]);
    expect(await loadTripNetwork('jobb')).toBeNull();
  });

  it('is not run again when the traveller has deleted every trip', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await loadTrips();
    expect(await deleteTrip('jobb')).toEqual([]);
    reopen();
    expect(await loadTrips()).toEqual([]);
    // The network went with the trip, also where it had not been moved yet.
    expect(await keys()).toEqual(['trip-built:v1', 'trips:v1']);
  });

  it('never gives the old network to another trip', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await loadTrips();
    expect(await loadTripNetwork(cabin.id)).toBeNull();
    expect(await AsyncStorage.getItem(LEGACY_NETWORK_KEY)).not.toBeNull();
  });
});

describe('the saved trips', () => {
  it('are kept in the order they were made, each with its own network', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    expect(await saveTrip(cabin, cabinNetwork)).toEqual([COMMUTE, cabin]);
    reopen();
    expect(await loadTrips()).toEqual([COMMUTE, cabin]);
    expect(await loadTripNetwork(cabin.id)).toEqual(cabinNetwork);
    expect((await loadTripNetwork('jobb'))?.lines).toEqual(legacy.lines);
  });

  it('keep their network and their place in the list when only the name changes', async () => {
    await saveTrip(cabin, cabinNetwork);
    jest.clearAllMocks();
    const renamed = { ...cabin, name: 'Til fjells' };
    expect(await saveTrip(renamed)).toEqual([COMMUTE, renamed]);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.setItem.mock.calls[0][0]).toBe('trips:v1');
    reopen();
    expect(await loadTripNetwork(cabin.id)).toEqual(cabinNetwork);
  });

  it('get the network of their new places in place of the old one', async () => {
    await saveTrip(cabin, cabinNetwork);
    const moved = { ...cabin, to: { id: 'c', name: 'Naustet' } };
    const built = network(['9'], { ends: { from: moved.from, to: moved.to } });
    await saveTrip(moved, built);
    reopen();
    expect(await loadTripNetwork(cabin.id)).toEqual(built);
    expect(await loadTrips()).toEqual([COMMUTE, moved]);
  });

  it('are as they were when the network of new places cannot be written', async () => {
    await saveTrip(cabin, cabinNetwork);
    storage.setItem.mockRejectedValueOnce(new Error('fullt'));
    await expect(saveTrip({ ...cabin, to: { id: 'c', name: 'Naustet' } }, network(['9']))).rejects.toThrow('fullt');
    expect(await loadTrips()).toEqual([COMMUTE, cabin]);
    expect(await loadTripNetwork(cabin.id)).toEqual(cabinNetwork);
  });

  it('keep the network they had when the list cannot be written after the new one', async () => {
    await saveTrip(cabin, cabinNetwork);
    failListOnce();
    await expect(saveTrip({ ...cabin, to: { id: 'c', name: 'Naustet' } }, network(['9']))).rejects.toThrow('fullt');
    expect(await loadTrips()).toEqual([COMMUTE, cabin]);
    expect(await loadTripNetwork(cabin.id)).toEqual(cabinNetwork);
    reopen();
    expect(await loadTripNetwork(cabin.id)).toEqual(cabinNetwork);
  });

  it('are left with no network when a new trip cannot be added to the list', async () => {
    await loadTrips();
    failListOnce();
    await expect(saveTrip(cabin, cabinNetwork)).rejects.toThrow('fullt');
    expect(await loadTrips()).toEqual([COMMUTE]);
    expect(await loadTripNetwork(cabin.id)).toBeNull();
  });

  it('are "Jobb" on a phone with no list also when the list cannot be written', async () => {
    storage.setItem.mockRejectedValueOnce(new Error('fullt'));
    expect(await loadTrips()).toEqual([COMMUTE]);
  });

  it('get no network from a rebuild that ends after they are deleted', async () => {
    await saveTrip(cabin, { ...cabinNetwork, excluded: [] });
    const built = network(['9'], { ends: { from: cabin.from, to: cabin.to } });
    (buildNetwork as jest.Mock).mockImplementationOnce(async () => {
      await deleteTrip(cabin.id);
      return built;
    });
    await rebuildStale(await loadTrips());
    expect(await keys()).not.toContain(`trip-network:v1:${cabin.id}`);
    expect(await loadTripNetwork(cabin.id)).toBeNull();
  });

  it('tell a list what their network is without the network being read', async () => {
    await saveTrip(cabin, { ...cabinNetwork, excluded: ['Flybussen', '410'] });
    reopen();
    storage.getItem.mockClear();
    expect(await loadNetworkSummary(cabin.id)).toEqual({ lines: 1, builtAt: cabinNetwork.builtAt, excluded: ['Flybussen', '410'] });
    expect(storage.getItem.mock.calls.map(([key]) => key)).toEqual(['trip-built:v1']);
    // A trip with no network has none, and a deleted one is forgotten.
    await saveTrip({ ...cabin, id: 't-2' });
    expect(await loadNetworkSummary('t-2')).toBeNull();
    await deleteTrip(cabin.id);
    expect(await stored('trip-built:v1')).toEqual({ 't-2': null });
  });

  it('note what a network from before this was noted is, the first time a list asks', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    expect(await loadNetworkSummary('jobb')).toEqual({ lines: 3, builtAt: legacy.builtAt, excluded: DEFAULT_EXCLUDED });
    expect(await stored('trip-built:v1')).toEqual({ jobb: { lines: 3, builtAt: legacy.builtAt, excluded: DEFAULT_EXCLUDED } });
  });

  it('are built again with how the lines run fetched once for all of them', async () => {
    await saveTrip(cabin, { ...cabinNetwork, excluded: [] });
    await saveTrip({ ...cabin, id: 't-2' }, { ...cabinNetwork, excluded: [] });
    (buildNetwork as jest.Mock).mockResolvedValue(network(['9'], { ends: { from: cabin.from, to: cabin.to }, excluded: DEFAULT_EXCLUDED }));
    await rebuildStale(await loadTrips());
    expect(fetchLines).toHaveBeenCalledTimes(1);
    expect(buildNetwork).toHaveBeenCalledTimes(2);
    expect((buildNetwork as jest.Mock).mock.calls.every(([deps]) => deps.every !== undefined)).toBe(true);
    expect(await staleTrips(await loadTrips())).toEqual([]);
    // With nothing to build, nothing is fetched.
    await rebuildStale(await loadTrips());
    expect(fetchLines).toHaveBeenCalledTimes(1);
  });

  it('take what the old engine kept off the phone', async () => {
    await AsyncStorage.setItem('alternatives:v4', '[]');
    await AsyncStorage.setItem('mapping-settings:v1', '{}');
    await loadTrips();
    await Promise.resolve();
    expect(await keys()).toEqual(['trips:v1']);
  });

  it('are deleted with their network, and the others are left alone', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await saveTrip(cabin, cabinNetwork);
    await loadTripNetwork('jobb');
    expect(await deleteTrip(cabin.id)).toEqual([COMMUTE]);
    expect(await loadTripNetwork(cabin.id)).toBeNull();
    reopen();
    expect(await keys()).toEqual(['trip-built:v1', 'trip-network:v1:jobb', 'trips:v1']);
    expect(await loadTripNetwork(cabin.id)).toBeNull();
    expect((await loadTripNetwork('jobb'))?.lines).toEqual(legacy.lines);
  });

  it('replace the network from before trips could be saved when "Jobb" is built again', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await loadTrips();
    await saveTripNetwork('jobb', network(['1'], { ends: { from: HOME, to: WORK } }));
    reopen();
    expect((await loadTripNetwork('jobb'))?.lines).toEqual(['1']);
    expect(await keys()).toEqual(['trip-built:v1', 'trip-network:v1:jobb', 'trips:v1']);
  });

  it('are read without what is no trip, and are none when the list cannot be read', async () => {
    await AsyncStorage.setItem('trips:v1', JSON.stringify([cabin, { id: 'x' }, null, 'tull']));
    expect(await loadTrips()).toEqual([cabin]);
    reopen();
    await AsyncStorage.setItem('trips:v1', '{ikke json');
    expect(await loadTrips()).toEqual([]);
    // Nothing was written over what could not be read.
    expect(await AsyncStorage.getItem('trips:v1')).toBe('{ikke json');
  });

  it('have ids that tell nothing of them', () => {
    const id = newTripId(new Date('2026-11-29T12:00:00Z'));
    expect(id).toMatch(/^t-[0-9a-z]+-[0-9a-z]+$/);
    expect(newTripId()).not.toBe(newTripId());
  });

  it('remember which one the front page showed last, until it is deleted', async () => {
    await saveTrip(cabin, cabinNetwork);
    expect(await loadLastTrip()).toBeNull();
    await rememberLastTrip(cabin.id);
    expect(await loadLastTrip()).toBe(cabin.id);
    await deleteTrip(cabin.id);
    expect(await loadLastTrip()).toBeNull();
  });
});

describe('the lines the traveller never wants', () => {
  const coach = pattern('FB50', 'NWY:Line:1');

  it('are the airport coach on a phone with no list', async () => {
    expect(await loadExcludedLines()).toEqual(['Flybussen']);
    expect(DEFAULT_EXCLUDED).toEqual(['Flybussen']);
    // Nothing is written until the traveller changes the list.
    expect(await AsyncStorage.getItem('excluded-lines:v1')).toBeNull();
  });

  it('are saved, also as an empty list: the airport coach is then let in', async () => {
    await saveExcludedLines([]);
    reopen();
    expect(await loadExcludedLines()).toEqual([]);
    await saveExcludedLines(['Flybussen', '23E']);
    reopen();
    expect(await loadExcludedLines()).toEqual(['Flybussen', '23E']);
  });

  it('are the airport coach when what is stored is no list', async () => {
    await AsyncStorage.setItem('excluded-lines:v1', '"tull"');
    expect(await loadExcludedLines()).toEqual(['Flybussen']);
  });

  it('are the list at hand although it cannot be written', async () => {
    storage.setItem.mockRejectedValueOnce(new Error('fullt'));
    await saveExcludedLines(['410']);
    expect(await loadExcludedLines()).toEqual(['410']);
  });

  it('are gone from every saved trip at once, while the network that is stored keeps them', async () => {
    await saveTrip(cabin, network(['3', '4', 'FB50'], { patterns: [pattern('3'), pattern('4'), coach], excluded: [] }));
    await saveExcludedLines([]);
    expect((await loadTripNetwork(cabin.id))?.lines).toEqual(['3', '4', 'FB50']);
    await saveExcludedLines(['Flybussen', '4']);
    const shown = await loadTripNetwork(cabin.id);
    expect(shown?.lines).toEqual(['3']);
    expect(shown?.patterns.map((one) => one.line)).toEqual(['3']);
    expect((await loadStoredTripNetwork(cabin.id))?.lines).toEqual(['3', '4', 'FB50']);
    // Shown twice with the same list, it is one and the same network, so that a screen does not start over.
    expect(await loadTripNetwork(cabin.id)).toBe(shown);
  });

  it('tell which trips have a network built with another list', async () => {
    await AsyncStorage.setItem(LEGACY_NETWORK_KEY, JSON.stringify(legacy));
    await saveTrip(cabin, { ...cabinNetwork, excluded: ['Flybussen'] });
    const noNetwork: SavedTrip = { ...cabin, id: 't-2' };
    await saveTrip(noNetwork);
    expect(await staleTrips(await loadTrips())).toEqual([]);
    await saveExcludedLines(['Flybussen', '410']);
    expect((await staleTrips(await loadTrips())).map((trip) => trip.id)).toEqual(['jobb', cabin.id]);
    await saveExcludedLines(['Flybussen']);
    expect(await staleTrips(await loadTrips())).toEqual([]);
  });
});

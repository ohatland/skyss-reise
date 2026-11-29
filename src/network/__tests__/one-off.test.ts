import { COMMUTE, HERE } from '@/model/places';
import type { Place } from '@/model/types';
import { DEFAULT_LIMITS } from '@/network/build';
import { adoptNetwork, leadsThrough, MOVED_METRES, NETWORK_MAX_AGE_MS, RECENT_PLACES, samePlace, tripLine, withRecent } from '@/network/one-off';
import { accessFor, endsOf, tripKey } from '@/network/trip';
import type { Network } from '@/network/types';

const terminal: Place = { id: 'NSR:StopPlace:1', name: 'Terminalen', stopPlaceId: 'NSR:StopPlace:1', coordinates: { latitude: 60.46, longitude: 5.32 } };
const found: Place = { ...terminal, stopPlaceIds: ['a', 'b'] };
const square: Place = { id: '42', name: 'Torget 1', coordinates: { latitude: 60.39, longitude: 5.32 } };
// A degree of latitude is about 111 km.
const here = (metresNorth = 0): Place => ({ ...HERE, coordinates: { latitude: 60.3 + metresNorth / 111_195, longitude: 5.32 } });
const now = new Date('2026-11-29T12:00:00Z');
const network = (from: Place, to: Place): Network => ({
  builtAt: '2026-11-29T11:00:00Z',
  date: '2026-11-30',
  lines: [],
  patterns: [],
  stops: [
    { id: 'a', name: 'Terminalen', latitude: 60.46, longitude: 5.32 },
    { id: 'b', name: 'Terminalen', latitude: 60.46, longitude: 5.321 },
    { id: 'c', name: 'Torget', latitude: 60.391, longitude: 5.32 },
  ],
  fastestSeconds: { toWork: 600, fromWork: 700 },
  limits: DEFAULT_LIMITS,
  ends: { from, to },
});

describe('samePlace', () => {
  it('is by id, and for the position by how far the traveller has moved', () => {
    expect(samePlace(terminal, found)).toBe(true);
    expect(samePlace(terminal, square)).toBe(false);
    expect(samePlace(here(), here(MOVED_METRES - 10))).toBe(true);
    expect(samePlace(here(), here(MOVED_METRES + 10))).toBe(false);
    // Where the position is not known, nothing tells that it is the same.
    expect(samePlace(HERE, here())).toBe(false);
  });
});

describe('adoptNetwork', () => {
  it('uses the network at hand for the same trip, with its stops found', () => {
    expect(adoptNetwork(network(square, found), { from: square, to: terminal }, now)?.ends).toEqual({ from: square, to: found });
  });

  it('turns the trip round without a new network', () => {
    const turned = adoptNetwork(network(square, found), { from: terminal, to: square }, now);
    expect(turned?.ends).toEqual({ from: found, to: square });
    expect(turned?.fastestSeconds).toEqual({ toWork: 700, fromWork: 600 });
  });

  it('counts from where the traveller is now, and needs a new network when they have moved away', () => {
    expect(adoptNetwork(network(here(), found), { from: here(200), to: terminal }, now)?.ends?.from).toEqual(here(200));
    expect(adoptNetwork(network(here(), found), { from: here(2000), to: terminal }, now)).toBeNull();
  });

  it('is nothing for another trip, an old network, or the network of the commutes', () => {
    expect(adoptNetwork(network(square, found), { from: square, to: here() }, now)).toBeNull();
    expect(adoptNetwork(network(square, found), { from: square, to: terminal }, new Date(now.getTime() + NETWORK_MAX_AGE_MS))).toBeNull();
    expect(adoptNetwork({ ...network(square, found), ends: undefined }, { from: square, to: terminal }, now)).toBeNull();
    expect(adoptNetwork(null, { from: square, to: terminal }, now)).toBeNull();
  });
});

describe('withRecent', () => {
  it('has the places of the new trip in front, each once, and never the position', () => {
    expect(withRecent([square], { from: here(), to: terminal })).toEqual([terminal, square]);
    expect(withRecent([square, terminal], { from: terminal, to: square })).toEqual([square, terminal]);
  });

  it('keeps no more than a few', () => {
    const many = Array.from({ length: 9 }, (_, i): Place => ({ id: String(i), name: `Sted ${i}` }));
    expect(withRecent(many, { from: square, to: terminal })).toHaveLength(RECENT_PLACES);
  });
});

describe('the trip in the network', () => {
  it('starts and ends at the two places: every part of a stop, and the stops within reach of an address', () => {
    const { origin, target } = accessFor(network(square, found), 'oneOff');
    expect(Object.keys(origin)).toEqual(['c']);
    expect(target).toEqual({ a: 0, b: 0 });
    expect(tripLine({ from: here(), to: terminal })).toBe('Min posisjon → Terminalen');
  });

  it('leaves the commutes as they were', () => {
    expect(endsOf({}, 'toWork')).toEqual({ from: COMMUTE.from, to: COMMUTE.to });
    expect(() => endsOf({}, 'oneOff')).toThrow();
  });

  it('tells two one-off trips apart, and not one trip as the traveller moves', () => {
    const one = tripKey('oneOff', network(here(), found));
    expect(tripKey('oneOff', network(here(100), found))).toBe(one);
    expect(tripKey('oneOff', network(found, here()))).not.toBe(one);
    expect(tripKey('toWork', null)).toBe('toWork');
  });

  it('may have no way through', () => {
    expect(leadsThrough(network(square, found))).toBe(true);
    expect(leadsThrough({ ...network(square, found), fastestSeconds: { toWork: null, fromWork: 700 } })).toBe(false);
  });
});

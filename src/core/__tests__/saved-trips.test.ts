import { hasWay, networkLine, placesChange, placesLine, shortDate, tripName, tripOfRoute, turnedNetwork } from '@/core/saved-trips';
import { COMMUTE } from '@/model/places';
import { DEFAULT_LIMITS } from '@/network/build';
import { endsOf } from '@/network/trip';
import type { Network } from '@/network/types';

const home = { id: 'a', name: 'Hjemme' };
const cabin = { id: 'b', name: 'Hytta' };
const network: Network = {
  builtAt: '2026-11-29T11:00:00Z',
  date: '2026-11-30',
  lines: ['3', '4'],
  patterns: [],
  stops: [],
  fastestSeconds: { toWork: 600, fromWork: null },
  limits: DEFAULT_LIMITS,
  ends: { from: home, to: cabin },
};

describe('a saved trip in the list', () => {
  it('tells its places, the one the traveller has named by its address', () => {
    expect(placesLine(COMMUTE)).toBe('Krokåsskiftet ↔ Lønningsflaten 22');
    expect(placesLine({ from: home, to: cabin })).toBe('Hjemme ↔ Hytta');
  });

  it('tells how many lines its network has and when it was built, by the date in Norway', () => {
    expect(networkLine({ lines: network.lines.length, builtAt: network.builtAt })).toBe('2 linjer · bygget 29. nov.');
    expect(networkLine({ lines: 1, builtAt: '2026-05-31T22:30:00Z' })).toBe('1 linje · bygget 1. juni');
    expect(networkLine(null)).toBe('Rutenettet er ikke bygget');
    expect(shortDate('2026-12-31T23:30:00Z')).toBe('1. jan.');
  });

  it('is found by the id of the route, and is none for a new one', () => {
    expect(tripOfRoute([COMMUTE], 'jobb')).toBe(COMMUTE);
    expect(tripOfRoute([COMMUTE], 'ny')).toBeNull();
    expect(tripOfRoute([COMMUTE], undefined)).toBeNull();
  });
});

describe('a change to a saved trip', () => {
  it('builds nothing when only the name changes', () => {
    expect(placesChange({ from: home, to: cabin }, { from: { ...home }, to: { ...cabin } })).toBe('none');
  });

  it('builds a network when a place is another, and for a new trip', () => {
    expect(placesChange({ from: home, to: cabin }, { from: home, to: { id: 'c', name: 'Naustet' } })).toBe('other');
    expect(placesChange(null, { from: home, to: cabin })).toBe('other');
  });

  it('turns the network round, and builds nothing, when the two places change ends', () => {
    expect(placesChange({ from: home, to: cabin }, { from: cabin, to: home })).toBe('turned');
    const turned = turnedNetwork(network);
    expect(turned.ends).toEqual({ from: cabin, to: home });
    expect(turned.fastestSeconds).toEqual({ toWork: null, fromWork: 600 });
    expect(endsOf(turned, 'out')).toEqual(endsOf(network, 'back'));
    expect(turned.lines).toBe(network.lines);
  });

  it('is not worth saving when no line leads through either way', () => {
    expect(hasWay(network)).toBe(true);
    expect(hasWay({ fastestSeconds: { toWork: null, fromWork: null } })).toBe(false);
  });

  it('is named by the traveller, and after where it goes when they give no name', () => {
    expect(tripName('  Til fjells ', { from: home, to: cabin })).toBe('Til fjells');
    expect(tripName('  ', { from: home, to: cabin })).toBe('Hytta');
  });
});

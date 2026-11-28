import { delimitLines } from '@/network/delimit';
import { metresBetween, walkLinks, walkSeconds } from '@/network/geometry';
import type { NetworkPattern, NetworkStop } from '@/network/types';

// A line of stops 0.01 degrees of latitude apart, about 1.1 km, so that none is within walking distance of another.
const stop = (id: string, step: number, east = 0): NetworkStop => ({ id, name: id, latitude: 60 + step * 0.01, longitude: 5 + east });
const stops = [stop('home', 0), stop('a', 1), stop('b', 2), stop('c', 3), stop('work', 4), stop('far', 5), stop('b2', 2, 0.002)];

/** A variant that takes `minutes` between each pair of stops, with no dwell. */
const pattern = (line: string, ids: string[], minutes: number): NetworkPattern => ({
  id: `${line}:${ids.join('-')}`,
  line,
  lineId: `id:${line}`,
  mode: 'bus',
  stops: ids,
  arrive: ids.map((_, i) => i * minutes * 60),
  depart: ids.map((_, i) => i * minutes * 60),
});

const limits = { maxVehicles: 3, slowerFactor: 1.5, transferWalkMetres: 300, transferSeconds: 60 };
const lines = (patterns: NetworkPattern[], over = {}) =>
  [...delimitLines(patterns, stops, { home: 0 }, { work: 0 }, { ...limits, ...over }).lines].sort();

describe('delimitLines', () => {
  const direct = pattern('direct', ['home', 'a', 'b', 'c', 'work'], 5);
  const first = pattern('first', ['home', 'a', 'b'], 5);
  const second = pattern('second', ['b', 'c', 'work'], 5);
  const slow = pattern('slow', ['home', 'work'], 31);
  const away = pattern('away', ['work', 'far'], 5);

  it('finds the fastest way through with no waiting, and the lines within the limit of it', () => {
    const found = delimitLines([direct, first, second, slow, away], stops, { home: 0 }, { work: 0 }, limits);
    // Direct is 20 minutes. First and second together are 20 and a minute to change.
    expect(found.fastestSeconds).toBe(20 * 60);
    expect([...found.lines].sort()).toEqual(['direct', 'first', 'second']);
  });

  it('takes a slower line in when the limit is raised', () => {
    expect(lines([direct, slow], { slowerFactor: 1.6 })).toEqual(['direct', 'slow']);
    expect(lines([direct, slow], { slowerFactor: 1.5 })).toEqual(['direct']);
  });

  it('leaves out a line that leads nowhere near the target, and one ridden the wrong way', () => {
    const back = pattern('back', ['work', 'c', 'b', 'a', 'home'], 5);
    expect(lines([direct, away, back])).toEqual(['direct']);
  });

  it('counts the vehicles: a way through with more than the most allowed is not one', () => {
    const one = pattern('one', ['home', 'a'], 5);
    const two = pattern('two', ['a', 'b'], 5);
    const three = pattern('three', ['b', 'work'], 10);
    expect(lines([one, two, three], { maxVehicles: 3 })).toEqual(['one', 'three', 'two']);
    expect(lines([one, two, three], { maxVehicles: 2 })).toEqual([]);
  });

  it('lets the traveller walk between two stops close by to change', () => {
    const onward = pattern('onward', ['b2', 'work'], 10);
    // b and b2 are about 110 metres apart.
    expect(lines([first, onward])).toEqual(['first', 'onward']);
    expect(lines([first, onward], { transferWalkMetres: 50 })).toEqual([]);
  });

  it('counts the walk between the address and the stops', () => {
    const found = delimitLines([direct], stops, { home: 120 }, { work: 300, c: 60 }, limits);
    // Getting off at c and walking a minute beats riding to work and walking five.
    expect(found.fastestSeconds).toBe(120 + 15 * 60 + 60);
  });

  it('has no lines when there is no way through', () => {
    expect(delimitLines([away], stops, { home: 0 }, { work: 0 }, limits)).toEqual({ lines: new Set(), fastestSeconds: null });
  });
});

describe('walkLinks', () => {
  it('links the stops within the distance, both ways, with the walk in seconds', () => {
    const links = walkLinks(stops, 300);
    const apart = metresBetween(stops[2], stops[6]);
    expect(links.get('b')).toEqual([{ to: 'b2', seconds: walkSeconds(apart) }]);
    expect(links.get('b2')).toEqual([{ to: 'b', seconds: walkSeconds(apart) }]);
    expect(links.get('home')).toEqual([]);
  });
});

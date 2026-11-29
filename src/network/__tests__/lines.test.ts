import { DEFAULT_LIMITS } from '@/network/build';
import {
  AIRPORT_COACH,
  DEFAULT_EXCLUDED,
  excludedOf,
  isAirportCoach,
  isBuiltWith,
  isExcluded,
  lineEntry,
  toExcluded,
  wantsAirportCoach,
  withExcluded,
  withoutExcluded,
  withoutLines,
} from '@/network/lines';
import type { Network, NetworkPattern } from '@/network/types';

const pattern = (line: string, lineId = `SKY:Line:${line}`): NetworkPattern => ({ id: `${lineId}|p`, line, lineId, mode: 'bus', stops: ['a', 'b'], arrive: [0, 60], depart: [0, 60] });
const bus = pattern('23E');
const train = pattern('R40', 'VYG:Line:R40');
const coach = pattern('FB50', 'NWY:Line:487168df');
const tideCoach = pattern('FB50', 'TID:Line:FB50');
/** An airport coach Skyss runs itself, which the ticket covers. */
const skyssCoach = pattern('FB59', 'SKY:Line:FB59');
const network: Network = {
  builtAt: '2026-11-29T11:00:00Z',
  date: '2026-11-30',
  lines: ['23E', 'FB50', 'FB59', 'R40'],
  patterns: [bus, train, coach, tideCoach, skyssCoach],
  stops: [],
  fastestSeconds: { toWork: 1, fromWork: 1 },
  limits: DEFAULT_LIMITS,
};

describe('the list of lines the traveller never wants', () => {
  it('starts with the airport coach, which the traveller can see and take off', () => {
    expect(DEFAULT_EXCLUDED).toEqual([AIRPORT_COACH]);
    expect(AIRPORT_COACH).toBe('Flybussen');
    expect(withoutExcluded(DEFAULT_EXCLUDED, AIRPORT_COACH)).toEqual([]);
  });

  it('takes a line as it is written on the bus, however it is typed', () => {
    expect(lineEntry(' 23e ')).toBe('23E');
    expect(lineEntry('flybussen')).toBe('Flybussen');
    expect(lineEntry('   ')).toBeNull();
  });

  it('has each line once, the airport coach first and the rest as a timetable sorts them', () => {
    let list = DEFAULT_EXCLUDED;
    for (const line of ['410', '23e', '5', '23E', '']) list = withExcluded(list, line);
    expect(list).toEqual(['Flybussen', '5', '23E', '410']);
    expect(withExcluded(list, 'FLYBUSSEN')).toBe(list);
    expect(withExcluded(['5'], 'flybussen')).toEqual(['Flybussen', '5']);
    expect(withoutExcluded(list, '23E')).toEqual(['Flybussen', '5', '410']);
  });

  it('is read from the phone as a list of lines and nothing else', () => {
    expect(toExcluded(['23e', 4, null, 'Flybussen', '23E'])).toEqual(['Flybussen', '23E']);
    expect(toExcluded([])).toEqual([]);
    expect(toExcluded('Flybussen')).toBeNull();
    expect(toExcluded(null)).toBeNull();
  });
});

describe('a line on the list', () => {
  it('is the airport coach when it is run for none of the ticket\'s authorities', () => {
    expect([bus, train, skyssCoach].map(isAirportCoach)).toEqual([false, false, false]);
    expect([coach, tideCoach].map(isAirportCoach)).toEqual([true, true]);
  });

  it('is left out by its code, and the airport coach whatever its code', () => {
    expect(isExcluded(coach, ['Flybussen'])).toBe(true);
    expect(isExcluded(tideCoach, ['Flybussen'])).toBe(true);
    expect(isExcluded(skyssCoach, ['Flybussen'])).toBe(false);
    expect(isExcluded(bus, ['Flybussen'])).toBe(false);
    expect(isExcluded(bus, ['23E'])).toBe(true);
    expect(isExcluded(pattern('23e'), ['23E'])).toBe(true);
    expect(isExcluded(pattern('23'), ['23E'])).toBe(false);
    expect(isExcluded(coach, [])).toBe(false);
    // Taken off the list, the airport coach can still be left out by its code.
    expect(isExcluded(coach, ['FB50'])).toBe(true);
  });

  it('decides whether the airport coaches are fetched at all', () => {
    expect(wantsAirportCoach(DEFAULT_EXCLUDED)).toBe(false);
    expect(wantsAirportCoach(['23E'])).toBe(true);
    expect(wantsAirportCoach([])).toBe(true);
  });

  it('is gone from a network, variants and line both, and the rest is as it was', () => {
    const without = withoutLines(network, ['Flybussen', '23E']);
    expect(without.lines).toEqual(['FB59', 'R40']);
    expect(without.patterns).toEqual([train, skyssCoach]);
    expect(without).toMatchObject({ builtAt: network.builtAt, stops: network.stops, fastestSeconds: network.fastestSeconds });
    // The network itself is not changed.
    expect(network.patterns).toHaveLength(5);
  });

  it('leaves a network that has none of the lines as the same network', () => {
    expect(withoutLines(network, ['410'])).toBe(network);
    expect(withoutLines(network, [])).toBe(network);
  });
});

describe('the list a network was built with', () => {
  it('is the airport coach for a network from before there was a list', () => {
    expect(excludedOf({})).toEqual(['Flybussen']);
    expect(isBuiltWith({}, ['Flybussen'])).toBe(true);
    expect(isBuiltWith({}, [])).toBe(false);
  });

  it('is another list when a line is put on or taken off, whatever the order', () => {
    expect(isBuiltWith({ excluded: ['Flybussen', '23E'] }, ['23E', 'Flybussen'])).toBe(true);
    expect(isBuiltWith({ excluded: ['Flybussen'] }, ['Flybussen', '23E'])).toBe(false);
    expect(isBuiltWith({ excluded: ['Flybussen', '23E'] }, ['Flybussen'])).toBe(false);
    expect(isBuiltWith({ excluded: [] }, [])).toBe(true);
  });
});

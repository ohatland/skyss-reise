import { setLogSinks, type LogProperties } from '@/logging/logger';
import { accessOf, areaAround, buildNetwork, resolveStop, sortLines, withRunTimes } from '@/network/build';
import { toLineNetwork, toPassings, toSampleJourneys } from '@/network/entur';
import { walkSeconds, metresBetween } from '@/network/geometry';
import type { NetworkStop } from '@/network/types';

beforeEach(() => setLogSinks([]));

const place = (id: string, latitude: number, longitude = 5.2) => ({ stopPlace: { id, latitude, longitude } });

describe('toLineNetwork', () => {
  it('lists the variants with their stop places in order, and where the stop places are', () => {
    const found = toLineNetwork({
      lines: [
        {
          id: 'SKY:Line:410',
          publicCode: '410',
          transportMode: 'bus',
          journeyPatterns: [
            // Two platforms of one stop place in a row are one stop. One without a place on the map is left out.
            { id: 'p1', quays: [place('a', 60.4), place('a', 60.4), { stopPlace: { id: 'x', latitude: null, longitude: null } }, place('b', 60.3), null] },
            { id: 'p2', quays: [place('a', 60.4)] },
          ],
        },
        { id: 'SKY:Line:none', publicCode: null, transportMode: 'bus', journeyPatterns: [{ id: 'p3', quays: [place('a', 60.4), place('b', 60.3)] }] },
        null,
      ],
    });
    expect(found.patterns).toEqual([{ id: 'p1', line: '410', lineId: 'SKY:Line:410', mode: 'bus', stops: ['a', 'b'] }]);
    expect(found.points.get('b')).toEqual({ latitude: 60.3, longitude: 5.2 });
  });
});

describe('toSampleJourneys', () => {
  it('takes the journey in the middle of the day for each variant that runs', () => {
    const samples = toSampleJourneys({
      lines: [
        {
          journeyPatterns: [
            { id: 'p1', serviceJourneysForDate: [{ id: 'early' }, { id: 'midday' }, { id: 'late' }] },
            { id: 'p2', serviceJourneysForDate: [] },
            { id: 'p3', serviceJourneysForDate: null },
          ],
        },
      ],
    });
    expect([...samples]).toEqual([['p1', 'midday']]);
  });
});

describe('toPassings', () => {
  it('counts the seconds from midnight of the service date, past midnight too', () => {
    expect(
      toPassings([
        { quay: { stopPlace: { id: 'a' } }, arrival: { time: '23:58:00', dayOffset: 0 }, departure: { time: '23:59:30', dayOffset: 0 } },
        { quay: { stopPlace: { id: 'b' } }, arrival: { time: '00:10:00', dayOffset: 1 }, departure: null },
        { quay: null, arrival: { time: '00:20:00', dayOffset: 1 }, departure: null },
      ]),
    ).toEqual([
      { stop: 'a', arrive: 86280, depart: 86370 },
      { stop: 'b', arrive: 87000, depart: 87000 },
    ]);
  });
});

describe('withRunTimes', () => {
  const pattern = { id: 'p', line: '410', lineId: 'SKY:Line:410', mode: 'bus', stops: ['a', 'b', 'c'] };

  it('counts from when the vehicle leaves the first stop, and merges platforms of one stop place', () => {
    const found = withRunTimes(
      pattern,
      [
        { stop: 'a', arrive: 100, depart: 160 },
        { stop: 'b', arrive: 400, depart: 400 },
        { stop: 'b', arrive: 430, depart: 460 },
        { stop: 'unknown', arrive: 500, depart: 500 },
        { stop: 'c', arrive: 760, depart: 760 },
      ],
      new Set(['a', 'b', 'c']),
    );
    expect(found).toMatchObject({ stops: ['a', 'b', 'c'], arrive: [-60, 240, 600], depart: [0, 300, 600] });
  });

  it('is nothing with fewer than two known stops', () => {
    expect(withRunTimes(pattern, [{ stop: 'a', arrive: 0, depart: 0 }], new Set(['a']))).toBeNull();
  });
});

describe('accessOf', () => {
  const stops: NetworkStop[] = [
    { id: 'near', name: 'Near', latitude: 60.284, longitude: 5.2424 },
    { id: 'far', name: 'Far', latitude: 60.4, longitude: 5.2 },
  ];

  it('is the stop itself for a place that is a stop', () => {
    expect(accessOf({ id: 'home', name: 'Hjem', stopPlaceId: 'far' }, stops, 2000)).toEqual({ far: 0 });
  });

  it('is every stop within walking distance of an address, with the walk', () => {
    const work = { id: 'work', name: 'Jobb', coordinates: { latitude: 60.283, longitude: 5.2424 } };
    expect(accessOf(work, stops, 2000)).toEqual({ near: walkSeconds(metresBetween(work.coordinates, stops[0])) });
  });
});

describe('areaAround', () => {
  it('holds the points with a margin', () => {
    const area = areaAround([{ latitude: 60.42, longitude: 5.2 }, { latitude: 60.28, longitude: 5.24 }]);
    expect(area.south).toBeCloseTo(60.22);
    expect(area.north).toBeCloseTo(60.48);
    expect(area.west).toBeCloseTo(4.99);
    expect(area.east).toBeCloseTo(5.45);
  });
});

describe('buildNetwork', () => {
  it('builds the network from what Entur answers, and keeps the lines that lead between home and work', async () => {
    const asked: string[] = [];
    const answers: Record<string, unknown> = {
      NetworkLines: {
        lines: [
          { id: 'SKY:Line:1', publicCode: '410', transportMode: 'bus', journeyPatterns: [{ id: 'p1', quays: [place('home', 60.42), place('mid', 60.35), place('work', 60.283, 5.2424)] }] },
          { id: 'SKY:Line:2', publicCode: '9', transportMode: 'bus', journeyPatterns: [{ id: 'p2', quays: [place('mid', 60.35), place('away', 60.47)] }] },
        ],
      },
      NetworkJourneys: { lines: [{ journeyPatterns: [{ id: 'p1', serviceJourneysForDate: [{ id: 'j1' }] }, { id: 'p2', serviceJourneysForDate: [{ id: 'j2' }] }] }] },
      NetworkPassings: {
        j0: { passingTimes: [['home', '07:00:00'], ['mid', '07:10:00'], ['work', '07:30:00']].map(([id, time]) => ({ quay: { stopPlace: { id } }, arrival: { time, dayOffset: 0 }, departure: { time, dayOffset: 0 } })) },
        j1: { passingTimes: [['mid', '08:00:00'], ['away', '08:20:00']].map(([id, time]) => ({ quay: { stopPlace: { id } }, arrival: { time, dayOffset: 0 }, departure: { time, dayOffset: 0 } })) },
      },
      StopLocations: { stopPlaces: [{ id: 'home', name: 'Hjemme', latitude: 60.42, longitude: 5.2 }, { id: 'mid', name: 'Midt', latitude: 60.35, longitude: 5.2 }, { id: 'work', name: 'Jobben', latitude: 60.283, longitude: 5.2424 }] },
    };
    const fetchImpl = (async (_url: string, init: { body: string }) => {
      const operation = /query (\w+)/.exec(JSON.parse(init.body).query)![1];
      asked.push(operation);
      return { ok: true, status: 200, json: async () => ({ data: answers[operation] }) };
    }) as unknown as typeof fetch;

    const network = await buildNetwork({
      entur: { fetchImpl },
      now: new Date('2026-11-28T12:00:00+01:00'),
      places: { home: { id: 'home', name: 'Hjem', stopPlaceId: 'home' }, work: { id: 'work', name: 'Jobb', coordinates: { latitude: 60.283, longitude: 5.2424 } } },
    });

    expect(asked).toEqual(['NetworkLines', 'NetworkJourneys', 'NetworkPassings', 'StopLocations']);
    expect(network.date).toBe('2026-11-30');
    expect(network.lines).toEqual(['410']);
    expect(network.patterns.map((pattern) => pattern.id)).toEqual(['p1']);
    expect(network.stops.map((stop) => stop.name)).toEqual(['Hjemme', 'Midt', 'Jobben']);
    // Thirty minutes on the 410, which stops at the door. No line leads back, so there is no way from work.
    expect(network.fastestSeconds).toEqual({ toWork: 1800, fromWork: null });
  });

  it('keeps the places of a one-off trip with the network, and logs nothing about it', async () => {
    const events: { name: string; properties: LogProperties }[] = [];
    setLogSinks([{ event: (name, properties) => events.push({ name, properties }), error: jest.fn() }]);
    const passing = (id: string, time: string) => ({ quay: { stopPlace: { id } }, arrival: { time, dayOffset: 0 }, departure: { time, dayOffset: 0 } });
    const answers: Record<string, unknown> = {
      NetworkLines: { lines: [{ id: 'SKY:Line:1', publicCode: '3', transportMode: 'bus', journeyPatterns: [{ id: 'p1', quays: [place('a', 60.42), place('b', 60.35)] }] }] },
      NetworkJourneys: { lines: [{ journeyPatterns: [{ id: 'p1', serviceJourneysForDate: [{ id: 'j1' }] }] }] },
      NetworkPassings: { j0: { passingTimes: [passing('a', '07:00:00'), passing('b', '07:10:00')] } },
      StopLocations: { stopPlaces: [{ id: 'a', name: 'Terminalen', latitude: 60.42, longitude: 5.2 }, { id: 'b', name: 'Torget', latitude: 60.35, longitude: 5.2 }] },
    };
    const fetchImpl = (async (_url: string, init: { body: string }) => ({
      ok: true,
      status: 200,
      json: async () => ({ data: answers[/query (\w+)/.exec(JSON.parse(init.body).query)![1]] }),
    })) as unknown as typeof fetch;
    const from = { id: 'parent', name: 'Terminalen', stopPlaceId: 'parent', coordinates: { latitude: 60.42, longitude: 5.2 } };
    const to = { id: '42', name: 'Torget 1', coordinates: { latitude: 60.351, longitude: 5.2 } };

    const network = await buildNetwork({ entur: { fetchImpl }, now: new Date('2026-11-28T12:00:00+01:00'), ends: { from, to }, silent: true });

    expect(network.ends).toEqual({ from: { ...from, stopPlaceIds: ['a'] }, to });
    expect(network.lines).toEqual(['3']);
    expect(network.fastestSeconds.toWork).toBeCloseTo(600 + walkSeconds(metresBetween(to.coordinates, { latitude: 60.35, longitude: 5.2 })));
    expect([...new Set(events.map((event) => event.name))]).toEqual(['entur_call']);
    expect(JSON.stringify(events)).not.toMatch(/Terminalen|Torget/);
  });
});

describe('resolveStop', () => {
  const coordinates = { latitude: 60.388, longitude: 5.334 };
  const points = new Map([
    ['tram', { latitude: 60.389, longitude: 5.334 }],
    ['bus', { latitude: 60.387, longitude: 5.334 }],
    ['other', { latitude: 60.388, longitude: 5.335 }],
    ['namesake', { latitude: 60.5, longitude: 5.334 }],
  ]);
  const names: Record<string, string> = { tram: 'Terminalen', bus: 'Terminalen', other: 'Kaien', namesake: 'Terminalen' };
  const fetchImpl = (async (_url: string, init: { body: string }) => ({
    ok: true,
    status: 200,
    json: async () => ({ data: { stopPlaces: JSON.parse(init.body).variables.ids.map((id: string) => ({ id, name: names[id], ...points.get(id) })) } }),
  })) as unknown as typeof fetch;
  const resolve = (id: string, name: string) => resolveStop({ id, name, stopPlaceId: id, coordinates }, points, { fetchImpl });

  it('is every stop place near it with its name, also where no line calls at the stop itself', async () => {
    expect((await resolve('parent', 'Terminalen')).stopPlaceIds).toEqual(['tram', 'bus']);
    expect((await resolve('bus', 'Terminalen')).stopPlaceIds).toEqual(['bus', 'tram']);
  });

  it('takes a stop none of the lines call at as an address', async () => {
    const found = await resolve('gone', 'Nedlagt');
    expect(found).toEqual({ id: 'gone', name: 'Nedlagt', coordinates });
    expect(accessOf(found, [{ id: 'bus', name: 'Terminalen', latitude: 60.387, longitude: 5.334 }], 2000)).toHaveProperty('bus');
  });

  it('leaves an address and a stop of the commutes as they are', async () => {
    const address = { id: '1', name: 'Torget 1', coordinates };
    const home = { id: 'home', name: 'Hjem', stopPlaceId: 'bus' };
    expect(await resolveStop(address, points)).toBe(address);
    expect(await resolveStop(home, points)).toBe(home);
  });
});

describe('sortLines', () => {
  it('sorts line codes numerically, with letter suffixes after the plain number', () => {
    expect(sortLines(['400', '23E', '50E', '23', '1', '410', '23'])).toEqual(['1', '23', '23E', '50E', '400', '410']);
  });

  describe('with the list of lines the traveller never wants', () => {
    const passing = (id: string, time: string) => ({ quay: { stopPlace: { id } }, arrival: { time, dayOffset: 0 }, departure: { time, dayOffset: 0 } });
    const line = (id: string, publicCode: string, pattern: string) => ({ id, publicCode, transportMode: 'bus', journeyPatterns: [{ id: pattern, quays: [place('a', 60.42), place('b', 60.35)] }] });
    const from = { id: 'a', name: 'Terminalen', stopPlaceId: 'a', coordinates: { latitude: 60.42, longitude: 5.2 } };
    const to = { id: 'b', name: 'Torget', stopPlaceId: 'b', coordinates: { latitude: 60.35, longitude: 5.2 } };
    /** Entur with two bus lines of the ticket, and two airport coaches: one private, one Skyss runs. */
    const entur = () => {
      const asked: { operation: string; variables: Record<string, unknown> }[] = [];
      const patterns = ['p3', 'p4', 'pc', 'ps'];
      const answers: Record<string, unknown> = {
        NetworkLines: { lines: [line('SKY:Line:3', '3', 'p3'), line('SKY:Line:4', '4', 'p4'), line('SKY:Line:FB59', 'FB59', 'ps')] },
        NetworkNamedLines: { lines: [line('NWY:Line:x', 'FB50', 'pc'), line('SKY:Line:FB59', 'FB59', 'ps')] },
        NetworkJourneys: { lines: [{ journeyPatterns: patterns.map((id) => ({ id, serviceJourneysForDate: [{ id: `j-${id}` }] })) }] },
        StopLocations: { stopPlaces: [{ id: 'a', name: 'Terminalen', latitude: 60.42, longitude: 5.2 }, { id: 'b', name: 'Torget', latitude: 60.35, longitude: 5.2 }] },
      };
      const fetchImpl = (async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as { query: string; variables: Record<string, unknown> };
        const operation = /query (\w+)/.exec(body.query)![1];
        asked.push({ operation, variables: body.variables });
        // Every journey takes ten minutes, whichever is asked for.
        const data = operation === 'NetworkPassings' ? Object.fromEntries([...body.query.matchAll(/(j\d+): serviceJourney/g)].map((match) => [match[1], { passingTimes: [passing('a', '07:00:00'), passing('b', '07:10:00')] }])) : answers[operation];
        return { ok: true, status: 200, json: async () => ({ data }) };
      }) as unknown as typeof fetch;
      return { asked, fetchImpl };
    };
    const now = new Date('2026-11-28T12:00:00+01:00');

    it('leaves the airport coach out without asking for it, as before there was a list', async () => {
      const { asked, fetchImpl } = entur();
      const network = await buildNetwork({ entur: { fetchImpl }, now, ends: { from, to } });
      expect(asked.map((one) => one.operation)).not.toContain('NetworkNamedLines');
      // The airport coach Skyss runs is covered by the ticket, and is a line as any other.
      expect(network.lines).toEqual(['3', '4', 'FB59']);
      expect(network.excluded).toEqual(['Flybussen']);
    });

    it('fetches the airport coaches when the traveller has taken them off the list, each line once', async () => {
      const { asked, fetchImpl } = entur();
      const network = await buildNetwork({ entur: { fetchImpl }, now, ends: { from, to }, excluded: [] });
      expect(asked.find((one) => one.operation === 'NetworkNamedLines')?.variables).toEqual({ name: 'Flybuss' });
      expect(network.lines).toEqual(['3', '4', 'FB50', 'FB59']);
      expect(network.patterns.map((pattern) => pattern.id).sort()).toEqual(['p3', 'p4', 'pc', 'ps']);
      expect(network.excluded).toEqual([]);
    });

    it('leaves out a line that is on the list, before the lines that lead through are chosen', async () => {
      const { fetchImpl } = entur();
      const network = await buildNetwork({ entur: { fetchImpl }, now, ends: { from, to }, excluded: ['Flybussen', '4', 'FB59'] });
      expect(network.lines).toEqual(['3']);
      expect(network.excluded).toEqual(['Flybussen', '4', 'FB59']);
    });

    it('logs of a saved trip how much was built and how long it took, and neither its places nor its lines', async () => {
      const events: { name: string; properties: LogProperties }[] = [];
      setLogSinks([{ event: (name, properties) => events.push({ name, properties }), error: jest.fn() }]);
      const { fetchImpl } = entur();
      await buildNetwork({ entur: { fetchImpl }, now, ends: { from, to } });
      const built = events.find((event) => event.name === 'network_built')!;
      expect(Object.keys(built.properties).sort()).toEqual(['candidates', 'fastestFromWork', 'fastestToWork', 'lines', 'ms', 'patterns', 'stops']);
      expect(built.properties).toMatchObject({ lines: 3, patterns: 3, stops: 2, fastestToWork: 600 });
      expect(JSON.stringify(events)).not.toMatch(/Terminalen|Torget|FB59|60\.42/);
    });
  });
});

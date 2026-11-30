import { at } from '@/entur/__fixtures__/calls';
import type { JourneyCall } from '@/entur/journey';
import { boardingAlong, fetchBoardingAlong, fetchBoardingFromVehicle, stopsComeTo, vehiclesAt, type Been } from '@/network/along';
import { indexTimetable } from '@/network/search';
import type { TimetableTrip } from '@/network/timetable';
import { setLogSinks } from '@/logging/logger';
import type { Network, NetworkStop } from '@/network/types';

beforeEach(() => setLogSinks([]));

const DAY = '2026-11-16';
const OWN = { serviceJourneyId: 'own', date: DAY };
// Along the 410: home, the bridge, Frieda Fasmer by the main road with a stop of another name beside it, and town. Work lies elsewhere.
const stops: NetworkStop[] = [
  { id: 'home', name: 'Krokåsskiftet', latitude: 60, longitude: 5 },
  { id: 'bridge', name: 'Brøstaneset', latitude: 60.02, longitude: 5 },
  { id: 'main', name: 'Frieda Fasmer rv. 555', latitude: 60.04, longitude: 5 },
  { id: 'beside', name: 'Frieda Fasmer', latitude: 60.04, longitude: 5.002 },
  { id: 'town', name: 'Bergen busstasjon', latitude: 60.06, longitude: 5 },
  { id: 'west', name: 'Ågotnes', latitude: 60.08, longitude: 5 },
  { id: 'work', name: 'Grana', latitude: 60.1, longitude: 5 },
];
const sec = (clock: string) => {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};
const run = (id: string, line: string, calls: [string, string][], more: Partial<TimetableTrip> = {}): TimetableTrip => ({
  line,
  mode: 'bus',
  journeyId: id,
  stops: calls.map(([stop]) => stops.findIndex((one) => one.id === stop)),
  times: calls.map(([, clock]) => sec(clock)),
  ...more,
});
const the410 = run('own', '410', [['home', '07:25'], ['bridge', '07:32'], ['main', '07:38'], ['town', '07:53']]);
const toWork = (id: string, line: string, from: string, departs: string) => run(id, line, [[from, departs], ['work', '08:30']]);
const been: Been[] = [
  { stopId: 'bridge', at: at('07:32') },
  { stopId: 'main', at: at('07:38') },
];
const listed = (trips: TimetableTrip[], now: string, where: Been[] = been) =>
  boardingAlong(indexTimetable({ date: DAY, stops: stops.map((one) => one.id), trips: [the410, ...trips] }, stops, 300), new Map([[6, 0]]), where, new Date(at(now)), OWN).map(
    (place) => [place.name, ...place.stops.map((one) => `${one.stop.name}: ${one.choices.map((choice) => `${choice.line}${choice.passed ? ' passert' : ''}`).join(', ')}`)],
  );

describe('boardingAlong', () => {
  it('lists a vehicle that has left a stop within a walk of one the traveller came to', () => {
    expect(listed([toWork('a', '24', 'beside', '07:44')], '07:46')).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer: 24 passert']]);
  });

  it('has the last place first, and at it the stop the fewest lines call at', () => {
    const trips = [toWork('a', '24', 'beside', '07:44'), toWork('b', '40', 'main', '07:42'), toWork('c', '400', 'main', '07:49'), toWork('d', '407', 'bridge', '07:45')];
    expect(listed(trips, '07:46')).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer: 24 passert', 'Frieda Fasmer rv. 555: 40 passert, 400'], ['Brøstaneset', 'Brøstaneset: 407 passert']]);
  });

  it('lists what left after the traveller was there, with a minute to spare for the forecast', () => {
    const trips = [toWork('before', '1', 'main', '07:36:59'), toWork('just', '2', 'main', '07:37')];
    expect(listed(trips, '07:46')).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer rv. 555: 2 passert']]);
  });

  it('lists from half an hour ago to a quarter of an hour ahead', () => {
    const trips = [toWork('old', '1', 'main', '07:39'), toWork('kept', '2', 'main', '07:40'), toWork('soon', '3', 'main', '08:25'), toWork('beyond', '4', 'main', '08:25:01')];
    expect(listed(trips, '08:10')).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer rv. 555: 2 passert, 3']]);
  });

  it('leaves out the vehicle the traveller was on, and the same departure listed twice', () => {
    const twin = { ...the410, journeyId: 'twin' };
    expect(listed([twin, run('on', '50E', [['town', '08:00'], ['work', '08:20']])], '07:46', [{ stopId: 'main', at: at('07:38') }])).toEqual([]);
  });

  it('leaves out one that leads nowhere, has come to its last stop, or leads on only by going back', () => {
    const nowhere = run('nowhere', '45', [['main', '07:42'], ['west', '07:55']]);
    const arrived = run('arrived', '46', [['main', '07:39'], ['work', '07:45']]);
    expect(listed([nowhere, arrived], '07:46')).toEqual([]);
    // Back from the west past the stop, where the traveller could have waited for it.
    const west = run('west', '460', [['main', '07:42'], ['west', '07:50']]);
    const back = run('back', '450', [['west', '07:52'], ['main', '08:02'], ['work', '08:30']]);
    expect(listed([west, back], '07:46')).toEqual([]);
    expect(listed([west, run('on', '451', [['west', '07:52'], ['work', '08:30']])], '07:46')).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer rv. 555: 460 passert']]);
  });

  it('keeps one whose way on only passes near the stop it left', () => {
    // The change is made at the stop beside, and goes on past the main road: not back past where it was boarded.
    const town = run('a', '4', [['beside', '07:42'], ['town', '07:50']]);
    const on = run('b', '5', [['town', '07:52'], ['main', '07:58'], ['work', '08:30']]);
    expect(listed([town, on], '07:46', [{ stopId: 'main', at: at('07:38') }])).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer: 4 passert', 'Frieda Fasmer rv. 555: 5']]);
  });

  it('reads a run that calls twice at a stop from the call it is boarded at', () => {
    // It has called at the main road on its way to town, and goes to work from its second call there.
    const loop = run('loop', '449', [['town', '07:30'], ['main', '07:39'], ['west', '07:45'], ['town', '08:00'], ['work', '08:30']]);
    const west = run('a', '46', [['main', '07:42'], ['town', '07:55']]);
    expect(listed([loop, west], '07:46', [{ stopId: 'main', at: at('07:38') }])).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer rv. 555: 449 passert, 46 passert']]);
  });

  it('has a stop within a walk of two places at both, and one place for two stops with one name', () => {
    const trips = [toWork('a', '24', 'beside', '07:44')];
    expect(listed(trips, '07:46', [{ stopId: 'beside', at: at('07:37') }, { stopId: 'main', at: at('07:38') }])).toEqual([
      ['Frieda Fasmer rv. 555', 'Frieda Fasmer: 24 passert'],
      ['Frieda Fasmer', 'Frieda Fasmer: 24 passert'],
    ]);
    expect(listed(trips, '07:46', [{ stopId: 'main', at: at('07:38') }, { stopId: 'main', at: at('07:45') }])).toEqual([['Frieda Fasmer rv. 555', 'Frieda Fasmer: 24 passert']]);
  });

  it('asks about those that left up to a quarter of an hour too early by the timetable too', () => {
    const trips = [the410, toWork('late', '1', 'main', '07:23'), toWork('gone', '2', 'main', '07:21:59'), toWork('a', '24', 'beside', '07:44')];
    const index = indexTimetable({ date: DAY, stops: stops.map((one) => one.id), trips }, stops, 300);
    expect(vehiclesAt(index, been, 'main', new Date(at('07:46')), OWN).map((one) => one.line)).toEqual(['1', '24']);
    expect(vehiclesAt(index, been, 'elsewhere', new Date(at('07:46')), OWN)).toEqual([]);
  });

  it('counts the way on from where the vehicle is now, and not from where it has been', () => {
    // The only change is at the bridge, which the vehicle has left.
    const gone = run('gone', '44', [['main', '07:39'], ['bridge', '07:43'], ['west', '08:30']]);
    const change = run('change', '47', [['bridge', '07:45'], ['work', '08:10']]);
    expect(listed([gone, change], '07:46', [{ stopId: 'main', at: at('07:38') }])).toEqual([]);
  });

  it('lists nothing without a stop the traveller came to, or for one that is not in the network', () => {
    expect(listed([toWork('a', '24', 'beside', '07:44')], '07:46', [])).toEqual([]);
    expect(listed([toWork('a', '24', 'beside', '07:44')], '07:46', [{ stopId: 'elsewhere', at: at('07:38') }])).toEqual([]);
  });
});

describe('stopsComeTo', () => {
  const call = (position: number, stopPlaceId: string, clock: string, more: Partial<JourneyCall> = {}) =>
    ({
      position,
      stopPlaceId,
      stopName: stopPlaceId,
      serviceJourneyId: 'own',
      date: DAY,
      aimedArrival: at(clock),
      expectedArrival: at(clock),
      aimedDeparture: at(clock),
      expectedDeparture: at(clock),
      actualArrival: null,
      actualDeparture: null,
      cancelled: false,
      forAlighting: true,
      ...more,
    }) as JourneyCall;
  const left = (clock: string) => ({ actualArrival: at(clock), actualDeparture: at(clock) });
  const come = (journey: JourneyCall[], now: string) => stopsComeTo(journey, { serviceJourneyId: 'own', date: DAY, boardedAt: 'home' }, new Date(at(now))).map((one) => one.stopId);

  it('gives the stops after the one boarded at that the vehicle has come to or is about to, the last one last', () => {
    const journey = [call(1, 'before', '07:20', left('07:20')), call(2, 'home', '07:25', left('07:25')), call(3, 'bridge', '07:32', left('07:33')), call(4, 'main', '07:38'), call(5, 'town', '07:53')];
    expect(come(journey, '07:36')).toEqual(['bridge']);
    expect(come(journey, '07:37')).toEqual(['bridge', 'main']);
    expect(stopsComeTo(journey, { serviceJourneyId: 'own', date: DAY, boardedAt: 'home' }, new Date(at('07:38')), 'main')).toEqual([
      { stopId: 'bridge', at: at('07:33'), told: false },
      { stopId: 'main', at: at('07:38'), told: true },
    ]);
  });

  it('leaves out a stop that is cancelled or where no one gets off', () => {
    const journey = [call(1, 'home', '07:25', left('07:25')), call(2, 'bridge', '07:32', { ...left('07:32'), forAlighting: false }), call(3, 'main', '07:38', { cancelled: true }), call(4, 'town', '07:40', left('07:40'))];
    expect(come(journey, '07:41')).toEqual(['town']);
  });

  it('gives none for a journey Entur does not know', () => {
    expect(come([], '07:41')).toEqual([]);
  });
});

describe('against Entur', () => {
  // A network of its own for each test: the timetable is kept by when the network was built.
  let built = 0;
  const network = (): Network =>
    ({
      builtAt: `along ${built++}`,
      stops,
      patterns: [{ lineId: 'line' }],
      limits: { transferWalkMetres: 300, addressWalkMetres: 100 },
      ends: { from: { id: 'h', name: 'Hjemme', stopPlaceId: 'home' }, to: { id: 'w', name: 'Jobben', stopPlaceId: 'work' } },
    }) as unknown as Network;
  const clock = (seconds: number) => `${DAY}T${new Date(seconds * 1000).toISOString().slice(11, 19)}+01:00`;

  /** Entur with these runs, and these delays in seconds. Tells which vehicles it was asked about, by service date. */
  const entur = (runs: TimetableTrip[], delays: Record<string, number> = {}, other: Record<string, TimetableTrip[]> = {}) => {
    const asked: string[] = [];
    const fetchImpl = (async (_url: string, init: { body: string }) => {
      const { query, variables } = JSON.parse(init.body);
      const of = (date: string) => (date === DAY ? runs : (other[date] ?? []));
      let data: unknown;
      if (query.includes('NetworkTimetable')) {
        data = {
          lines: of(variables.date).map((one) => ({
            publicCode: one.line,
            transportMode: 'bus',
            journeyPatterns: [
              {
                quays: one.stops.map((stop) => ({ stopPlace: { id: stops[stop].id } })),
                serviceJourneysForDate: [
                  { id: one.journeyId, passingTimes: one.times.map((time) => ({ departure: { time: new Date((time % 86400) * 1000).toISOString().slice(11, 19), dayOffset: Math.floor(time / 86400) } })) },
                ],
              },
            ],
          })),
        };
      } else if (query.includes('NetworkExpected')) {
        data = Object.fromEntries(
          [...query.matchAll(/(j\d+): serviceJourney\(id: "([^"]+)"\)/g)].map(([, key, id]) => {
            asked.push(variables.date === DAY ? id : `${id} ${variables.date}`);
            const one = of(variables.date).find((trip) => trip.journeyId === id)!;
            const calls = one.times.map((time, i) => ({
              quay: { publicCode: null, stopPlace: { id: stops[one.stops[i]].id } },
              aimedDepartureTime: clock(time),
              expectedDepartureTime: clock(time + (delays[id] ?? 0)),
              actualDepartureTime: null,
              cancellation: false,
            }));
            return [key, { estimatedCalls: calls }];
          }),
        );
      } else {
        data = {
          serviceJourney: {
            id: 'own',
            line: { publicCode: '410', transportMode: 'bus' },
            estimatedCalls: the410.times.map((time, i) => ({
              aimedArrivalTime: clock(time),
              expectedArrivalTime: clock(time),
              actualArrivalTime: null,
              aimedDepartureTime: clock(time),
              expectedDepartureTime: clock(time),
              actualDepartureTime: null,
              realtime: false,
              cancellation: false,
              predictionInaccurate: false,
              forBoarding: true,
              forAlighting: true,
              stopPositionInPattern: i,
              empiricalDelay: null,
              quay: { id: `${i}`, publicCode: null, name: '', stopPlace: { id: stops[the410.stops[i]].id, name: stops[the410.stops[i]].name } },
              destinationDisplay: null,
            })),
          },
        };
      }
      return { ok: true, status: 200, json: async () => ({ data }) };
    }) as unknown as typeof fetch;
    return { asked, options: { entur: { fetchImpl } } };
  };
  const lines = (places: { name: string; stops: { choices: { line: string; passed: boolean }[] }[] }[]) =>
    places.map((place) => `${place.name}: ${place.stops.flatMap((one) => one.choices.map((choice) => `${choice.line}${choice.passed ? ' passert' : ''}`)).join(', ')}`);
  const runs = [the410, toWork('a24', '24', 'beside', '07:44'), toWork('a407', '407', 'bridge', '07:45'), toWork('a51', '51', 'town', '07:56')];

  it('lists from the vehicle the traveller was on, and asks about the last place', async () => {
    const { asked, options } = entur(runs);
    const places = await fetchBoardingFromVehicle(network(), 'out', { ...OWN, boardedAt: 'home' }, null, new Date(at('07:55')), options);
    expect(lines(places)).toEqual(['Bergen busstasjon: 51', 'Frieda Fasmer rv. 555: 24 passert', 'Brøstaneset: 407 passert']);
    expect(asked).toEqual(['a51']);
  });

  it('asks about the place the plan told the traveller to change at, and about the one they picked before that', async () => {
    const told = entur(runs);
    const places = await fetchBoardingFromVehicle(network(), 'out', { ...OWN, boardedAt: 'home' }, 'main', new Date(at('07:55')), told.options);
    expect(places.map((place) => place.told)).toEqual([false, true, false]);
    expect(told.asked).toEqual(['a24']);
    const picked = entur(runs);
    await fetchBoardingFromVehicle(network(), 'out', { ...OWN, boardedAt: 'home' }, 'main', new Date(at('07:55')), { ...picked.options, picked: 'bridge' });
    expect(picked.asked).toEqual(['a407']);
  });

  it('asks about the place that is shown where the likely one has nothing to list', async () => {
    const { asked, options } = entur([the410, toWork('a24', '24', 'beside', '07:44')]);
    const places = await fetchBoardingFromVehicle(network(), 'out', { ...OWN, boardedAt: 'home' }, null, new Date(at('07:55')), options);
    expect(lines(places)).toEqual(['Frieda Fasmer rv. 555: 24 passert']);
    expect(asked).toEqual(['a24']);
  });

  it('lists one that is late though it left too early by the timetable, by its forecast', async () => {
    const { options } = entur([the410, toWork('late', '40', 'main', '07:30')], { late: 600 });
    expect(lines(await fetchBoardingAlong(network(), 'out', been, DAY, new Date(at('07:46')), { ...options, own: OWN }))).toEqual(['Frieda Fasmer rv. 555: 40 passert']);
  });

  it('lists the runs of the next service date after midnight, and asks about them by it', async () => {
    const night = run('n', '24N', [['beside', '00:10'], ['work', '00:40']]);
    const { asked, options } = entur([the410], {}, { '2026-11-17': [night] });
    const places = await fetchBoardingAlong(network(), 'out', [{ stopId: 'main', at: '2026-11-17T00:05:00+01:00' }], DAY, new Date('2026-11-17T00:12:00+01:00'), { ...options, own: OWN });
    expect(lines(places)).toEqual(['Frieda Fasmer rv. 555: 24N passert']);
    expect(places[0].stops[0].choices[0]).toMatchObject({ serviceJourneyId: 'n', date: '2026-11-17' });
    expect(asked).toEqual(['n 2026-11-17']);
  });

  it('asks about nothing without a stop the traveller came to', async () => {
    const { asked, options } = entur(runs);
    expect(await fetchBoardingAlong(network(), 'out', [], DAY, new Date(at('07:46')), options)).toEqual([]);
    expect(asked).toEqual([]);
  });
});

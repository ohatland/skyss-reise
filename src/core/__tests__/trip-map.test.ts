import {
  decodePolyline,
  legLines,
  missingVehiclesText,
  rideToBoard,
  rideVehicleText,
  rowsOnMap,
  sectionBetween,
  straightBetween,
  tripHeading,
  tripRoute,
  vehiclesOfTrip,
  type StopSection,
} from '@/core/trip-map';
import type { PlannedTrip, RideRow, TripRow } from '@/core/trips';
import type { VehiclePosition } from '@/entur/vehicles';
import type { Network } from '@/network/types';

const work = { id: 'place:work', name: 'Jobb' };
const stops = {
  a: { id: 'stop:a', name: 'Aen', latitude: 60.1, longitude: 5.1 },
  b: { id: 'stop:b', name: 'Ben', latitude: 60.2, longitude: 5.2 },
  c: { id: 'stop:c', name: 'Cen', latitude: 60.3, longitude: 5.3 },
  d: { id: 'stop:d', name: 'Den', latitude: 60.4, longitude: 5.4 },
  // A few steps from c: where the next vehicle leaves at a change between two stops.
  e: { id: 'stop:e', name: 'Een', latitude: 60.301, longitude: 5.301 },
};
const ref = (stop: { id: string; name: string }) => ({ id: stop.id, name: stop.name });
const at = (stop: { latitude: number; longitude: number }) => ({ latitude: stop.latitude, longitude: stop.longitude });

const network: Pick<Network, 'patterns' | 'stops' | 'ends'> = {
  stops: Object.values(stops),
  patterns: [
    // 50E both ways.
    { id: 'p1', line: '50E', lineId: 'L1', mode: 'bus', stops: ['stop:a', 'stop:b', 'stop:c', 'stop:d'], arrive: [], depart: [] },
    { id: 'p2', line: '50E', lineId: 'L1', mode: 'bus', stops: ['stop:d', 'stop:c', 'stop:b', 'stop:a'], arrive: [], depart: [] },
    { id: 'p3', line: '410', lineId: 'L2', mode: 'bus', stops: ['stop:a', 'stop:c'], arrive: [], depart: [] },
  ],
};

function ride(line: string, from = stops.a, to = stops.c, overrides: Partial<RideRow> = {}): RideRow {
  const time = { aimed: '2026-11-16T15:09:00Z', expected: '2026-11-16T15:09:00Z', realtime: true };
  return {
    kind: 'ride',
    line,
    mode: 'bus',
    destination: 'Bergen busstasjon',
    serviceJourneyId: `SJ:${line}`,
    date: '2026-11-16',
    from: ref(from),
    fromPlatform: null,
    to: ref(to),
    toPlatform: null,
    departure: time,
    arrival: { ...time, expected: '2026-11-16T15:31:00Z' },
    marking: { kind: 'realtime' },
    started: true,
    precise: false,
    predictionInaccurate: false,
    typicalDelay: { departure: null, arrival: null },
    transfer: null,
    ...overrides,
  };
}

const bus = (line: string, overrides: Partial<VehiclePosition> = {}): VehiclePosition => ({
  vehicleId: `bus-${line}`,
  line,
  destination: 'Bergen busstasjon',
  serviceJourneyId: `SJ:${line}`,
  date: '2026-11-16',
  latitude: 60.15,
  longitude: 5.15,
  bearing: 10,
  delaySeconds: 264,
  updatedAt: '2026-11-16T15:10:00Z',
  ...overrides,
});

const trip = (rows: TripRow[]) => ({ rows }) as PlannedTrip;

describe('decodePolyline', () => {
  it('reads the points of an encoded line', () => {
    // The example of the format's own documentation.
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      { latitude: 38.5, longitude: -120.2 },
      { latitude: 40.7, longitude: -120.95 },
      { latitude: 43.252, longitude: -126.453 },
    ]);
  });

  it('gives nothing for an empty text, and the whole points of one that is cut short', () => {
    expect(decodePolyline('')).toEqual([]);
    expect(decodePolyline('_p~iF~ps|U_ulL')).toEqual([{ latitude: 38.5, longitude: -120.2 }]);
  });
});

describe('the way between where the traveller boards and gets off', () => {
  const mid = (from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) => ({
    latitude: (from.latitude + to.latitude) / 2,
    longitude: (from.longitude + to.longitude) / 2,
  });
  const section = (from: keyof typeof stops, to: keyof typeof stops): StopSection => ({
    from: stops[from].id,
    to: stops[to].id,
    points: [at(stops[from]), mid(stops[from], stops[to]), at(stops[to])],
  });
  const journey = [section('a', 'b'), section('b', 'c'), section('c', 'd')];

  it('is the sections from the one stop to the other, and not the rest of the journey', () => {
    expect(sectionBetween(journey, 'stop:b', 'stop:c')).toEqual(journey[1].points);
    expect(sectionBetween(journey, 'stop:b', 'stop:d')).toEqual([...journey[1].points, ...journey[2].points]);
    expect(sectionBetween(journey, 'stop:a', 'stop:d')).toHaveLength(9);
  });

  it('is nothing when the journey does not call at the two in that order', () => {
    expect(sectionBetween(journey, 'stop:c', 'stop:b')).toBeNull();
    expect(sectionBetween(journey, 'stop:b', 'stop:x')).toBeNull();
    expect(sectionBetween(journey, 'stop:x', 'stop:c')).toBeNull();
    expect(sectionBetween([], 'stop:a', 'stop:b')).toBeNull();
  });

  it('is nothing when a part of the way is missing, so that no line is drawn across the hole', () => {
    const holed = [journey[0], { ...journey[1], points: [] }, journey[2]];
    expect(sectionBetween(holed, 'stop:a', 'stop:d')).toBeNull();
    expect(sectionBetween(holed, 'stop:a', 'stop:b')).toEqual(journey[0].points);
  });

  it('takes the first call at the stop where the traveller gets off after boarding, on a journey that comes back', () => {
    const loop = [section('a', 'b'), section('b', 'a'), section('a', 'c')];
    expect(sectionBetween(loop, 'stop:b', 'stop:c')).toEqual([...loop[1].points, ...loop[2].points]);
  });
});

describe('straight lines between the stops of the route network', () => {
  it('follows the stops of the line between the two', () => {
    expect(straightBetween(network, ride('50E', stops.b, stops.d))).toEqual([at(stops.b), at(stops.c), at(stops.d)]);
  });

  it('takes the variant that runs the right way', () => {
    expect(straightBetween(network, ride('50E', stops.c, stops.a))).toEqual([at(stops.c), at(stops.b), at(stops.a)]);
  });

  it('is one line between the two stops when no variant of the line calls at both', () => {
    expect(straightBetween(network, ride('600', stops.a, stops.d))).toEqual([at(stops.a), at(stops.d)]);
  });

  it('is nothing without a network, or for a stop the network does not know', () => {
    expect(straightBetween(null, ride('50E'))).toEqual([]);
    expect(straightBetween(network, ride('50E', stops.a, { ...stops.d, id: 'stop:x' }))).toEqual([]);
  });
});

describe('the route of a trip', () => {
  const road = [at(stops.a), { latitude: 60.15, longitude: 5.19 }, { latitude: 60.29, longitude: 5.31 }];
  const sections = new Map<string, StopSection[]>([['SJ:50E', [{ from: 'stop:a', to: 'stop:c', points: road }]]]);
  const rows: TripRow[] = [
    { kind: 'walk', position: 'start', from: work, to: ref(stops.a), seconds: 300 },
    ride('50E', stops.a, stops.c),
    { kind: 'walk', position: 'between', from: ref(stops.c), to: ref(stops.e), seconds: 120 },
    ride('410', stops.e, stops.d),
  ];

  it('draws a vehicle along the road where Entur has its way, and falls back to straight lines where it has not', () => {
    const route = tripRoute(rows, network, sections);
    const rides = route.legs.filter((leg) => leg.kind === 'ride');
    expect(rides).toEqual([
      { key: 'SJ:50E|stop:a', kind: 'ride', points: road, road: true },
      { key: 'SJ:410|stop:e', kind: 'ride', points: [at(stops.e), at(stops.d)], road: false },
    ]);
  });

  it('draws every vehicle as straight lines when the way could not be fetched', () => {
    const route = tripRoute(rows, network);
    expect(route.legs.filter((leg) => leg.kind === 'ride').map((leg) => [leg.road, leg.points])).toEqual([
      // 50E calls at Ben on the way; no variant of 410 runs from Een, so that is one line.
      [false, [at(stops.a), at(stops.b), at(stops.c)]],
      [false, [at(stops.e), at(stops.d)]],
    ]);
  });

  it('draws the walks from the address, and between two stops, to where the ways of the vehicles begin and end', () => {
    const route = tripRoute(rows, network, sections);
    expect(route.legs.filter((leg) => leg.kind === 'walk').map((leg) => leg.points)).toEqual([
      // Work is the traveller's own place, which the network does not hold.
      [{ latitude: 60.283051, longitude: 5.242414 }, road[0]],
      [road[2], at(stops.e)],
    ]);
  });

  it('has the stops where the traveller boards, changes and gets off, each on the line of its vehicle', () => {
    expect(tripRoute(rows, network, sections).stops).toEqual([
      { id: 'stop:a', name: 'Aen', ...road[0], role: 'board' },
      { id: 'stop:c', name: 'Cen', ...road[2], role: 'change' },
      { id: 'stop:e', name: 'Een', ...at(stops.e), role: 'change' },
      { id: 'stop:d', name: 'Den', ...at(stops.d), role: 'leave' },
    ]);
  });

  it('names a stop once where two vehicles meet at it, and joins their ways when the platforms lie apart', () => {
    const quay = { latitude: 60.3004, longitude: 5.3 };
    const changed = tripRoute(
      [ride('50E', stops.a, stops.c), ride('410', stops.c, stops.d)],
      network,
      new Map([['SJ:410', [{ from: 'stop:c', to: 'stop:d', points: [quay, at(stops.d)] }]]]),
    );
    expect(changed.stops.map((stop) => [stop.name, stop.role])).toEqual([
      ['Aen', 'board'],
      ['Cen', 'change'],
      ['Den', 'leave'],
    ]);
    expect(changed.legs.filter((leg) => leg.kind === 'walk').map((leg) => leg.points)).toEqual([[at(stops.c), quay]]);
  });

  it('opens around every point: the ways, the walks and the stops', () => {
    const route = tripRoute(rows, network, sections);
    expect(route.points).toContainEqual({ latitude: 60.283051, longitude: 5.242414 });
    expect(route.points).toContainEqual(road[1]);
    expect(route.points).toContainEqual(expect.objectContaining(at(stops.d)));
  });

  it('uses the two places of a one-off trip, which its network holds', () => {
    const ends = { from: { id: 'here', name: 'Min posisjon', coordinates: { latitude: 60.09, longitude: 5.09 } }, to: { id: 'x', name: 'Et sted', coordinates: { latitude: 60.41, longitude: 5.41 } } };
    const route = tripRoute(
      [{ kind: 'walk', position: 'start', from: { id: 'place:here', name: 'Min posisjon' }, to: ref(stops.a), seconds: 60 }, ride('50E', stops.a, stops.d), { kind: 'walk', position: 'end', from: ref(stops.d), to: { id: 'place:x', name: 'Et sted' }, seconds: 60 }],
      { ...network, ends },
    );
    expect(route.legs.filter((leg) => leg.kind === 'walk').map((leg) => leg.points)).toEqual([
      [ends.from.coordinates, at(stops.a)],
      [at(stops.d), ends.to.coordinates],
    ]);
  });

  it('draws nothing, and does not fail, without a network and without the way', () => {
    expect(tripRoute(rows, null)).toEqual({ legs: [], stops: [], points: [] });
  });
});

describe('the vehicles of the trip', () => {
  const rides = [ride('50E'), ride('410')];

  it('are those on the very journeys the trip rides, and no other on the same line', () => {
    const other = bus('50E', { vehicleId: 'bus-other', serviceJourneyId: 'SJ:50E-later' });
    expect(vehiclesOfTrip(rides, [other, bus('3'), bus('410'), bus('50E')]).map((vehicle) => vehicle.vehicleId)).toEqual(['bus-50E', 'bus-410']);
  });

  it('leave out the same journey of another day, and take one that does not say its day', () => {
    expect(vehiclesOfTrip(rides, [bus('50E', { date: '2026-11-15' })])).toEqual([]);
    expect(vehiclesOfTrip(rides, [bus('50E', { date: '' })])).toHaveLength(1);
  });

  it('are none when none reports', () => {
    expect(vehiclesOfTrip(rides, [])).toEqual([]);
  });
});

describe('why a vehicle is not on the map', () => {
  it('says nothing before the first answer, and when every vehicle is there', () => {
    expect(missingVehiclesText([ride('50E')], null)).toBeNull();
    expect(missingVehiclesText([ride('50E')], [bus('50E')])).toBeNull();
  });

  it('tells a vehicle that has not started from one that does not report, and from light rail and boat', () => {
    const rides = [ride('50E'), ride('410', stops.c, stops.d, { started: false }), ride('600', stops.c, stops.d), ride('1', stops.c, stops.d, { mode: 'tram', started: false })];
    expect(missingVehiclesText(rides, [bus('50E')])).toBe('410 har ikke startet ennå. 600 melder ikke posisjon nå. 1 melder aldri posisjon (bybane og båt).');
  });

  it('lists several lines', () => {
    const rides = [ride('50E', stops.a, stops.c, { started: false }), ride('410', stops.c, stops.d, { started: false }), ride('600', stops.c, stops.d, { started: false })];
    expect(missingVehiclesText(rides, [])).toBe('50E, 410 og 600 har ikke startet ennå.');
  });

  it('says the same about one vehicle in the list', () => {
    expect(rideVehicleText(ride('50E'), null)).toBe('');
    expect(rideVehicleText(ride('50E'), [bus('50E')])).toBe('+4 min');
    expect(rideVehicleText(ride('50E'), [bus('50E', { delaySeconds: 10 })])).toBe('i rute');
    expect(rideVehicleText(ride('50E', stops.a, stops.c, { started: false }), [])).toBe('har ikke startet');
    expect(rideVehicleText(ride('50E'), [])).toBe('melder ikke posisjon nå');
    expect(rideVehicleText(ride('490', stops.a, stops.c, { mode: 'water' }), [])).toBe('melder aldri posisjon');
  });
});

describe('what the map shows of a card', () => {
  const rows: TripRow[] = [ride('50E', stops.a, stops.c), { kind: 'walk', position: 'between', from: ref(stops.c), to: ref(stops.e), seconds: 120 }, ride('410', stops.e, stops.d)];

  it('is the whole trip from the front page, with its first vehicle to board', () => {
    const shown = { trip: trip(rows), source: 'front' as const };
    expect(rowsOnMap(shown)).toBe(rows);
    expect(rideToBoard(shown)?.line).toBe('50E');
  });

  it('is what comes after the vehicle the traveller has left, while they wait at a stop', () => {
    const shown = { trip: trip(rows), source: 'waiting' as const };
    expect(rowsOnMap(shown)).toEqual(rows.slice(1));
    expect(rideToBoard(shown)?.line).toBe('410');
  });

  it('has no vehicle to board for a traveller who is on one, or who walks the rest', () => {
    expect(rideToBoard({ trip: trip(rows), source: 'riding' })).toBeNull();
    expect(rideToBoard({ trip: trip([ride('50E'), { kind: 'walk', position: 'end', from: ref(stops.c), to: work, seconds: 300 }]), source: 'waiting' })).toBeNull();
  });

  it('lists the walks and vehicles with their stops and times', () => {
    expect(legLines([{ kind: 'walk', position: 'start', from: work, to: ref(stops.a), seconds: 290 }, ...rows])).toEqual([
      { key: 'walk|0', line: '', text: 'Gå fra jobb til Aen', time: '5 min' },
      { key: 'SJ:50E|stop:a', line: '50E', text: 'Aen → Cen', time: '16:09–16:31' },
      { key: 'walk|2', line: '', text: 'Gå fra Cen til Een', time: '2 min' },
      { key: 'SJ:410|stop:e', line: '410', text: 'Een → Den', time: '16:09–16:31' },
    ]);
  });

  it('is headed by its lines', () => {
    expect(tripHeading(rows)).toBe('50E → 410');
    expect(tripHeading([])).toBe('Til fots');
  });
});

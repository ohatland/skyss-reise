import { formatClock } from '@/core/time';
import { formatMargin } from '@/core/transfer';
import { at, stop } from '@/entur/__fixtures__/calls';
import type { PlannedTrip } from '@/core/trips';
import type { JourneyCall } from '@/entur/journey';
import type { TripTypeId } from '@/model/types';
import { TRIP_TYPES } from '@/model/places';
import { planOnBoardInNetwork } from '@/network/onboard';
import { indexTimetable } from '@/network/search';
import type { TimetableTrip } from '@/network/timetable';
import type { Access, NetworkStop } from '@/network/types';
import { vehicle } from '@/onboard/__fixtures__/vehicle';
import type { OnBoardPlan, PlanMemory } from '@/onboard/follow';
import type { Following } from '@/onboard/vehicle';

const DAY = '2026-11-16';

/** Stops about 1.1 km apart, so that none is within a walk of another. One given as `[name, beside]` lies 110 m from that one. */
function network(names: (string | [string, string])[]): NetworkStop[] {
  const stops: NetworkStop[] = [];
  names.forEach((entry, step) => {
    const [name, beside] = typeof entry === 'string' ? [entry, null] : entry;
    const by = beside ? stops.find((one) => one.name === beside)! : null;
    stops.push({ id: stop(name).id, name, latitude: by ? by.latitude : 60 + step * 0.01, longitude: by ? by.longitude + 0.002 : 5 });
  });
  return stops;
}

/** "16:01:42" in seconds from midnight. Past 24 for a call after midnight of the service date. */
const sec = (clock: string) => {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};

interface World {
  stops: NetworkStop[];
  tripType: TripTypeId;
  target: Access;
}

/** One run in the timetable: the stops by name and when it leaves each. */
const runIn = (world: World) => (id: string, line: string, calls: [string, string][], more: Partial<TimetableTrip> = {}): TimetableTrip => ({
  line,
  mode: 'bus',
  journeyId: `journey:${id}`,
  stops: calls.map(([name]) => world.stops.findIndex((one) => one.name === name)),
  times: calls.map(([, clock]) => sec(clock)),
  ...more,
});

interface Look {
  trips: TimetableTrip[];
  journey: JourneyCall[];
  following: Following;
  now?: string;
  memory?: PlanMemory | null;
}

const lookIn = (world: World) => ({ trips, journey, following, now = at('15:40'), memory = null }: Look) =>
  planOnBoardInNetwork({
    tripType: world.tripType,
    ends: TRIP_TYPES[world.tripType],
    index: indexTimetable({ date: DAY, stops: world.stops.map((one) => one.id), trips }, world.stops, 300),
    target: world.target,
    journey,
    following,
    now: new Date(now),
    memory,
  });

/** A card as the on board screen is to show it: the arrival, the table, and the line under it. */
function card(trip: PlannedTrip): string[] {
  const missed = trip.rows.flatMap((row) =>
    row.kind === 'ride' && row.transfer?.status === 'missed' && row.transfer.arrivalIfMissed
      ? [`Rekker du den ikke: fremme ${formatClock(row.transfer.arrivalIfMissed)}`]
      : [],
  );
  return [
    `Fremme ${formatClock(trip.arrival)}`,
    // The first row is the vehicle the traveller is on. It is in the heading, not in the table.
    ...trip.rows.slice(1).map((row) => {
      if (row.kind === 'walk') return `Gå ${row.position === 'end' ? `fra ${row.from.name}` : `til ${row.to.name}`} ${Math.round(row.seconds / 60)} min`;
      return `${row.line} ${row.from.name}${row.transfer ? ` ${formatMargin(row.transfer.marginSeconds)}` : ''}`;
    }),
    ...missed,
  ];
}
const cards = (plan: OnBoardPlan) => plan.trips.map(card);
const clock = (time: string) => new Date(time).toISOString();

describe('on the 410 on 27 November, with a 23E that can be left at three stops', () => {
  const world: World = {
    stops: network(['Krokåsskiftet', 'Frieda Fasmer', 'Dolvik terminal', 'Sandslivegen', 'Kokstadskiftet', 'Birkelandsskiftet', 'Grana']),
    tripType: 'toWork',
    target: { [stop('Birkelandsskiftet').id]: 600, [stop('Grana').id]: 240 },
  };
  const run = runIn(world);
  const the410 = vehicle('410', '410', [[stop('Krokåsskiftet'), '07:10'], [stop('Frieda Fasmer'), '07:31']], { left: 1 });
  const on410: Following = { serviceJourneyId: 'journey:410', date: DAY, boardedAt: stop('Krokåsskiftet').id };
  const trips = [
    run('23E', '23E', [['Frieda Fasmer', '07:33'], ['Dolvik terminal', '07:38'], ['Sandslivegen', '07:44'], ['Kokstadskiftet', '07:48']]),
    // What leaves the three stops where the 23E can be left.
    run('51', '51', [['Dolvik terminal', '07:42'], ['Birkelandsskiftet', '08:00']]),
    run('57', '57', [['Sandslivegen', '07:47'], ['Birkelandsskiftet', '07:58']]),
    run('56', '56', [['Kokstadskiftet', '07:55'], ['Birkelandsskiftet', '08:05']]),
    run('53', '53', [['Kokstadskiftet', '07:52'], ['Grana', '08:02']]),
    // And what else leaves Frieda Fasmer.
    run('24a', '24', [['Frieda Fasmer', '07:40'], ['Birkelandsskiftet', '08:15']]),
    run('24b', '24', [['Frieda Fasmer', '07:55'], ['Birkelandsskiftet', '08:30']]),
    run('67', '67', [['Frieda Fasmer', '07:36'], ['Grana', '08:20']]),
  ];
  const { plan } = lookIn(world)({ trips, journey: the410, following: on410, now: at('07:30') });
  const all = [...plan.trips, ...plan.hidden];

  it('is one card for the 23E, not one per stop where it can be left', () => {
    expect(all.filter((trip) => trip.rows.some((row) => row.kind === 'ride' && row.line === '23E'))).toHaveLength(1);
  });

  it('is one card per vehicle to take next, each with the way on that is there first', () => {
    expect(all.map((trip) => trip.cardKey).sort()).toEqual(['journey:23E@2026-11-16', 'journey:24a@2026-11-16', 'journey:24b@2026-11-16', 'journey:67@2026-11-16']);
    // The 23E is left at Kokstadskiftet for the 53, which is at Grana at 08:02, four minutes from work.
    expect(card(plan.trips[0])).toEqual(['Fremme 08:06', '23E Frieda Fasmer 2:00', '53 Kokstadskiftet 4:00', 'Gå fra Grana 4 min']);
    expect(cards(plan).slice(1)).toEqual([
      ['Fremme 08:24', '67 Frieda Fasmer 5:00', 'Gå fra Grana 4 min'],
      ['Fremme 08:25', '24 Frieda Fasmer 9:00', 'Gå fra Birkelandsskiftet 10 min'],
    ]);
    // The later 24 is there more than half an hour after the plan.
    expect(plan.hidden.map(card)).toEqual([['Fremme 08:40', '24 Frieda Fasmer 24:00', 'Gå fra Birkelandsskiftet 10 min']]);
  });

  it('tells where the vehicle is at each stop ahead where a card has the traveller get off', () => {
    expect(plan.vehicle).toMatchObject({ line: '410', destination: 'Frieda Fasmer' });
    expect(plan.vehicle?.stops.map((ahead) => `${ahead.stop.name} ${formatClock(ahead.arrival.expected)}`)).toEqual(['Frieda Fasmer 07:31']);
  });
});

describe('from work, changing at Møhlenpris or at the bus station', () => {
  const world: World = {
    stops: network(['Birkelandsskiftet', 'Møhlenpris', 'Bergen busstasjon', 'Storavatnet', 'Krokåsskiftet', 'Festplassen', ['Nygård', 'Bergen busstasjon']]),
    tripType: 'fromWork',
    target: { [stop('Krokåsskiftet').id]: 0 },
  };
  const run = runIn(world);
  const look = lookIn(world);
  const mohlenpris = stop('Møhlenpris');
  const busstasjonen = stop('Bergen busstasjon');
  const krokasskiftet = stop('Krokåsskiftet');

  /** The 50E: left Birkelandsskiftet, and forecast at Møhlenpris at the given clock. It goes on to the bus station. */
  const the50E = (expected = '16:00:42', options: Parameters<typeof vehicle>[3] = { left: 1 }, atStation = '16:05') =>
    vehicle(
      '50E',
      '50E',
      [
        [stop('Birkelandsskiftet'), '15:30', { platform: 'D' }],
        [mohlenpris, '15:57', { expected, platform: 'N' }],
        [busstasjonen, '16:05', { expected: atStation }],
      ],
      options,
    );
  const on50E: Following = { serviceJourneyId: 'journey:50E', date: DAY, boardedAt: stop('Birkelandsskiftet').id };
  /** A bus home from Møhlenpris. */
  const home = (id: string, departs: string, arrives: string) => run(id, '410', [['Møhlenpris', departs], ['Krokåsskiftet', arrives]]);
  /** A bus home from the bus station. */
  const fromStation = (id: string, departs: string, arrives: string) => run(id, '400', [['Bergen busstasjon', departs], ['Krokåsskiftet', arrives]]);
  const next = home('next', '16:20', '16:53');
  const byTheNext = ['Fremme 16:53', '410 Møhlenpris 19:18'];
  /** The plan when the bus home leaves Møhlenpris at the given clock, with a later one behind it. */
  const leaving = (departs: string, later = [next]) => look({ trips: [home('a', departs, '16:35'), ...later], journey: the50E(), following: on50E }).plan;

  it('has the vehicle the traveller is on as the first row of every trip, to where they get off it', () => {
    const [trip] = leaving('16:02:30').trips;
    expect(trip.rows[0]).toMatchObject({
      kind: 'ride',
      line: '50E',
      from: { id: 'stop:Birkelandsskiftet', name: 'Birkelandsskiftet' },
      fromPlatform: 'D',
      to: { id: 'stop:Møhlenpris', name: 'Møhlenpris' },
      toPlatform: 'N',
      arrival: { expected: clock(at('16:00:42')) },
      transfer: null,
    });
    expect(trip.id).toBe('journey:50E@2026-11-16:stop:Birkelandsskiftet>stop:Møhlenpris|journey:a@2026-11-16:stop:Møhlenpris>stop:Krokåsskiftet');
    expect(trip.cardKey).toBe('journey:a@2026-11-16');
  });

  it('has the whole time from the vehicle is there until the next one leaves as transfer time, in seconds', () => {
    // 16:00:42 to 16:02:30 is 108 seconds.
    expect(cards(leaving('16:02:30'))).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48'], byTheNext]);
  });

  it('makes a transfer with nothing to spare, in yellow', () => {
    const [plan, tight] = leaving('16:00:42').trips;
    expect(card(plan)).toEqual(byTheNext);
    expect(card(tight)).toEqual(['Fremme 16:35', '410 Møhlenpris 0:00']);
    expect(tight.rows[1]).toMatchObject({ transfer: { status: 'tight' } });
  });

  it('keeps a transfer missed by a second, in red, with when the next departure is there', () => {
    expect(cards(leaving('16:00:41'))).toEqual([byTheNext, ['Fremme 16:35', '410 Møhlenpris −0:01', 'Rekker du den ikke: fremme 16:53']]);
  });

  it('keeps a transfer missed by 59 seconds, and by a minute', () => {
    expect(card(leaving('15:59:43').trips[1])).toEqual(['Fremme 16:35', '410 Møhlenpris −0:59', 'Rekker du den ikke: fremme 16:53']);
    expect(card(leaving('15:59:42').trips[1])).toEqual(['Fremme 16:35', '410 Møhlenpris −1:00', 'Rekker du den ikke: fremme 16:53']);
  });

  it('has only the next departure left when the transfer is missed by 61 seconds', () => {
    expect(cards(leaving('15:59:41'))).toEqual([byTheNext]);
  });

  it('has no trip left when the last departure onward is missed by 61 seconds', () => {
    const plan = leaving('15:59:41', []);
    expect(plan.trips).toEqual([]);
    expect(plan.activePlan).toBeNull();
  });

  it('tells what a missed transfer costs by the next possible trip onward, whichever way that goes', () => {
    // From Møhlenpris a bus to the bus station catches a 400 that is home before the next 410.
    const around = [run('3', '3', [['Møhlenpris', '16:04'], ['Bergen busstasjon', '16:09']]), fromStation('c', '16:12', '16:45')];
    const { plan } = look({ trips: [home('a', '16:00:12', '16:35'), next, ...around], journey: the50E('16:00:42', { left: 1 }, '16:13'), following: on50E });
    expect(card(plan.trips.find((trip) => trip.cardKey === 'journey:a@2026-11-16')!)).toEqual([
      'Fremme 16:35',
      '410 Møhlenpris −0:30',
      'Rekker du den ikke: fremme 16:45',
    ]);
  });

  it('is not told what staying on would give when a transfer is missed, since the vehicle has left too', () => {
    // Staying on the 50E to the bus station catches a 400 that is home at 16:40. Off at Møhlenpris, that is no longer open.
    const { plan } = look({ trips: [home('a', '16:00:12', '16:35'), next, fromStation('c', '16:10', '16:40')], journey: the50E(), following: on50E });
    expect(card(plan.trips.find((trip) => trip.cardKey === 'journey:a@2026-11-16')!).at(-1)).toBe('Rekker du den ikke: fremme 16:53');
  });

  it('no longer offers a stop the vehicle has left, and still offers the one where it stands', () => {
    const trips = [home('a', '16:02:30', '16:35'), fromStation('c', '16:10', '16:50')];
    const left = look({ trips, journey: the50E('16:00:42', { left: 2 }), following: on50E, now: at('16:01') }).plan;
    expect(cards(left)).toEqual([['Fremme 16:50', '400 Bergen busstasjon 5:00']]);
    const standing = look({ trips, journey: the50E('16:00:42', { left: 1, standing: true }), following: on50E, now: at('16:01') }).plan;
    expect(cards(standing)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48'], ['Fremme 16:50', '400 Bergen busstasjon 5:00']]);
  });

  it('does not offer a vehicle that has left the stop, though the traveller was there before it', () => {
    const { plan } = look({ trips: [home('a', '16:02:30', '16:35'), next], journey: the50E('16:00:42', { left: 1, standing: true }), following: on50E, now: at('16:03') });
    expect(cards(plan)).toEqual([byTheNext]);
  });

  it('does not offer a stop where the vehicle will not let the traveller off', () => {
    const journey = the50E().map((call) => (call.stopPlaceId === mohlenpris.id ? { ...call, forAlighting: false } : call));
    const { plan } = look({ trips: [home('a', '16:02:30', '16:35'), fromStation('c', '16:10', '16:50')], journey, following: on50E });
    expect(cards(plan)).toEqual([['Fremme 16:50', '400 Bergen busstasjon 5:00']]);
  });

  it('walks to a stop close by to change, with the walk as a row and taken off the transfer time', () => {
    const { plan } = look({ trips: [run('n', '4', [['Nygård', '16:12'], ['Krokåsskiftet', '16:40']])], journey: the50E(), following: on50E });
    const [trip] = plan.trips;
    expect(card(trip).slice(0, 2)).toEqual(['Fremme 16:40', 'Gå til Nygård 2 min']);
    const walk = trip.rows[1].kind === 'walk' ? trip.rows[1].seconds : 0;
    expect(trip.rows[2]).toMatchObject({ line: '4', transfer: { marginSeconds: 7 * 60 - walk, walkCounted: true } });
  });

  it('gives no vehicle and no trips for a journey Entur does not know', () => {
    const { plan, lookUp } = look({ trips: [next], journey: [], following: on50E });
    expect(plan).toMatchObject({ vehicle: null, trips: [], hidden: [], activePlan: null, planHolds: null, planReason: null });
    expect(lookUp).toEqual([]);
  });

  it('tells what the vehicle is though nothing leads on from it', () => {
    const { plan } = look({ trips: [], journey: the50E(), following: on50E });
    expect(plan.vehicle).toMatchObject({ line: '50E', destination: 'Bergen busstasjon', stops: [] });
    expect(plan.trips).toEqual([]);
  });

  it('does not offer the run of the vehicle itself, nor the same departure listed twice', () => {
    const own: [string, string][] = [['Birkelandsskiftet', '15:30'], ['Møhlenpris', '15:57'], ['Bergen busstasjon', '16:05'], ['Krokåsskiftet', '16:40']];
    // By the timetable the 50E goes on home. Entur's calls for it end at the bus station, and those are what counts.
    const { plan } = look({ trips: [run('50E', '50E', own), run('twin', '50E', own), fromStation('c', '16:10', '16:50')], journey: the50E(), following: on50E });
    expect(cards(plan)).toEqual([['Fremme 16:50', '400 Bergen busstasjon 5:00']]);
  });

  it('has one card for a departure to change to that Entur lists twice, and asks about both journeys', () => {
    const calls: [string, string][] = [['Bergen busstasjon', '16:10'], ['Krokåsskiftet', '16:50']];
    const twice = look({ trips: [run('c', '400', calls), run('c-twin', '400', calls)], journey: the50E(), following: on50E });
    expect(cards(twice.plan)).toEqual([['Fremme 16:50', '400 Bergen busstasjon 5:00']]);
    expect(twice.plan.hidden).toEqual([]);
    expect(twice.lookUp).toEqual(['journey:c', 'journey:c-twin']);

    // Looked up, the one that reports is the card, with its forecast.
    const reports = run('c-twin', '400', [['Bergen busstasjon', '16:12'], ['Krokåsskiftet', '16:52']], { aimed: [sec('16:10'), sec('16:50')], started: true });
    const silent = run('c', '400', calls, { aimed: [sec('16:10'), sec('16:50')] });
    const known = look({ trips: [silent, reports], journey: the50E(), following: on50E, memory: twice.plan.memory });
    expect(cards(known.plan)).toEqual([['Fremme 16:52', '400 Bergen busstasjon 7:00']]);
    expect(known.plan.activePlan?.id).toContain('journey:c-twin');
    expect(known.plan.hidden).toEqual([]);
  });

  describe('a vehicle that can be boarded at several stops ahead', () => {
    // A 3 that calls at Møhlenpris and at the bus station, and goes on home.
    const the3 = (atMohlenpris: string, atStation: string) =>
      run('3', '3', [['Møhlenpris', atMohlenpris], ['Bergen busstasjon', atStation], ['Krokåsskiftet', '16:45']]);
    const via = (trips: TimetableTrip[]) => cards(look({ trips, journey: the50E(), following: on50E }).plan);

    it('is one card, boarded where the transfer time is largest', () => {
      // 16:00:42 to 16:03 at Møhlenpris, 16:05 to 16:09 at the bus station.
      expect(via([the3('16:03', '16:09')])).toEqual([['Fremme 16:45', '3 Bergen busstasjon 4:00']]);
      expect(via([the3('16:06', '16:09')])).toEqual([['Fremme 16:45', '3 Møhlenpris 5:18']]);
    });

    it('is boarded at the first of them when the transfer time is the same', () => {
      expect(via([the3('16:04:42', '16:09')])).toEqual([['Fremme 16:45', '3 Møhlenpris 4:00']]);
    });

    it('is boarded where the traveller is there first, though the transfer time is larger further on', () => {
      // Off the 3 at Storavatnet for a bus that is home at 16:30. Boarded at the bus station, the 3 has passed Storavatnet.
      const loop = run('3', '3', [['Møhlenpris', '16:02'], ['Storavatnet', '16:04'], ['Bergen busstasjon', '16:15'], ['Krokåsskiftet', '16:45']]);
      const fast = run('f', '460E', [['Storavatnet', '16:06'], ['Krokåsskiftet', '16:30']]);
      expect(via([loop, fast])).toEqual([['Fremme 16:30', '3 Møhlenpris 1:18', '460E Storavatnet 2:00']]);
    });

    it('is not boarded where the forecast says it is missed while it is caught further on', () => {
      expect(via([the3('16:00:12', '16:09')])).toEqual([['Fremme 16:45', '3 Bergen busstasjon 4:00']]);
    });
  });

  describe('staying on the vehicle', () => {
    const reach: World = { ...world, target: { [krokasskiftet.id]: 0, [busstasjonen.id]: 900 } };

    it('is a card when the vehicle passes within reach of the address', () => {
      const { plan } = lookIn(reach)({ trips: [home('a', '16:02:30', '16:35')], journey: the50E(), following: on50E });
      // On to the bus station at 16:05 and a quarter of an hour on foot.
      expect(cards(plan)).toEqual([['Fremme 16:20', 'Gå fra Bergen busstasjon 15 min']]);
      // Getting off earlier to be home later is beaten by it, and kept for "show more".
      expect(plan.hidden.map(card)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48']]);
      expect(plan.trips[0].cardKey).toBe('journey:50E@2026-11-16');
      expect(plan.planHolds).toBe('withMargin');
    });

    it('beats a card that has the traveller get off on the way and be there later, though its vehicle leaves after they would be there', () => {
      // Off at Møhlenpris for a bus that leaves at 16:06, after the 50E is at the bus station, and is home at 16:35.
      const { plan } = lookIn(reach)({ trips: [home('a', '16:06', '16:35')], journey: the50E(), following: on50E });
      expect(cards(plan)).toEqual([['Fremme 16:20', 'Gå fra Bergen busstasjon 15 min']]);
      expect(plan.hidden.map(card)).toEqual([['Fremme 16:35', '410 Møhlenpris 5:18']]);
    });

    it('is there with the walk alone on the last vehicle', () => {
      const the410 = vehicle('a', '410', [[mohlenpris, '16:02:30'], [krokasskiftet, '16:35']], { left: 1 });
      const { plan } = look({ trips: [next], journey: the410, following: { serviceJourneyId: 'journey:a', date: DAY, boardedAt: mohlenpris.id }, now: at('16:10') });
      expect(cards(plan)).toEqual([['Fremme 16:35']]);
      expect(plan.activePlan?.rows).toHaveLength(1);
    });
  });

  describe('when the traveller has got off and waits', () => {
    // The 50E was at Møhlenpris at 16:00:42 and has left for the bus station.
    const gone = the50E('16:00:42', { left: 2 });
    const trips = [home('a', '16:02:30', '16:35'), next, fromStation('c', '16:10', '16:50')];
    const waiting: Following = { ...on50E, gotOffAt: mohlenpris.id };

    it('keeps the ways on from the stop, and offers none from the stops the vehicle goes on to', () => {
      const { plan } = look({ trips, journey: gone, following: waiting, now: at('16:01:30') });
      expect(plan.vehicle?.gotOff).toMatchObject({ stop: mohlenpris, passed: true, arrival: { actual: at('16:00:42') } });
      expect(cards(plan)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48'], byTheNext]);
    });

    it('offers only the ways on from that stop while the vehicle is still on its way there', () => {
      const { plan } = look({ trips, journey: the50E(), following: waiting });
      expect(cards(plan)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48'], byTheNext]);
    });

    it('no longer offers a vehicle once it has left the stop', () => {
      const { plan } = look({ trips, journey: gone, following: waiting, now: at('16:02:31') });
      expect(cards(plan)).toEqual([byTheNext]);
    });

    it('has no way on from a stop where nothing in the network leaves', () => {
      const { plan } = look({ trips: [fromStation('c', '16:10', '16:50')], journey: gone, following: waiting, now: at('16:01:30') });
      expect(plan.vehicle?.gotOff?.stop).toEqual(mohlenpris);
      expect(plan.trips).toEqual([]);
    });
  });

  describe('the active plan', () => {
    /** The 50E is at Møhlenpris at 16:00:42 and at the bus station at 16:05. */
    const seen = (atMohlenpris: string, fromTheStation: string, arrives = '16:50', later: TimetableTrip[] = []) =>
      look({ trips: [home('a', atMohlenpris, '16:35'), ...later, fromStation('c', fromTheStation, arrives)], journey: the50E(), following: on50E }).plan;
    const viaMohlenpris = (margin: string) => ['Fremme 16:35', `410 Møhlenpris ${margin}`];
    const viaStation = (margin: string) => ['Fremme 16:50', `400 Bergen busstasjon ${margin}`];
    const missed = (trip: string[], otherwise: string) => [...trip, `Rekker du den ikke: fremme ${otherwise}`];

    it('is the trip that is there first when every change has a minute to spare', () => {
      // 16:00:42 to 16:01:42 is a minute exactly.
      const plan = seen('16:01:42', '16:10');
      expect(cards(plan)).toEqual([viaMohlenpris('1:00'), viaStation('5:00')]);
      expect(plan.activePlan).toBe(plan.trips[0]);
      expect(plan.planHolds).toBe('withMargin');
    });

    it('is a later trip when the first one has a change with less than a minute', () => {
      const plan = seen('16:01:41', '16:10');
      // The trip by Møhlenpris is still there first, and is listed under the plan.
      expect(cards(plan)).toEqual([viaStation('5:00'), viaMohlenpris('0:59')]);
      expect(plan.activePlan).toBe(plan.trips[0]);
      expect(plan.planHolds).toBe('withMargin');
    });

    it('is the next departure from the stop when that is there before any other trip with a minute to spare', () => {
      const plan = seen('16:01:41', '16:10', '16:50', [home('b', '16:06', '16:39')]);
      // 16:00:42 to 16:06:00. The bus at 16:01:41 is still a card, since it is caught by the forecast.
      expect(cards(plan)).toEqual([['Fremme 16:39', '410 Møhlenpris 5:18'], viaMohlenpris('0:59'), viaStation('5:00')]);
      expect(plan.planHolds).toBe('withMargin');
    });

    it('is the first trip without a missed change when none has a minute to spare', () => {
      const plan = seen('16:01:12', '16:05:10');
      expect(cards(plan)).toEqual([viaMohlenpris('0:30'), viaStation('0:10')]);
      expect(plan.planHolds).toBe('withoutMargin');

      // A change forecast as missed is not planned on while another trip is caught.
      const red = seen('16:00:12', '16:05:10');
      expect(cards(red)).toEqual([viaStation('0:10'), viaMohlenpris('−0:30')]);
      expect(red.planHolds).toBe('withoutMargin');
    });

    it('is the first trip of all when every one has a change forecast as missed', () => {
      const plan = seen('16:00:12', '16:04:50');
      expect(cards(plan)).toEqual([viaMohlenpris('−0:30'), missed(viaStation('−0:10'), '16:35')].map((one) => one.slice(0, 2)));
      expect(plan.activePlan).toBe(plan.trips[0]);
      expect(plan.planHolds).toBe('missed');
    });

    it('holds with margin when there is no change to make', () => {
      const the410 = vehicle('a', '410', [[mohlenpris, '16:02:30'], [krokasskiftet, '16:35']], { left: 1 });
      const { plan } = look({ trips: [], journey: the410, following: { serviceJourneyId: 'journey:a', date: DAY, boardedAt: mohlenpris.id }, now: at('16:10') });
      expect(plan.planHolds).toBe('withMargin');
      expect(plan.activePlan).toBe(plan.trips[0]);
    });

    it('follows the forecasts from one look to the next', () => {
      const trips = [home('a', '16:01:42', '16:35'), fromStation('c', '16:10', '16:50')];
      const as = (expected: string) => card(look({ trips, journey: the50E(expected), following: on50E }).plan.activePlan!)[0];
      // A second later at Møhlenpris, and the plan is the bus station. A second earlier again, and it is back.
      expect([as('16:00:42'), as('16:00:43'), as('16:00:42')]).toEqual(['Fremme 16:35', 'Fremme 16:50', 'Fremme 16:35']);
    });

    it('has a minute on the changes further ahead too, and is then the trip of its card', () => {
      // The 410 is at Storavatnet at 16:20. A 460E leaves there half a minute later, and another at 16:30.
      const viaStoravatnet = [
        run('a', '410', [['Møhlenpris', '16:02:30'], ['Storavatnet', '16:20']]),
        run('d', '460E', [['Storavatnet', '16:20:30'], ['Krokåsskiftet', '16:35']]),
        run('e', '460E', [['Storavatnet', '16:30'], ['Krokåsskiftet', '16:45']]),
      ];
      const { plan } = look({ trips: viaStoravatnet, journey: the50E(), following: on50E });
      expect(cards(plan)).toEqual([['Fremme 16:45', '410 Møhlenpris 1:48', '460E Storavatnet 10:00']]);
      // The trip that is there sooner, with half a minute at Storavatnet, lies behind it.
      expect(plan.trips[0].alternatives.map(card)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet 0:30']]);
    });

    describe('and the cards kept for "show more"', () => {
      const firstLines = (trips: PlannedTrip[]) => trips.map((trip) => card(trip)[0]);

      it('are those that are there more than half an hour after the plan', () => {
        const within = seen('16:02:30', '16:10', '17:05');
        expect(firstLines(within.trips)).toEqual(['Fremme 16:35', 'Fremme 17:05']);
        expect(within.hidden).toEqual([]);

        const beyond = seen('16:02:30', '16:10', '17:05:01');
        expect(firstLines(beyond.trips)).toEqual(['Fremme 16:35']);
        expect(firstLines(beyond.hidden)).toEqual(['Fremme 17:05']);
      });

      it('are counted from the plan, not from the card that is there first', () => {
        // The plan is the bus station at 16:50. A card at 17:10 is 35 minutes after the first card, 20 after the plan.
        const plan = seen('16:01:41', '16:10', '16:50', [home('late', '16:30', '17:10')]);
        expect(firstLines(plan.trips)).toEqual(['Fremme 16:50', 'Fremme 16:35', 'Fremme 17:10']);
        expect(plan.hidden).toEqual([]);
      });

      it('never include a card that is there before the plan', () => {
        const plan = seen('16:01:41', '16:10', '17:30');
        expect(firstLines(plan.trips)).toEqual(['Fremme 17:30', 'Fremme 16:35']);
        expect(plan.hidden).toEqual([]);
      });
    });

    describe('and the cards another card beats', () => {
      it('are kept for "show more": the next vehicle leaves no later, and the traveller is there no sooner', () => {
        // Off at Møhlenpris for a bus at 16:03 that is home at 16:55, after the 400 that leaves the station at 16:10.
        const plan = seen('16:02:30', '16:10', '16:50', [run('slow', '18', [['Møhlenpris', '16:03'], ['Krokåsskiftet', '16:55']])]);
        expect(cards(plan)).toEqual([viaMohlenpris('1:48'), viaStation('5:00')]);
        expect(plan.hidden.map(card)).toEqual([['Fremme 16:55', '18 Møhlenpris 2:18']]);
      });

      it('never include the plan, nor a card beaten only by one with less than a minute on a change', () => {
        // The plan is the bus station, 16:10 to 16:50. A bus from Møhlenpris at 16:10:30 is home at 16:45, with 0:30 to spare on the way.
        const tight = [
          run('t', '18', [['Møhlenpris', '16:10:30'], ['Storavatnet', '16:20']]),
          run('u', '460E', [['Storavatnet', '16:20:30'], ['Krokåsskiftet', '16:45']]),
        ];
        const plan = seen('16:01:41', '16:10', '16:50', tight);
        expect(cards(plan)).toEqual([viaStation('5:00'), viaMohlenpris('0:59'), ['Fremme 16:45', '18 Møhlenpris 9:48', '460E Storavatnet 0:30']]);
        expect(plan.hidden).toEqual([]);
      });
    });
  });

  describe('the plan held from one look to the next', () => {
    interface Seen {
      /** When the bus from Møhlenpris leaves, and when it is at Krokåsskiftet. */
      a?: [string, string];
      /** The same for the bus from the bus station. */
      c?: [string, string];
      more?: TimetableTrip[];
      following?: Following;
      journey?: JourneyCall[];
    }
    const seen = ({ a = ['16:02:30', '16:35:20'], c = ['16:10', '16:35:50'], more = [], following = on50E, journey = the50E() }: Seen, memory: PlanMemory | null) =>
      look({ trips: [home('a', a[0], a[1]), fromStation('c', c[0], c[1]), ...more], journey, following, memory }).plan;
    const via = (plan: OnBoardPlan) =>
      plan.trips.map((trip) => (trip.cardKey.startsWith('journey:a@') ? 'Møhlenpris' : trip.cardKey.startsWith('journey:c@') ? 'busstasjonen' : trip.cardKey));
    /** The plan after a first look where the bus from Møhlenpris is there first, half a minute before the other. */
    const first = seen({}, null);

    it('is the best trip at the first look, and is remembered', () => {
      expect(via(first)).toEqual(['Møhlenpris', 'busstasjonen']);
      expect(first.planReason).toBe('first');
      expect(first.memory.held).toEqual({
        id: first.activePlan?.id,
        vehicles: [
          { serviceJourneyId: 'journey:50E', date: DAY },
          { serviceJourneyId: 'journey:a', date: DAY },
        ],
      });
    });

    it('stays on top though another trip is now there sooner, in the same minute', () => {
      const moved: Seen = { a: ['16:02:30', '16:35:55'], c: ['16:10', '16:35:05'] };
      const held = seen(moved, first.memory);
      expect(via(held)).toEqual(['Møhlenpris', 'busstasjonen']);
      expect(held.planReason).toBe('held');
      expect(held.activePlan).toBe(held.trips[0]);
      // The times are those of this look.
      expect(held.activePlan?.arrival).toBe(clock(at('16:35:55')));

      // Without what was remembered, the other trip would be the plan.
      expect(via(seen(moved, null))[0]).toBe('busstasjonen');
    });

    it('stays on top though the other trip now has more to spare', () => {
      // Both are there at 16:35:20. The bus from the station now leaves twenty minutes after the 50E is there.
      const held = seen({ c: ['16:25', '16:35:20'] }, first.memory);
      expect(via(held)).toEqual(['Møhlenpris', 'busstasjonen']);
      expect(held.planReason).toBe('held');
      expect(via(seen({ c: ['16:25', '16:35:20'] }, null))[0]).toBe('busstasjonen');
    });

    it('gives way to a trip that is there a whole minute sooner, as the time is shown', () => {
      // 16:34:59 shows as 16:34, a minute before 16:35.
      const sooner = seen({ c: ['16:10', '16:34:59'] }, first.memory);
      expect(via(sooner)[0]).toBe('busstasjonen');
      expect(sooner.planReason).toBe('earlier');

      // 16:35:00 against 16:35:59 is the same minute, though almost a minute apart.
      expect(seen({ a: ['16:02:30', '16:35:59'], c: ['16:10', '16:35:00'] }, first.memory).planReason).toBe('held');
      // 16:35:59 against 16:36:00 is not, though a second apart.
      expect(seen({ a: ['16:02:30', '16:36:00'], c: ['16:10', '16:35:59'] }, first.memory).planReason).toBe('earlier');
    });

    it('gives way when a change of it has less than a minute left', () => {
      // 16:00:42 to 16:01:42 is a minute, and to 16:01:41 a second less.
      expect(seen({ a: ['16:01:42', '16:35:20'] }, first.memory).planReason).toBe('held');

      const failed = seen({ a: ['16:01:41', '16:35:20'] }, first.memory);
      expect(failed.planReason).toBe('failed');
      // The trip by Møhlenpris is still a card, under the plan, though it is there first.
      expect(via(failed)).toEqual(['busstasjonen', 'Møhlenpris']);
      expect(failed.memory.held?.vehicles[1]).toEqual({ serviceJourneyId: 'journey:c', date: DAY });
    });

    it('is not given the top back when it holds again, unless it is there a whole minute sooner', () => {
      const failed = seen({ a: ['16:01:41', '16:35:20'] }, first.memory);
      const again = seen({}, failed.memory);
      expect(via(again)).toEqual(['busstasjonen', 'Møhlenpris']);
      expect(again.planReason).toBe('held');

      const sooner = seen({ a: ['16:02:30', '16:34:20'] }, failed.memory);
      expect(via(sooner)).toEqual(['Møhlenpris', 'busstasjonen']);
      expect(sooner.planReason).toBe('earlier');
    });

    it('is held where another vehicle from the same stop is now the one with most to spare', () => {
      // A 400 leaves Møhlenpris a minute after the 410 and is at Krokåsskiftet twenty seconds after it.
      const other = (arrives: string) => [run('a2', '400', [['Møhlenpris', '16:03:30'], ['Krokåsskiftet', arrives]])];
      const start = seen({ more: other('16:35:40') }, null);
      expect(start.activePlan?.cardKey).toBe('journey:a@2026-11-16');

      // Now both are there at 16:35:20. The 400 has a minute more to spare and would be the plan.
      const held = seen({ more: other('16:35:20') }, start.memory);
      expect(held.activePlan?.cardKey).toBe('journey:a@2026-11-16');
      expect(held.planReason).toBe('held');
      expect(held.trips.map((trip) => trip.cardKey)).toEqual(['journey:a@2026-11-16', 'journey:a2@2026-11-16', 'journey:c@2026-11-16']);
      expect(seen({ more: other('16:35:20') }, null).activePlan?.cardKey).toBe('journey:a2@2026-11-16');
    });

    it('keeps the stop where it changes, though the vehicle can now be boarded with more to spare at another', () => {
      // A 3 from Møhlenpris at 16:06 and from the bus station at 16:09: 5:18 against 4:00.
      const the3 = (atStation: string) => [run('3', '3', [['Møhlenpris', '16:06'], ['Bergen busstasjon', atStation], ['Krokåsskiftet', '16:30']])];
      const start = seen({ more: the3('16:09') }, null);
      expect(card(start.activePlan!)).toEqual(['Fremme 16:30', '3 Møhlenpris 5:18']);

      // Now it leaves the bus station at 16:12, with seven minutes there.
      const held = seen({ more: the3('16:12') }, start.memory);
      expect(card(held.activePlan!)).toEqual(['Fremme 16:30', '3 Møhlenpris 5:18']);
      expect(held.planReason).toBe('held');
      expect(card(seen({ more: the3('16:12') }, null).activePlan!)).toEqual(['Fremme 16:30', '3 Bergen busstasjon 7:00']);
    });

    it('is held when the traveller has got off, and is what is left of it when they are on its next vehicle', () => {
      const waiting = seen({ following: { ...on50E, gotOffAt: mohlenpris.id }, journey: the50E('16:00:42', { left: 2 }), c: ['16:25', '16:35:20'] }, first.memory);
      expect(waiting.planReason).toBe('held');

      const the410 = vehicle('a', '410', [[mohlenpris, '16:02:30'], [krokasskiftet, '16:35:20']], { left: 1 });
      const riding = seen({ following: { serviceJourneyId: 'journey:a', date: DAY, boardedAt: mohlenpris.id }, journey: the410 }, waiting.memory);
      expect(riding.planReason).toBe('held');
      expect(riding.memory.held?.vehicles).toEqual([{ serviceJourneyId: 'journey:a', date: DAY }]);
      expect(card(riding.activePlan!)).toEqual(['Fremme 16:35']);
    });

    it('is a new one when the traveller is on a vehicle that was not in it', () => {
      const the400 = vehicle('c', '400', [[busstasjonen, '16:10'], [krokasskiftet, '16:35:50']], { left: 1 });
      const riding = seen({ following: { serviceJourneyId: 'journey:c', date: DAY, boardedAt: busstasjonen.id }, journey: the400 }, first.memory);
      expect(riding.planReason).toBe('first');
      expect(card(riding.activePlan!)).toEqual(['Fremme 16:35']);
    });

    it('is held in the same way when no trip has a minute to spare on every change', () => {
      // Half a minute at Møhlenpris, ten seconds at the bus station.
      const tight: Seen = { a: ['16:01:12', '16:35:20'], c: ['16:05:10', '16:35:50'] };
      const start = seen(tight, null);
      expect(via(start)).toEqual(['Møhlenpris', 'busstasjonen']);
      expect(start.planHolds).toBe('withoutMargin');

      const held = seen({ a: ['16:01:12', '16:35:55'], c: ['16:05:10', '16:35:05'] }, start.memory);
      expect(via(held)).toEqual(['Møhlenpris', 'busstasjonen']);
      expect(held.planReason).toBe('held');

      // A trip with the minute on every change then takes its place, though it is there in the same minute.
      const better = seen({ a: ['16:01:12', '16:35:20'], c: ['16:10', '16:35:50'] }, start.memory);
      expect(via(better)).toEqual(['busstasjonen', 'Møhlenpris']);
      expect(better.planReason).toBe('failed');
      expect(better.planHolds).toBe('withMargin');
    });

    it('is no longer held when its vehicle is not in the timetable any more, as when it is cancelled', () => {
      const cancelled = look({ trips: [fromStation('c', '16:10', '16:35:50')], journey: the50E(), following: on50E, memory: first.memory }).plan;
      expect(via(cancelled)).toEqual(['busstasjonen']);
      expect(cancelled.planReason).toBe('failed');
    });
  });

  describe('a change that was shown and then given up', () => {
    // The bus home leaves at 15:59:58, and the next one at 16:17:28.
    const trips = [home('a', '15:59:58', '16:35'), home('next', '16:17:28', '16:53')];
    /** A look with the 50E forecast at Møhlenpris at the given clock. */
    const seen = (atMohlenpris: string, memory: PlanMemory | null) => look({ trips, journey: the50E(atMohlenpris), following: on50E, memory }).plan;
    const theNext = (margin: string) => ['Fremme 16:53', `410 Møhlenpris ${margin}`];
    const red = (margin: string) => ['Fremme 16:35', `410 Møhlenpris ${margin}`, 'Rekker du den ikke: fremme 16:53'];
    const key = 'journey:50E@2026-11-16:stop:Møhlenpris>journey:a@2026-11-16:stop:Møhlenpris';

    const shown = seen('15:58:10', null);

    it('stays, in red, while it is missed by three minutes or less', () => {
      expect(cards(shown)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48'], theNext('19:18')]);
      expect(shown.memory.seen).toContain(key);
      expect(shown.memory.removed).toEqual([]);

      const late = seen('16:00:28', shown.memory);
      expect(cards(late)).toEqual([theNext('17:00'), red('−0:30')]);
      const later = seen('16:00:59', late.memory);
      expect(cards(later)).toEqual([theNext('16:29'), red('−1:01')]);
      const latest = seen('16:02:58', later.memory);
      expect(cards(latest)).toEqual([theNext('14:30'), red('−3:00')]);
      expect(latest.memory.removed).toEqual([]);
    });

    it('is gone when it is missed by more than three minutes, and is remembered as given up', () => {
      const gone = seen('16:02:59', shown.memory);
      expect(cards(gone)).toEqual([theNext('14:29')]);
      expect(gone.memory.removed).toEqual([key]);
    });

    it('does not come back while it is still forecast as missed, however little', () => {
      const gone = seen('16:02:59', shown.memory);
      // Three minutes too late exactly, where it would have stayed had it not been given up.
      expect(cards(seen('16:02:58', gone.memory))).toEqual([theNext('14:30')]);
      // A minute too late, where it is shown even when it is new.
      const closer = seen('16:00:58', gone.memory);
      expect(cards(closer)).toEqual([theNext('16:30')]);
      // A second too late.
      const almost = seen('15:59:59', closer.memory);
      expect(cards(almost)).toEqual([theNext('17:29')]);
      expect(almost.memory.removed).toEqual([key]);

      // Without what was remembered, it is back in red at once.
      expect(cards(seen('16:00:58', null))).toEqual([theNext('16:30'), red('−1:00')]);
    });

    it('comes back when the forecast says it is caught, with nothing to spare or more', () => {
      const gone = seen('16:02:59', shown.memory);
      const caught = seen('15:59:58', gone.memory);
      // The next bus is still the plan. The first one is a card again, and is there first.
      expect(cards(caught)).toEqual([theNext('17:30'), ['Fremme 16:35', '410 Møhlenpris 0:00']]);
      expect(caught.memory.removed).toEqual([]);
      expect(caught.planReason).toBe('held');

      // Having come back, it stays in red again when it is missed anew.
      expect(cards(seen('16:01:28', caught.memory))).toEqual([theNext('16:00'), red('−1:30')]);
    });

    it('does not go and come when the forecast moves about the limit', () => {
      let memory: PlanMemory | null = shown.memory;
      const seenAs: string[] = [];
      // Three minutes too late, then a second more, then back and forth.
      for (const forecast of ['16:02:58', '16:02:59', '16:02:57', '16:03:00', '16:00:50', '16:02:59']) {
        const plan = seen(forecast, memory);
        seenAs.push(plan.trips.length === 2 ? 'red' : 'gone');
        memory = plan.memory;
      }
      expect(seenAs).toEqual(['red', 'gone', 'gone', 'gone', 'gone', 'gone']);
    });

    it('is not held back when it was never shown: a change first seen within the minute is shown in red', () => {
      // At the first look the bus home is already missed by more than a minute. It has never been a card.
      const never = seen('16:00:59', null);
      expect(cards(never)).toEqual([theNext('16:29')]);
      expect(never.memory.removed).toEqual([]);
      // Nor at the next look, when other changes have been shown. Under three minutes too late it is still no card.
      const still = seen('16:01:10', never.memory);
      expect(cards(still)).toEqual([theNext('16:18')]);
      expect(still.memory).toMatchObject({ seen: ['journey:50E@2026-11-16:stop:Møhlenpris>journey:next@2026-11-16:stop:Møhlenpris'], removed: [] });
      expect(cards(seen('16:00:28', still.memory))).toEqual([theNext('17:00'), red('−0:30')]);
    });
  });

  describe('a change further ahead that was shown and is now forecast as missed', () => {
    // Off at Møhlenpris for a 410 to Storavatnet, and from there a 460E at 16:22, or the next one at 16:40.
    // Staying on to the bus station for a 400 is home at 16:50, and is the plan throughout.
    const trips = (atStoravatnet: string) => [
      run('a', '410', [['Møhlenpris', '16:02:30'], ['Storavatnet', atStoravatnet]]),
      run('d', '460E', [['Storavatnet', '16:22'], ['Krokåsskiftet', '16:35']]),
      run('e', '460E', [['Storavatnet', '16:40'], ['Krokåsskiftet', '16:53']]),
      fromStation('c', '16:10', '16:50'),
    ];
    const seen = (atStoravatnet: string, memory: PlanMemory | null) => look({ trips: trips(atStoravatnet), journey: the50E(), following: on50E, memory }).plan;
    const viaStation = ['Fremme 16:50', '400 Bergen busstasjon 5:00'];
    const shown = seen('16:20', null);

    it('stays on its card, in red, while it is missed by three minutes or less', () => {
      expect(cards(shown)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet 2:00'], viaStation]);

      const late = seen('16:22:30', shown.memory);
      expect(cards(late)).toEqual([viaStation, ['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet −0:30', 'Rekker du den ikke: fremme 16:53']]);
      const latest = seen('16:25', late.memory);
      expect(cards(latest)[1]).toEqual(['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet −3:00', 'Rekker du den ikke: fremme 16:53']);
    });

    it('gives way to the next way on when it is missed by more, and does not come back while it is missed', () => {
      const late = seen('16:22:30', shown.memory);
      const gone = seen('16:25:01', late.memory);
      // The card is then home after the plan, having left the 50E before it: it is beaten, and kept for "show more".
      expect(cards(gone)).toEqual([viaStation]);
      expect(gone.hidden.map(card)).toEqual([['Fremme 16:53', '410 Møhlenpris 1:48', '460E Storavatnet 14:59']]);
      expect(seen('16:22:30', gone.memory).hidden.map(card)).toEqual([['Fremme 16:53', '410 Møhlenpris 1:48', '460E Storavatnet 17:30']]);
      // Caught again, the search takes it as any other change.
      expect(cards(seen('16:22', gone.memory))[1]).toEqual(['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet 0:00']);
    });

    it('is shown in red at first sight when it is missed by no more than a minute', () => {
      const never = seen('16:22:30', null);
      expect(cards(never)).toEqual([viaStation, ['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet −0:30', 'Rekker du den ikke: fremme 16:53']]);
      expect(cards(seen('16:23', null))[1]).toEqual(['Fremme 16:35', '410 Møhlenpris 1:48', '460E Storavatnet −1:00', 'Rekker du den ikke: fremme 16:53']);
    });

    it('is not taken at first sight when it is missed by more than a minute', () => {
      const never = seen('16:23:01', null);
      expect(cards(never)).toEqual([viaStation]);
      expect(never.hidden.map(card)).toEqual([['Fremme 16:53', '410 Møhlenpris 1:48', '460E Storavatnet 16:59']]);
    });
  });

  describe('the forecasts worth asking for', () => {
    it('are those of the vehicles in the cards shown, and of one that has left by the timetable and would be caught if late', () => {
      // A bus home that by the timetable left Møhlenpris at 15:58, before the 50E is there.
      const gone = home('z', '15:58', '16:30');
      const beyond = fromStation('c', '16:10', '17:20');
      const { plan, lookUp } = look({ trips: [home('a', '16:02:30', '16:35'), gone, beyond], journey: the50E(), following: on50E });
      expect(cards(plan)).toEqual([['Fremme 16:35', '410 Møhlenpris 1:48']]);
      // Not the 400, whose card is behind "show more".
      expect(lookUp).toEqual(['journey:a', 'journey:z']);
    });

    it('do not include a late one that has been looked up, nor one too long gone', () => {
      const lookedUp = { ...home('z', '15:58', '16:30'), aimed: [sec('15:58'), sec('16:30')] };
      const longGone = home('y', '15:50', '16:20');
      const { lookUp } = look({ trips: [home('a', '16:02:30', '16:35'), lookedUp, longGone], journey: the50E(), following: on50E });
      expect(lookUp).toEqual(['journey:a']);
    });

    it('make a late vehicle a card once its forecast says it is caught', () => {
      const late = { ...home('z', '16:01:50', '16:32'), aimed: [sec('15:58'), sec('16:30')] };
      const { plan } = look({ trips: [home('a', '16:02:30', '16:35'), late], journey: the50E(), following: on50E });
      expect(cards(plan)[0]).toEqual(['Fremme 16:32', '410 Møhlenpris 1:08']);
    });
  });

  describe('past midnight', () => {
    const nextDay = '2026-11-17';
    /** The last 50E of Monday, at Møhlenpris after midnight. */
    const night = vehicle(
      '50E',
      '50E',
      [
        [stop('Birkelandsskiftet'), '23:40'],
        [mohlenpris, '00:07', { expected: '00:10:42', day: nextDay }],
        [busstasjonen, '00:15', { day: nextDay }],
      ],
      { left: 1 },
    );

    it('counts the transfer time across the change of date, on the timetable of the day the vehicle started', () => {
      const { plan } = look({ trips: [home('a', '24:12', '24:45')], journey: night, following: on50E, now: at('23:50') });
      // 00:10:42 to 00:12:00 is 78 seconds.
      expect(cards(plan)).toEqual([['Fremme 00:45', '410 Møhlenpris 1:18']]);
      expect(plan.trips[0].arrival).toBe(clock(at('00:45', nextDay)));
    });

    it('does not take a bus that left before midnight because its clock reads higher', () => {
      const { plan } = look({ trips: [home('early', '23:59', '24:30'), home('a', '24:12', '24:45')], journey: night, following: on50E, now: at('23:50') });
      expect(cards(plan)).toEqual([['Fremme 00:45', '410 Møhlenpris 1:18']]);
    });

    it('keeps following after midnight a vehicle that started the day before', () => {
      const { plan } = look({ trips: [home('a', '24:12', '24:45')], journey: night, following: on50E, now: at('00:05', nextDay) });
      expect(cards(plan)).toEqual([['Fremme 00:45', '410 Møhlenpris 1:18']]);
    });
  });
});

import { formatClock } from '@/core/time';
import { formatMargin } from '@/core/transfer';
import { at, stop } from '@/engine/__fixtures__/calls';
import type { PlannedTrip } from '@/engine/trips';
import type { JourneyCall, JourneyCallsResponse } from '@/entur/journey';
import { setLogSinks } from '@/logging/logger';
import { followInNetwork } from '@/network/follow';
import type { TimetableResponse } from '@/network/timetable';
import type { Network } from '@/network/types';
import { vehicle } from '@/onboard/__fixtures__/vehicle';
import { answer, refresh, startSession, tripIsOver, type Answer, type OnBoardSession, type Question } from '@/onboard/session';
import type { Following } from '@/onboard/vehicle';

const DAY = '2026-11-16';
const birkelandsskiftet = stop('Birkelandsskiftet');
const mohlenpris = stop('Møhlenpris');
const busstasjonen = stop('Bergen busstasjon');
// Home, as the app has it: the trip from work ends at this stop.
const krokasskiftet = { id: 'NSR:StopPlace:32541', name: 'Krokåsskiftet' };

let built = 0;
/** A network of four stops far apart and three lines. A new one each time, so that no timetable is kept from another test. */
const network = (): Network => ({
  builtAt: `test-${built++}`,
  date: DAY,
  lines: ['400', '410', '50E'],
  patterns: ['50E', '410', '400'].map((line) => ({ id: `pattern:${line}`, line, lineId: `line:${line}`, mode: 'bus', stops: [], arrive: [], depart: [] })),
  stops: [birkelandsskiftet, mohlenpris, busstasjonen, krokasskiftet].map((one, step) => ({ ...one, latitude: 60 + step * 0.01, longitude: 5 })),
  fastestSeconds: { toWork: null, fromWork: null },
  limits: { maxVehicles: 4, slowerFactor: 2.25, transferWalkMetres: 300, transferSeconds: 60, addressWalkMetres: 2000 },
});

/** The day's timetable as Entur gives it: the 50E, a 410 home from Møhlenpris, and a 400 home from the bus station. */
const timetable: TimetableResponse = {
  lines: [
    ['50E', [birkelandsskiftet, mohlenpris, busstasjonen], 'journey:50E', ['15:30:00', '15:57:00', '16:05:00']] as const,
    ['410', [mohlenpris, krokasskiftet], 'journey:a', ['16:02:30', '16:35:00']] as const,
    ['400', [busstasjonen, krokasskiftet], 'journey:c', ['16:10:00', '16:50:00']] as const,
  ].map(([publicCode, stops, id, times]) => ({
    publicCode,
    transportMode: 'bus',
    journeyPatterns: [
      {
        quays: stops.map((one) => ({ stopPlace: { id: one.id } })),
        serviceJourneysForDate: [{ id, passingTimes: times.map((time) => ({ departure: { time, dayOffset: 0 } })) }],
      },
    ],
  })),
};

const toJourneyResponse = (calls: JourneyCall[]): JourneyCallsResponse => ({
  serviceJourney: calls.length
    ? {
        id: calls[0].serviceJourneyId,
        line: { publicCode: calls[0].line, transportMode: calls[0].transportMode },
        estimatedCalls: calls.map((call) => ({
          aimedArrivalTime: call.aimedArrival,
          expectedArrivalTime: call.expectedArrival,
          actualArrivalTime: call.actualArrival,
          aimedDepartureTime: call.aimedDeparture,
          expectedDepartureTime: call.expectedDeparture,
          actualDepartureTime: call.actualDeparture,
          realtime: call.realtime,
          cancellation: call.cancelled,
          predictionInaccurate: call.predictionInaccurate,
          forBoarding: call.forBoarding,
          forAlighting: call.forAlighting,
          stopPositionInPattern: call.position,
          empiricalDelay: null,
          quay: { id: call.quayId, publicCode: call.platform, name: call.stopName, stopPlace: { id: call.stopPlaceId, name: call.stopName } },
          destinationDisplay: { frontText: call.destination },
        })),
      }
    : null,
});

/** Entur as on board in the network sees it: the timetable, the calls of a journey, and the forecast for several. */
function entur(journeys: JourneyCall[][]) {
  const asked: string[] = [];
  const callsOf = (id: unknown) => journeys.find((calls) => calls[0].serviceJourneyId === id) ?? [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const { query, variables } = JSON.parse(init.body as string) as { query: string; variables: Record<string, unknown> };
    let data: unknown;
    if (query.includes('NetworkTimetable')) {
      asked.push('timetable');
      // Each line is asked for once, in the request that has it.
      data = { lines: timetable.lines.filter((line) => (variables.ids as string[]).includes(`line:${line?.publicCode}`)) };
    } else if (query.includes('NetworkExpected')) {
      const ids = [...query.matchAll(/(j\d+): serviceJourney\(id: "([^"]+)"\)/g)].map((match) => [match[1], match[2]]);
      asked.push(`forecast ${ids.map(([, id]) => id).join(', ')}`);
      data = Object.fromEntries(
        ids.map(([alias, id]) => [
          alias,
          {
            estimatedCalls: callsOf(id).map((call) => ({
              quay: { publicCode: call.platform, stopPlace: { id: call.stopPlaceId } },
              aimedDepartureTime: call.aimedDeparture,
              expectedDepartureTime: call.expectedDeparture,
              actualDepartureTime: call.actualDeparture,
              cancellation: call.cancelled,
            })),
          },
        ]),
      );
    } else {
      asked.push(`journey ${String(variables.id)}`);
      data = toJourneyResponse(callsOf(variables.id));
    }
    return { ok: true, status: 200, json: async () => ({ data }) } as Response;
  }) as unknown as typeof fetch;
  return { asked, fetchImpl };
}

function card(trip: PlannedTrip): string[] {
  return [
    `Fremme ${formatClock(trip.arrival)}`,
    ...trip.rows.slice(1).flatMap((row) => (row.kind === 'ride' ? [`${row.line} ${row.from.name}${row.fromPlatform ? ` ${row.fromPlatform}` : ''} ${formatMargin(row.transfer!.marginSeconds)}`] : [])),
  ];
}

/** The 50E, forecast at Møhlenpris at 16:00:42. */
const the50E = (options: Parameters<typeof vehicle>[3] = { left: 1 }) =>
  vehicle('50E', '50E', [[birkelandsskiftet, '15:30'], [mohlenpris, '15:57', { expected: '16:00:42' }], [busstasjonen, '16:05']], options);
/** The 410 home, a minute late from Møhlenpris, from platform S. */
const the410 = (options: Parameters<typeof vehicle>[3] = { started: false }) =>
  vehicle('a', '410', [[mohlenpris, '16:02:30', { expected: '16:03:30', platform: 'S' }], [krokasskiftet, '16:35', { expected: '16:36' }]], options);
const the400 = vehicle('c', '400', [[busstasjonen, '16:10'], [krokasskiftet, '16:50']], { started: false });
const on50E: Following = { serviceJourneyId: 'journey:50E', date: DAY, boardedAt: birkelandsskiftet.id };

beforeEach(() => setLogSinks([]));

describe('followInNetwork', () => {
  it('asks Entur for the timetable, the journey, and the forecast of the vehicles in the cards', async () => {
    const { asked, fetchImpl } = entur([the50E(), the410(), the400]);
    const plan = await followInNetwork(network(), 'fromWork', on50E, new Date(at('15:40')), { entur: { fetchImpl } });
    expect(asked).toEqual(['timetable', 'journey journey:50E', 'forecast journey:a, journey:c']);
    expect(plan.engine).toBe('network');
    expect(plan.vehicle).toMatchObject({ line: '50E', destination: 'Bergen busstasjon', live: true });
  });

  it('counts with the forecast of the vehicle to change to: its delay, and its platform', async () => {
    const { fetchImpl } = entur([the50E(), the410(), the400]);
    const plan = await followInNetwork(network(), 'fromWork', on50E, new Date(at('15:40')), { entur: { fetchImpl } });
    // 16:00:42 to 16:03:30, not to the 16:02:30 of the timetable, and home a minute late.
    expect(plan.trips.map(card)).toEqual([['Fremme 16:36', '410 Møhlenpris S 2:48'], ['Fremme 16:50', '400 Bergen busstasjon 5:00']]);
  });

  it('keeps the timetable for a vehicle Entur has no forecast for, and asks about it once', async () => {
    const { asked, fetchImpl } = entur([the50E(), the400]);
    const plan = await followInNetwork(network(), 'fromWork', on50E, new Date(at('15:40')), { entur: { fetchImpl } });
    expect(plan.trips.map(card)[0]).toEqual(['Fremme 16:35', '410 Møhlenpris 1:48']);
    expect(asked.filter((one) => one.startsWith('forecast'))).toHaveLength(1);
  });

  it('fetches the timetable once for a day, and not again at the next look', async () => {
    const { asked, fetchImpl } = entur([the50E(), the410(), the400]);
    const same = network();
    await followInNetwork(same, 'fromWork', on50E, new Date(at('15:40')), { entur: { fetchImpl } });
    await followInNetwork(same, 'fromWork', on50E, new Date(at('15:41')), { entur: { fetchImpl } });
    expect(asked.filter((one) => one === 'timetable')).toHaveLength(1);
  });

  it('gives no vehicle for a journey Entur does not know', async () => {
    const { fetchImpl } = entur([the410(), the400]);
    const plan = await followInNetwork(network(), 'fromWork', on50E, new Date(at('15:40')), { entur: { fetchImpl } });
    expect(plan).toMatchObject({ vehicle: null, trips: [], activePlan: null });
  });

  it('throws when Entur cannot be reached', async () => {
    const fetchImpl = (async () => ({ ok: false, status: 503, json: async () => ({}) }) as Response) as unknown as typeof fetch;
    await expect(followInNetwork(network(), 'fromWork', on50E, new Date(at('15:40')), { entur: { fetchImpl } })).rejects.toThrow();
  });
});

describe('a trip on board planned in the route network', () => {
  const yes = (question: Question, time: string): Answer => ({ question, yes: true, source: 'traveller', at: at(time) });

  it('goes from boarding to the last stop by the questions, with nothing saved', async () => {
    const net = network();
    const look = (session: OnBoardSession, time: string, journeys: JourneyCall[][]) =>
      // No saved alternatives are given: reading them would throw in a test.
      refresh(session, new Date(at(time)), { network: net, entur: { fetchImpl: entur(journeys).fetchImpl } });

    const started = startSession('fromWork', { serviceJourneyId: 'journey:50E', date: DAY, boardedAt: birkelandsskiftet.id }, 'network');
    expect(started.engine).toBe('network');

    // On the 50E: the plan is the 410 from Møhlenpris.
    const riding = await look(started, '15:40', [the50E(), the410(), the400]);
    expect(card(riding.plan.activePlan!)).toEqual(['Fremme 16:36', '410 Møhlenpris S 2:48']);
    expect(riding.question).toBeNull();
    expect(riding.session.expected).toMatchObject({ alightAt: { name: 'Møhlenpris' }, next: { line: '410', serviceJourneyId: 'journey:a' } });

    // The 50E stands at Møhlenpris.
    const there = await look(riding.session, '16:00:50', [the50E({ left: 1, standing: true }), the410(), the400]);
    expect(there.question).toMatchObject({ kind: 'gotOff', stop: { name: 'Møhlenpris' } });

    // Got off: waiting, with the 410 still to come.
    const waiting = await look(answer(there.session, yes(there.question!, '16:00:55')), '16:01', [the50E({ left: 2 }), the410(), the400]);
    expect(waiting.plan.vehicle?.gotOff?.stop.name).toBe('Møhlenpris');
    expect(waiting.plan.trips.map(card)).toEqual([['Fremme 16:36', '410 Møhlenpris S 2:48']]);
    expect(waiting.question).toBeNull();

    // The 410 has left Møhlenpris.
    const left = await look(waiting.session, '16:04', [the50E({ left: 2 }), the410({ left: 1 }), the400]);
    expect(left.plan.trips).toEqual([]);
    expect(left.question).toMatchObject({ kind: 'boarded', vehicle: { line: '410', stop: { name: 'Møhlenpris' } } });

    // On it: the plan is to stay on to the last stop.
    const onward = await look(answer(left.session, yes(left.question!, '16:04:10')), '16:05', [the410({ left: 1 })]);
    expect(onward.session.following).toEqual({ serviceJourneyId: 'journey:a', date: DAY, boardedAt: mohlenpris.id });
    expect(onward.plan.vehicle).toMatchObject({ line: '410', destination: 'Krokåsskiftet' });
    expect(card(onward.plan.activePlan!)).toEqual(['Fremme 16:36']);
    // The look while the 410 was gone from the stop had no plan to hold on to, as with the saved alternatives.
    expect(onward.plan.planReason).toBe('first');

    // At Krokåsskiftet the trip ends.
    const home = await look(onward.session, '16:36:10', [the410({ left: 1, standing: true })]);
    expect(home.question).toMatchObject({ kind: 'gotOff', stop: { name: 'Krokåsskiftet' } });
    expect(tripIsOver(answer(home.session, yes(home.question!, '16:36:20')))).toBe(true);
  });

  it('throws when no route network is built', async () => {
    const started = startSession('fromWork', { serviceJourneyId: 'journey:50E', date: DAY, boardedAt: birkelandsskiftet.id }, 'network');
    await expect(refresh(started, new Date(at('15:40')), { network: null, entur: { fetchImpl: entur([the50E()]).fetchImpl } })).rejects.toThrow('No route network');
  });

  it('follows a one-off trip in the network it was found in, to where it ends', async () => {
    const ends = {
      from: { id: birkelandsskiftet.id, name: birkelandsskiftet.name, stopPlaceId: birkelandsskiftet.id },
      to: { id: busstasjonen.id, name: busstasjonen.name, stopPlaceId: busstasjonen.id },
    };
    const boarded = { serviceJourneyId: 'journey:50E', date: DAY, boardedAt: birkelandsskiftet.id };
    const started = startSession('oneOff', boarded, 'network', { ...network(), ends });
    const seen = await refresh(started, new Date(at('15:40')), { entur: { fetchImpl: entur([the50E(), the410(), the400]).fetchImpl } });
    expect(seen.plan.activePlan?.to).toEqual(busstasjonen);
    // What the trip is followed in stays with it from one look to the next.
    expect(seen.session.network?.ends).toEqual(ends);
  });

  it('does not plan a one-off trip in the network of the commutes', async () => {
    const started = startSession('oneOff', { serviceJourneyId: 'journey:50E', date: DAY, boardedAt: birkelandsskiftet.id }, 'network');
    await expect(refresh(started, new Date(at('15:40')), { entur: { fetchImpl: entur([the50E()]).fetchImpl } })).rejects.toThrow('No route network');
  });
});

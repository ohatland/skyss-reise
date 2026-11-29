import { at, stop } from '@/entur/__fixtures__/calls';
import type { StopCall, StopCallsResponse } from '@/entur/calls';
import type { JourneyCall, JourneyCallsResponse } from '@/entur/journey';
import { setLogSinks } from '@/logging/logger';
import { silentTwin, vehicle } from '@/onboard/__fixtures__/vehicle';
import { reportingTwin } from '@/onboard/follow';

const birkelandsskiftet = stop('Birkelandsskiftet');
const dolvik = stop('Dolvik');
const mohlenpris = stop('Møhlenpris');
const busstasjonen = stop('Bergen busstasjon');

const toJourneyResponse = (calls: JourneyCall[]): JourneyCallsResponse => ({
  serviceJourney: {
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
  },
});

const toStopResponse = (calls: StopCall[]): StopCallsResponse => ({
  stopPlaces: [...new Set(calls.map((call) => call.stopPlaceId))].map((id) => ({
    id,
    estimatedCalls: calls
      .filter((call) => call.stopPlaceId === id)
      .map((call) => ({
        date: call.date,
        aimedArrivalTime: call.aimedArrival,
        expectedArrivalTime: call.expectedArrival,
        aimedDepartureTime: call.aimedDeparture,
        expectedDepartureTime: call.expectedDeparture,
        realtime: call.realtime,
        cancellation: call.cancelled,
        predictionInaccurate: call.predictionInaccurate,
        forBoarding: call.forBoarding,
        forAlighting: call.forAlighting,
        stopPositionInPattern: call.position,
        empiricalDelay: null,
        quay: { id: call.quayId, publicCode: call.platform },
        destinationDisplay: { frontText: call.destination },
        serviceJourney: { id: call.serviceJourneyId, line: { publicCode: call.line, transportMode: call.transportMode } },
        serviceJourneyEstimatedCalls: { first: { actualDepartureTime: call.started ? call.aimedDeparture : null } },
      })),
  })),
});

/** Entur as the search for a twin sees it: the ids of the lines, what calls at the last stop, and the other journeys. */
function entur(others: JourneyCall[][]) {
  const asked: { operation: string; variables: Record<string, unknown> }[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const { query, variables } = JSON.parse(init.body as string) as { query: string; variables: Record<string, unknown> };
    const operation = query.includes('serviceJourney(') ? 'journey' : query.includes('lines(') ? 'lines' : 'calls';
    asked.push({ operation, variables });
    const data =
      operation === 'journey'
        ? toJourneyResponse(others.find((other) => other[0].serviceJourneyId === variables.id)!)
        : operation === 'lines'
          ? { lines: (variables.codes as string[]).map((code) => ({ id: `SKY:Line:${code}`, publicCode: code })) }
          : toStopResponse(others.flatMap((other) => other.slice(1)));
    return { ok: true, status: 200, json: async () => ({ data }) } as Response;
  }) as unknown as typeof fetch;
  return { asked, fetchImpl };
}

beforeEach(() => setLogSinks([]));

describe('a departure Entur lists twice', () => {
  const visits = (late: boolean): Parameters<typeof vehicle>[2] => [
    [birkelandsskiftet, '15:30'],
    [mohlenpris, '15:57', late ? { expected: '16:01' } : {}],
    [busstasjonen, '16:05', late ? { expected: '16:09' } : {}],
  ];
  /**
   * The journey a card may hold: Entur has set its real-time flag, but it stays on the timetable, with the
   * timetable filled in as the arrival at the stops it should have passed. As seen on 14 November 2026.
   */
  const silent = silentTwin(vehicle('50E', '50E', visits(false)), at('15:40'));
  /** The journey that reports: the same timetable, four minutes late. */
  const reporting = vehicle('50E-twin', '50E', visits(true), { left: 1 });
  const twinOf = (journey: JourneyCall[], now: string, others: JourneyCall[][]) => {
    const fake = entur(others);
    return reportingTwin(journey, new Date(at(now)), { fetchImpl: fake.fetchImpl }).then((twin) => ({ twin, asked: fake.asked }));
  };

  it('gives the journey that reports, found at the last stop by line, platform and timetable', async () => {
    const { twin, asked } = await twinOf(silent, '15:40', [reporting]);

    expect(twin?.map((call) => call.serviceJourneyId)).toEqual(['journey:50E-twin', 'journey:50E-twin', 'journey:50E-twin']);
    expect(twin?.[1]).toMatchObject({ stopPlaceId: mohlenpris.id, expectedArrival: at('16:01') });
    expect(asked.map((one) => one.operation)).toEqual(['lines', 'calls', 'journey']);
    expect(asked[1].variables).toMatchObject({ ids: ['stop:Bergen busstasjon'], lines: ['SKY:Line:50E'] });
    expect(asked[2].variables).toEqual({ id: 'journey:50E-twin', date: '2026-11-16' });
  });

  it('gives none when no other journey with its timetable is under way', async () => {
    // Another 50E is under way, ten minutes later.
    const later = vehicle('50E-later', '50E', [[birkelandsskiftet, '15:40'], [mohlenpris, '16:07'], [busstasjonen, '16:15']], { left: 1 });
    expect((await twinOf(silent, '15:45', [later])).twin).toBeNull();

    // One with the same times at the last stop, but another way there, is not the same departure either.
    const otherWay = vehicle('50E-other', '50E', [[birkelandsskiftet, '15:30'], [dolvik, '15:45'], [busstasjonen, '16:05']], { left: 1 });
    expect((await twinOf(silent, '15:45', [otherWay])).twin).toBeNull();

    // A twin that has not started either says nothing about which of the two will report.
    const alsoSilent = silent.map((call) => ({ ...call, serviceJourneyId: 'journey:50E-twin' }));
    expect((await twinOf(silent, '15:45', [alsoSilent])).twin).toBeNull();
  });

  it('is not looked for before the journey should have started, or once it reports', async () => {
    const before = await twinOf(silentTwin(vehicle('50E', '50E', visits(false)), at('15:30:59')), '15:30:59', [reporting]);
    expect(before).toEqual({ twin: null, asked: [] });

    const reports = await twinOf(vehicle('50E', '50E', visits(true), { left: 1 }), '15:40', [reporting]);
    expect(reports).toEqual({ twin: null, asked: [] });
  });

  it('is not looked for for light rail, which never reports', async () => {
    const tram = vehicle('50E', '50E', visits(false), { left: 0, transportMode: 'tram', realtime: false });
    expect(await twinOf(tram, '15:40', [reporting])).toEqual({ twin: null, asked: [] });
  });
});

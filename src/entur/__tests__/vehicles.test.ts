import { ENTUR_VEHICLES_URL } from '@/config';
import { fetchJourneyVehicles, fetchVehiclePositions, toStopLocations, toVehiclePositions, type VehiclesResponse } from '@/entur/vehicles';
import { setLogSinks } from '@/logging/logger';

beforeEach(() => setLogSinks([]));

const vehicle = (line: string | null, overrides: Partial<NonNullable<VehiclesResponse['vehicles'][number]>> = {}) => ({
  vehicleId: `bus-${line}`,
  lastUpdated: '2026-11-28T19:15:26Z',
  delay: 264,
  bearing: 215.3,
  destinationName: 'Birkelandsskiftet',
  line: line === null ? null : { publicCode: line },
  serviceJourney: { id: `SKY:ServiceJourney:${line}`, date: '2026-11-28' },
  location: { latitude: 60.3856, longitude: 5.3192 },
  ...overrides,
});

describe('toVehiclePositions', () => {
  it('keeps the vehicles on the lines asked for, with position and delay', () => {
    const found = toVehiclePositions({ vehicles: [vehicle('50E'), vehicle('3'), null] }, ['50E', '410']);
    expect(found).toEqual([
      {
        vehicleId: 'bus-50E',
        line: '50E',
        destination: 'Birkelandsskiftet',
        serviceJourneyId: 'SKY:ServiceJourney:50E',
        date: '2026-11-28',
        latitude: 60.3856,
        longitude: 5.3192,
        bearing: 215.3,
        delaySeconds: 264,
        updatedAt: '2026-11-28T19:15:26Z',
      },
    ]);
  });

  it('leaves out a vehicle without a line or a position, and takes a missing delay as none', () => {
    const response = {
      vehicles: [
        vehicle(null),
        vehicle('410', { location: null }),
        vehicle('410', { location: { latitude: 0, longitude: 0 } }),
        vehicle('400', { delay: null }),
      ],
    };
    expect(toVehiclePositions(response, ['400', '410']).map((v) => [v.line, v.delaySeconds])).toEqual([['400', 0]]);
  });

  it('keeps the latest report of a vehicle that is listed twice', () => {
    const response = {
      vehicles: [
        vehicle('400', { vehicleId: 'bus', lastUpdated: '2026-11-28T19:15:00Z', destinationName: 'Bergen busstasjon' }),
        vehicle('400', { vehicleId: 'bus', lastUpdated: '2026-11-28T19:15:30Z', destinationName: 'Ravnanger terminal' }),
      ],
    };
    expect(toVehiclePositions(response, ['400']).map((v) => v.destination)).toEqual(['Ravnanger terminal']);
  });
  it('gives every line when no lines are asked for', () => {
    const found = toVehiclePositions({ vehicles: [vehicle('50E'), vehicle('3', { vehicleId: 'other' }), null] }, null);
    expect(found.map((v) => v.line).sort()).toEqual(['3', '50E']);
  });
});

describe('fetchVehiclePositions', () => {
  it("asks Entur's vehicle service for Skyss' vehicles, and nothing when there are no lines", async () => {
    const asked: { url: string; body: { variables: unknown } }[] = [];
    const fetchImpl = (async (url: string, init: { body: string }) => {
      asked.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ data: { vehicles: [vehicle('410')] } }) };
    }) as unknown as typeof fetch;

    expect(await fetchVehiclePositions([], { fetchImpl })).toEqual([]);
    expect(asked).toEqual([]);

    const found = await fetchVehiclePositions(['410'], { fetchImpl });
    expect(found.map((v) => v.line)).toEqual(['410']);
    expect(asked[0].url).toBe(ENTUR_VEHICLES_URL);
    expect(asked[0].body.variables).toEqual({ codespace: 'SKY', maxAge: 'PT2M' });
  });
});

describe('fetchJourneyVehicles', () => {
  it('asks for the vehicles of the given journeys alone, each once, and for nothing when there are none', async () => {
    const asked: { url: string; body: { variables: unknown } }[] = [];
    const fetchImpl = (async (url: string, init: { body: string }) => {
      asked.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ data: { vehicles: [vehicle('410')] } }) };
    }) as unknown as typeof fetch;

    expect(await fetchJourneyVehicles([], { fetchImpl })).toEqual([]);
    expect(asked).toEqual([]);

    const found = await fetchJourneyVehicles(['SKY:ServiceJourney:1', 'SKY:ServiceJourney:2', 'SKY:ServiceJourney:1'], { fetchImpl });
    expect(found.map((v) => v.line)).toEqual(['410']);
    expect(asked[0].url).toBe(ENTUR_VEHICLES_URL);
    expect(asked[0].body.variables).toEqual({ journeys: [{ id: 'SKY:ServiceJourney:1' }, { id: 'SKY:ServiceJourney:2' }], maxAge: 'PT2M' });
  });
});

describe('toStopLocations', () => {
  it('keeps the stops Entur knows the place of', () => {
    expect(
      toStopLocations({
        stopPlaces: [{ id: 'NSR:StopPlace:1', name: 'Møhlenpris', latitude: 60.38, longitude: 5.32 }, null, { id: 'NSR:StopPlace:2', name: 'Uten sted', latitude: null, longitude: null }],
      }),
    ).toEqual([{ id: 'NSR:StopPlace:1', name: 'Møhlenpris', latitude: 60.38, longitude: 5.32 }]);
  });
});

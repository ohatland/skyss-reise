import { fetchJourneySections, journeyGeometryQuery, toJourneySections, type JourneyGeometryResponse } from '@/entur/geometry';
import { setLogSinks } from '@/logging/logger';

beforeEach(() => setLogSinks([]));

const geometry = (from: string | null, to: string | null, points: string | null) => ({
  fromQuay: from ? { stopPlace: { id: from } } : null,
  toQuay: to ? { stopPlace: { id: to } } : null,
  pointsOnLink: points === null ? null : { points },
});

// Two points: 38.5,-120.2 and 40.7,-120.95.
const LINE = '_p~iF~ps|U_ulLnnqC';

describe('toJourneySections', () => {
  it('gives the sections of each journey with their points, by the journey', () => {
    const response: JourneyGeometryResponse = {
      j0: { journeyPattern: { stopToStopGeometries: [geometry('stop:a', 'stop:b', LINE), geometry('stop:b', 'stop:c', LINE)] } },
      j1: { journeyPattern: { stopToStopGeometries: [geometry('stop:c', 'stop:d', LINE)] } },
    };
    const found = toJourneySections(response, ['SJ:1', 'SJ:2']);
    expect(found.get('SJ:1')).toEqual([
      { from: 'stop:a', to: 'stop:b', points: [{ latitude: 38.5, longitude: -120.2 }, { latitude: 40.7, longitude: -120.95 }] },
      { from: 'stop:b', to: 'stop:c', points: [{ latitude: 38.5, longitude: -120.2 }, { latitude: 40.7, longitude: -120.95 }] },
    ]);
    expect(found.get('SJ:2')).toHaveLength(1);
  });

  it('leaves out a journey Entur does not know or has no way for', () => {
    const response: JourneyGeometryResponse = { j0: null, j1: { journeyPattern: null }, j2: { journeyPattern: { stopToStopGeometries: [] } } };
    expect(toJourneySections(response, ['SJ:1', 'SJ:2', 'SJ:3']).size).toBe(0);
  });

  it('keeps a section without points empty, and drops one without its stops', () => {
    const response: JourneyGeometryResponse = { j0: { journeyPattern: { stopToStopGeometries: [geometry('stop:a', 'stop:b', null), geometry(null, 'stop:c', LINE), null] } } };
    expect(toJourneySections(response, ['SJ:1']).get('SJ:1')).toEqual([{ from: 'stop:a', to: 'stop:b', points: [] }]);
  });
});

describe('fetchJourneySections', () => {
  it('asks for every journey once, in one request', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { j0: null, j1: null } }) })) as unknown as typeof fetch;
    await fetchJourneySections(['SJ:1', 'SJ:2', 'SJ:1'], { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchImpl as unknown as jest.Mock).mock.calls[0][1].body);
    expect(body.variables).toEqual({ id0: 'SJ:1', id1: 'SJ:2' });
    expect(body.query).toBe(journeyGeometryQuery(2));
    expect(body.query).toContain('j1: serviceJourney(id: $id1)');
  });

  it('asks for nothing when there are no journeys', async () => {
    const fetchImpl = jest.fn() as unknown as typeof fetch;
    expect((await fetchJourneySections([], { fetchImpl })).size).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

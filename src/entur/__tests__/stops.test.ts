import { searchPlaces, toPlaces } from '@/entur/stops';
import { setLogSinks, type LogProperties } from '@/logging/logger';

const feature = (id: string, name: string, category: string[], latitude = 60.39, longitude = 5.32) => ({
  properties: { id, name, label: `${name}, Bergen`, locality: 'Bergen', category },
  geometry: { coordinates: [longitude, latitude] },
});

const logged: { name: string; properties: LogProperties }[] = [];
beforeEach(() => {
  logged.length = 0;
  setLogSinks([{ event: (name, properties) => logged.push({ name, properties }), error: (_error, properties) => logged.push({ name: 'error', properties }) }]);
});

describe('toPlaces', () => {
  it('has stops and addresses with where they are, and no shops, districts or groups of stops', () => {
    expect(
      toPlaces({
        features: [
          feature('NSR:StopPlace:1', 'Torget', ['onstreetBus']),
          feature('256', 'Torget 1', ['vegadresse']),
          feature('KVE:TopographicPlace:4601-Torget', 'Torget', ['street']),
          feature('OSM:TopographicPlace:9', 'Torget kafé', ['poi', 'cafe']),
          feature('513840', 'Åsane', ['bydel']),
          feature('NSR:GroupOfStopPlaces:7', 'Bergen', ['GroupOfStopPlaces']),
          { properties: { id: '257', name: 'Torget 2', category: ['vegadresse'] } },
        ],
      }),
    ).toEqual([
      { id: 'NSR:StopPlace:1', name: 'Torget', municipality: 'Bergen', stopPlaceId: 'NSR:StopPlace:1', coordinates: { latitude: 60.39, longitude: 5.32 } },
      { id: '256', name: 'Torget 1', municipality: 'Bergen', coordinates: { latitude: 60.39, longitude: 5.32 } },
      { id: 'KVE:TopographicPlace:4601-Torget', name: 'Torget', municipality: 'Bergen', coordinates: { latitude: 60.39, longitude: 5.32 } },
    ]);
  });

  it('has stops with one name at one place once, and those far apart each', () => {
    const places = toPlaces({
      features: [
        feature('NSR:StopPlace:1', 'Terminalen', ['busStation']),
        feature('NSR:StopPlace:2', 'Terminalen', ['onstreetTram'], 60.391),
        feature('NSR:StopPlace:3', 'Terminalen', ['onstreetBus'], 61),
      ],
    });
    expect(places.map((place) => place.id)).toEqual(['NSR:StopPlace:1', 'NSR:StopPlace:3']);
  });
});

describe('searchPlaces', () => {
  it('sends the text and nothing about the traveller, and does not log the text', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      return { ok: true, status: 200, json: async () => ({ features: [feature('256', 'Torget 1', ['vegadresse'])] }) };
    }) as unknown as typeof fetch;
    expect(await searchPlaces(' Torget 1 ', { fetchImpl })).toHaveLength(1);
    expect([...new URL(asked[0]).searchParams.keys()].sort()).toEqual(['boundary.county_ids', 'layers', 'size', 'text']);
    expect(new URL(asked[0]).searchParams.get('text')).toBe('Torget 1');
    expect(JSON.stringify(logged)).not.toContain('Torget');
  });

  it('asks for nothing until there are two letters', async () => {
    expect(await searchPlaces(' t ', { fetchImpl: jest.fn() as unknown as typeof fetch })).toEqual([]);
  });

  it('does not log the text when Entur fails', async () => {
    const fetchImpl = (async () => ({ ok: false, status: 500 })) as unknown as typeof fetch;
    await expect(searchPlaces('Torget', { fetchImpl })).rejects.toThrow('500');
    expect(JSON.stringify(logged)).not.toContain('Torget');
  });
});

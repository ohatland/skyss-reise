import { enturQuery, type EnturQueryOptions } from '@/entur/client';
import type { Point } from '@/network/geometry';

/** A variant of a line as Entur lists it: the stop places it calls at, in order. */
export interface LinePattern {
  id: string;
  line: string;
  lineId: string;
  mode: string;
  stops: string[];
}

const LINES_QUERY = `
  query NetworkLines($authorities: [String]) {
    lines(authorities: $authorities) {
      id
      publicCode
      transportMode
      journeyPatterns { id quays { stopPlace { id latitude longitude } } }
    }
  }
`;

export interface LinesResponse {
  lines: ({
    id: string;
    publicCode: string | null;
    transportMode: string | null;
    journeyPatterns: ({
      id: string;
      quays: ({ stopPlace: { id: string; latitude: number | null; longitude: number | null } | null } | null)[];
    } | null)[];
  } | null)[];
}

/** The variants, and where the stop places they call at are. */
export interface LineNetwork {
  patterns: LinePattern[];
  points: Map<string, Point>;
}

/**
 * Every variant with a line code, its stop places in order, a stop place the
 * vehicle calls at twice in a row counted once. A stop place Entur does not
 * place on the map is left out.
 */
export function toLineNetwork(response: LinesResponse): LineNetwork {
  const points = new Map<string, Point>();
  const patterns = response.lines.flatMap((line) => {
    if (!line?.publicCode) return [];
    return line.journeyPatterns.flatMap((pattern) => {
      if (!pattern) return [];
      const stops: string[] = [];
      for (const quay of pattern.quays) {
        const place = quay?.stopPlace;
        if (!place || typeof place.latitude !== 'number' || typeof place.longitude !== 'number') continue;
        points.set(place.id, { latitude: place.latitude, longitude: place.longitude });
        if (stops[stops.length - 1] !== place.id) stops.push(place.id);
      }
      return stops.length > 1
        ? [{ id: pattern.id, line: line.publicCode!, lineId: line.id, mode: line.transportMode ?? 'bus', stops }]
        : [];
    });
  });
  return { patterns, points };
}

/**
 * Every variant of every line of the given authorities, with where their stop
 * places are: about 350 kB over the wire for Skyss, 9 MB unpacked. The stops
 * are taken from the lines and not from a search by area, which leaves out
 * about a hundred of the stop places the lines call at around Bergen.
 */
export async function fetchLineNetwork(authorities: string[], options: EnturQueryOptions = {}): Promise<LineNetwork> {
  return toLineNetwork(await enturQuery<LinesResponse>('network_lines', LINES_QUERY, { authorities }, options));
}

const NAMED_LINES_QUERY = LINES_QUERY.replace('NetworkLines($authorities: [String])', 'NetworkNamedLines($name: String)').replace('lines(authorities: $authorities)', 'lines(name: $name)');

/**
 * Every variant of the lines with the text in their name, whoever runs them:
 * "Flybuss" gives the airport coaches of the whole country, a few dozen lines.
 */
export async function fetchLinesNamed(name: string, options: EnturQueryOptions = {}): Promise<LineNetwork> {
  return toLineNetwork(await enturQuery<LinesResponse>('network_named_lines', NAMED_LINES_QUERY, { name }, options));
}

const JOURNEYS_QUERY = `
  query NetworkJourneys($ids: [ID], $date: Date) {
    lines(ids: $ids) { journeyPatterns { id serviceJourneysForDate(date: $date) { id } } }
  }
`;

interface JourneysResponse {
  lines: ({ journeyPatterns: ({ id: string; serviceJourneysForDate: { id: string }[] | null } | null)[] } | null)[];
}

/** For each variant that runs on the date, one of its journeys: the one in the middle of the day's list. */
export function toSampleJourneys(response: JourneysResponse): Map<string, string> {
  const samples = new Map<string, string>();
  for (const line of response.lines) {
    for (const pattern of line?.journeyPatterns ?? []) {
      const journeys = pattern?.serviceJourneysForDate ?? [];
      if (pattern && journeys.length > 0) samples.set(pattern.id, journeys[Math.floor(journeys.length / 2)].id);
    }
  }
  return samples;
}

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** One journey per variant of the given lines that runs on the date, by the variant's id. */
export async function fetchSampleJourneys(lineIds: string[], date: string, options: EnturQueryOptions = {}): Promise<Map<string, string>> {
  const samples = new Map<string, string>();
  for (const ids of chunks(lineIds, 20)) {
    const response = await enturQuery<JourneysResponse>('network_journeys', JOURNEYS_QUERY, { ids, date }, options);
    for (const [pattern, journey] of toSampleJourneys(response)) samples.set(pattern, journey);
  }
  return samples;
}

/** When a journey passes a stop place, in seconds from midnight of its service date. */
export interface Passing {
  stop: string;
  arrive: number;
  depart: number;
}

interface PassingTimeResponse {
  quay: { stopPlace: { id: string } | null } | null;
  arrival: { time: string; dayOffset: number | null } | null;
  departure: { time: string; dayOffset: number | null } | null;
}

const seconds = (at: { time: string; dayOffset: number | null }): number => {
  const [hours, minutes, secs = 0] = at.time.split(':').map(Number);
  return (at.dayOffset ?? 0) * 86400 + hours * 3600 + minutes * 60 + secs;
};

export function toPassings(times: PassingTimeResponse[]): Passing[] {
  return times.flatMap((time) => {
    const stop = time.quay?.stopPlace?.id;
    const at = time.arrival ?? time.departure;
    const leaves = time.departure ?? time.arrival;
    return stop && at && leaves ? [{ stop, arrive: seconds(at), depart: seconds(leaves) }] : [];
  });
}

/** The timetable of each of the given journeys, by the journey's id. Asked for twenty at a time. */
export async function fetchPassings(journeyIds: string[], options: EnturQueryOptions = {}): Promise<Map<string, Passing[]>> {
  const passings = new Map<string, Passing[]>();
  for (const ids of chunks(journeyIds, 20)) {
    const fields = 'passingTimes { quay { stopPlace { id } } arrival { time dayOffset } departure { time dayOffset } }';
    const query = `query NetworkPassings { ${ids.map((id, i) => `j${i}: serviceJourney(id: ${JSON.stringify(id)}) { ${fields} }`).join(' ')} }`;
    const response = await enturQuery<Record<string, { passingTimes: PassingTimeResponse[] } | null>>('network_passings', query, {}, options);
    ids.forEach((id, i) => passings.set(id, toPassings(response[`j${i}`]?.passingTimes ?? [])));
  }
  return passings;
}

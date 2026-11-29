import { decodePolyline, type StopSection } from '@/core/trip-map';
import { enturQuery, type EnturQueryOptions } from '@/entur/client';

/**
 * The way a journey drives, stop to stop, from the journey planner: the
 * journey's pattern has one encoded line per pair of stops that follow each
 * other (`JourneyPattern.stopToStopGeometries`).
 */
const FIELDS = 'journeyPattern { stopToStopGeometries { fromQuay { stopPlace { id } } toQuay { stopPlace { id } } pointsOnLink { points } } }';

interface JourneyGeometry {
  journeyPattern: {
    stopToStopGeometries:
      | ({
          fromQuay: { stopPlace: { id: string } | null } | null;
          toQuay: { stopPlace: { id: string } | null } | null;
          pointsOnLink: { points: string | null } | null;
        } | null)[]
      | null;
  } | null;
}

/** The answer: one journey per alias `j0`, `j1`, …, in the order asked for. Null for a journey Entur does not know. */
export type JourneyGeometryResponse = Record<string, JourneyGeometry | null>;

/** One query for all the journeys, each under an alias of its own. */
export function journeyGeometryQuery(count: number): string {
  const indexes = Array.from({ length: count }, (_, index) => index);
  return `query JourneyGeometry(${indexes.map((index) => `$id${index}: String!`).join(', ')}) {
    ${indexes.map((index) => `j${index}: serviceJourney(id: $id${index}) { ${FIELDS} }`).join('\n    ')}
  }`;
}

/**
 * The sections of each journey, by the journey's id. A journey Entur gives no
 * way for is left out, and a section without points is kept empty, so that
 * the way is not drawn across the hole.
 */
export function toJourneySections(response: JourneyGeometryResponse, journeyIds: string[]): Map<string, StopSection[]> {
  const found = new Map<string, StopSection[]>();
  journeyIds.forEach((id, index) => {
    const geometries = response[`j${index}`]?.journeyPattern?.stopToStopGeometries;
    if (!geometries?.length) return;
    const sections = geometries.flatMap((geometry): StopSection[] => {
      const [from, to] = [geometry?.fromQuay?.stopPlace?.id, geometry?.toQuay?.stopPlace?.id];
      if (!from || !to) return [];
      return [{ from, to, points: decodePolyline(geometry?.pointsOnLink?.points ?? '') }];
    });
    if (sections.length) found.set(id, sections);
  });
  return found;
}

/** The way each of the journeys drives, stop to stop. One request for all of them. */
export async function fetchJourneySections(journeyIds: string[], options: EnturQueryOptions = {}): Promise<Map<string, StopSection[]>> {
  const ids = [...new Set(journeyIds)];
  if (ids.length === 0) return new Map();
  const variables = Object.fromEntries(ids.map((id, index) => [`id${index}`, id]));
  return toJourneySections(await enturQuery<JourneyGeometryResponse>('journey_geometry', journeyGeometryQuery(ids.length), variables, options), ids);
}

import type { EnturQueryOptions } from '@/entur/client';
import type { SavedTrip, TripEnds } from '@/model/types';
import { buildNetwork, fetchLines, type BuildProgress } from '@/network/build';
import type { LineNetwork } from '@/network/entur';
import { isBuiltWith } from '@/network/lines';
import type { Network } from '@/network/types';
import { loadExcludedLines } from '@/storage/excluded-lines';
import { loadNetworkSummary, loadTrips, saveTripNetwork } from '@/storage/trips';

interface Options {
  entur?: EnturQueryOptions;
  onProgress?: (progress: BuildProgress) => void;
}

/** Builds the route network between the two places of a saved trip, without the lines the traveller never wants. Throws when Entur cannot be reached. */
export async function buildTripNetwork(ends: TripEnds, options: Options & { every?: LineNetwork } = {}): Promise<Network> {
  return buildNetwork({ ends, excluded: await loadExcludedLines(), entur: options.entur, onProgress: options.onProgress, every: options.every });
}

/**
 * The trips whose network was built with another list of lines the traveller
 * never wants than the one that stands. Told from what is noted of each
 * network, so that none of them is read.
 */
export async function staleTrips(trips: SavedTrip[]): Promise<SavedTrip[]> {
  const excluded = await loadExcludedLines();
  const stale: SavedTrip[] = [];
  for (const trip of trips) {
    const built = await loadNetworkSummary(trip.id);
    if (built && !isBuiltWith(built, excluded)) stale.push(trip);
  }
  return stale;
}

/**
 * Builds again the networks that were built with another list than the one
 * that stands, one trip at a time. A trip with no network is left with none,
 * and a trip deleted while its network was built gets none. How every line
 * runs is the same for all of them, and is fetched once. Throws when Entur
 * cannot be reached or storage cannot be written; the networks built until
 * then are saved.
 */
export async function rebuildStale(trips: SavedTrip[], options: Options = {}): Promise<void> {
  const stale = await staleTrips(trips);
  if (stale.length === 0) return;
  const every = await fetchLines(await loadExcludedLines(), options.entur);
  for (const trip of stale) {
    if (options.entur?.signal?.aborted) return;
    const network = await buildTripNetwork({ from: trip.from, to: trip.to }, { ...options, every });
    if (options.entur?.signal?.aborted) return;
    // Building takes seconds, and the traveller may have deleted the trip meanwhile.
    if (!(await loadTrips()).some((one) => one.id === trip.id)) continue;
    await saveTripNetwork(trip.id, network);
  }
}

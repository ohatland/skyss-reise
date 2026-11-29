import type { EnturQueryOptions } from '@/entur/client';
import type { SavedTrip, TripEnds } from '@/model/types';
import { buildNetwork, type BuildProgress } from '@/network/build';
import { isBuiltWith } from '@/network/lines';
import type { Network } from '@/network/types';
import { loadExcludedLines } from '@/storage/excluded-lines';
import { loadStoredTripNetwork, loadTrips, saveTripNetwork } from '@/storage/trips';

interface Options {
  entur?: EnturQueryOptions;
  onProgress?: (progress: BuildProgress) => void;
}

/** Builds the route network between the two places of a saved trip, without the lines the traveller never wants. Throws when Entur cannot be reached. */
export async function buildTripNetwork(ends: TripEnds, options: Options = {}): Promise<Network> {
  return buildNetwork({ ends, excluded: await loadExcludedLines(), entur: options.entur, onProgress: options.onProgress });
}

/** The trips whose network was built with another list of lines the traveller never wants than the one that stands. */
export async function staleTrips(trips: SavedTrip[]): Promise<SavedTrip[]> {
  const excluded = await loadExcludedLines();
  const stale: SavedTrip[] = [];
  for (const trip of trips) {
    const network = await loadStoredTripNetwork(trip.id);
    if (network && !isBuiltWith(network, excluded)) stale.push(trip);
  }
  return stale;
}

/**
 * Builds again the networks that were built with another list than the one
 * that stands, one trip at a time. A trip with no network is left with none,
 * and a trip deleted while its network was built gets none.
 * Throws when Entur cannot be reached or storage cannot be written; the
 * networks built until then are saved.
 */
export async function rebuildStale(trips: SavedTrip[], options: Options = {}): Promise<void> {
  for (const trip of await staleTrips(trips)) {
    const network = await buildTripNetwork({ from: trip.from, to: trip.to }, options);
    if (options.entur?.signal?.aborted) return;
    // Building takes seconds, and the traveller may have deleted the trip meanwhile.
    if (!(await loadTrips()).some((one) => one.id === trip.id)) continue;
    await saveTripNetwork(trip.id, network);
  }
}

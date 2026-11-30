import type { SearchIndex } from '@/network/search';

/** How soon the traveller can be at the target from each connection, and the connections by trip and by stop. */
export interface Bounds {
  /**
   * Per connection, when the traveller can be there who is on it. Infinity
   * where it leads nowhere in time. Exact with no less than no time for a
   * change, and otherwise never later than it is.
   */
  soonest: Float64Array;
  /** The connection that leaves a position of a trip. -1 past its last. */
  connectionOf: (trip: number, position: number) => number;
  /** The connections from each stop, in the order they leave: those of stop `s` from `stopStarts[s]` up to `stopStarts[s + 1]`. */
  stopStarts: Int32Array;
  stopConnections: Int32Array;
}

/**
 * Goes through the connections backwards, from the last that leaves by
 * `until`. From a connection the traveller can walk to the target, stay on, or
 * change at the stop it goes to or one within a walk of it: what each of those
 * gives is known by then, since they all leave later.
 */
export function boundsTo(index: SearchIndex, target: Map<number, number>, transferSeconds: number, until: number): Bounds {
  const { departs, arrives, walks } = index;
  const { trips } = index.timetable;
  const count = departs.length;
  const stopCount = walks.length;

  const tripStarts = new Int32Array(trips.length + 1);
  for (let t = 0; t < trips.length; t++) tripStarts[t + 1] = tripStarts[t] + trips[t].stops.length - 1;
  const numbers = new Int32Array(count);
  const stopStarts = new Int32Array(stopCount + 1);
  for (let i = 0; i < count; i++) {
    numbers[tripStarts[index.trip[i]] + index.position[i]] = i;
    stopStarts[index.from[i] + 1] += 1;
  }
  for (let stop = 0; stop < stopCount; stop++) stopStarts[stop + 1] += stopStarts[stop];
  const filled = stopStarts.slice();
  const stopConnections = new Int32Array(count);
  for (let i = 0; i < count; i++) stopConnections[filled[index.from[i]]++] = i;

  const soonest = new Float64Array(count).fill(Infinity);
  const onTrip = new Float64Array(trips.length).fill(Infinity);
  const walkHome = new Float64Array(stopCount).fill(Infinity);
  for (const [stop, seconds] of target) walkHome[stop] = seconds;
  // Per stop, the departures worth waiting for: each leaves before the one before it in the list and is there sooner.
  const leaves: number[][] = walks.map(() => []);
  const there: number[][] = walks.map(() => []);

  const from = (stop: number, ready: number): number => {
    const times = leaves[stop];
    // The last in the list leaves first and is there soonest.
    for (let k = times.length - 1; k >= 0; k--) if (times[k] >= ready) return there[stop][k];
    return Infinity;
  };

  for (let i = count - 1; i >= 0; i--) {
    if (departs[i] > until) continue;
    const t = index.trip[i];
    const stop = index.to[i];
    let best = onTrip[t];
    if (arrives[i] + walkHome[stop] < best) best = arrives[i] + walkHome[stop];
    const change = from(stop, arrives[i] + transferSeconds);
    if (change < best) best = change;
    for (const walk of walks[stop]) {
      const other = from(walk.to, arrives[i] + walk.seconds + transferSeconds);
      if (other < best) best = other;
    }
    if (best === Infinity) continue;
    soonest[i] = best;
    onTrip[t] = best;
    const at = there[index.from[i]];
    if (at.length === 0 || best < at[at.length - 1]) {
      at.push(best);
      leaves[index.from[i]].push(departs[i]);
    }
  }

  return {
    soonest,
    connectionOf: (trip, position) => (position < trips[trip].stops.length - 1 ? numbers[tripStarts[trip] + position] : -1),
    stopStarts,
    stopConnections,
  };
}

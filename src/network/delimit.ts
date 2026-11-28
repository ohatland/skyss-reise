import { walkLinks } from '@/network/geometry';
import type { Access, NetworkLimits, NetworkPattern, NetworkStop } from '@/network/types';

type Times = Map<string, number>;
type Links = Map<string, { to: string; seconds: number }[]>;

const lower = (times: Times, stop: string, seconds: number) => {
  if (seconds < (times.get(stop) ?? Infinity)) times.set(stop, seconds);
};

/**
 * Ready to board after getting off: at the same stop, or at one within
 * walking distance, with the time a change takes added.
 */
function afterChange(arrived: Times, links: Links, transferSeconds: number): Times {
  const ready: Times = new Map();
  for (const [stop, seconds] of arrived) {
    lower(ready, stop, seconds + transferSeconds);
    for (const link of links.get(stop) ?? []) lower(ready, link.to, seconds + link.seconds + transferSeconds);
  }
  return ready;
}

/** Where the traveller can be, and when at the earliest, after one more vehicle from where they are ready to board. */
function rideOnce(ready: Times, patterns: NetworkPattern[]): Times {
  const arrived: Times = new Map();
  for (const pattern of patterns) {
    let boarded = Infinity;
    for (let i = 0; i < pattern.stops.length; i++) {
      if (boarded < Infinity) lower(arrived, pattern.stops[i], boarded + pattern.arrive[i]);
      const at = ready.get(pattern.stops[i]);
      if (at !== undefined && at - pattern.depart[i] < boarded) boarded = at - pattern.depart[i];
    }
  }
  return arrived;
}

/** The same backwards: what is left to the target from each stop, when one more vehicle is taken from there. */
function rideOnceBack(left: Times, patterns: NetworkPattern[]): Times {
  const from: Times = new Map();
  for (const pattern of patterns) {
    let alighted = Infinity;
    for (let i = pattern.stops.length - 1; i >= 0; i--) {
      if (alighted < Infinity) lower(from, pattern.stops[i], alighted - pattern.depart[i]);
      const at = left.get(pattern.stops[i]);
      if (at !== undefined && at + pattern.arrive[i] < alighted) alighted = at + pattern.arrive[i];
    }
  }
  return from;
}

export interface Delimited {
  /** The lines that are part of some way through within the limits. */
  lines: Set<string>;
  /** The fastest way through with no waiting, in seconds. Null when there is no way through. */
  fastestSeconds: number | null;
}

/**
 * The lines that can be part of a trip from `origin` to `target`: those that
 * are ridden on some way through with at most `maxVehicles` vehicles that takes
 * no more than `slowerFactor` times the fastest, counted with no waiting.
 *
 * It does not list the ways through, of which there are thousands. For every
 * number of vehicles it works out how soon each stop can be reached and how
 * much is left from each stop, and a variant of a line is in when boarding it
 * somewhere and leaving it somewhere fits between the two within the limit.
 */
export function delimitLines(
  patterns: NetworkPattern[],
  stops: NetworkStop[],
  origin: Access,
  target: Access,
  limits: Pick<NetworkLimits, 'maxVehicles' | 'slowerFactor' | 'transferWalkMetres' | 'transferSeconds'>,
): Delimited {
  const links = walkLinks(stops, limits.transferWalkMetres);
  const vehicles = limits.maxVehicles;

  // ready[a]: when the traveller can board at each stop having ridden at most `a` vehicles.
  const ready: Times[] = [new Map(Object.entries(origin))];
  // arrived[a]: when they can be at each stop having ridden at most `a` vehicles, a >= 1.
  const arrived: Times[] = [new Map()];
  for (let a = 1; a <= vehicles; a++) {
    const now = rideOnce(ready[a - 1], patterns);
    for (const [stop, seconds] of arrived[a - 1]) lower(now, stop, seconds);
    arrived.push(now);
    const next = afterChange(now, links, limits.transferSeconds);
    for (const [stop, seconds] of ready[a - 1]) lower(next, stop, seconds);
    ready.push(next);
  }

  // left[b]: what is left to the target from being off a vehicle at each stop, with at most `b` more vehicles.
  const left: Times[] = [new Map(Object.entries(target))];
  for (let b = 1; b <= vehicles; b++) {
    const boarding = rideOnceBack(left[b - 1], patterns);
    const now: Times = new Map(left[b - 1]);
    for (const [stop, seconds] of boarding) {
      lower(now, stop, seconds + limits.transferSeconds);
      for (const link of links.get(stop) ?? []) lower(now, link.to, seconds + link.seconds + limits.transferSeconds);
    }
    left.push(now);
  }

  let fastest = Infinity;
  for (const [stop, seconds] of arrived[vehicles]) {
    const walk = target[stop];
    if (walk !== undefined && seconds + walk < fastest) fastest = seconds + walk;
  }
  if (fastest === Infinity) return { lines: new Set(), fastestSeconds: null };
  const limit = fastest * limits.slowerFactor;

  const lines = new Set<string>();
  for (const pattern of patterns) {
    if (lines.has(pattern.line)) continue;
    // With `a` vehicles before this one, `vehicles - a - 1` are left for after it.
    search: for (let a = 0; a < vehicles; a++) {
      const before = ready[a];
      const after = left[vehicles - a - 1];
      let boarded = Infinity;
      for (let i = 0; i < pattern.stops.length; i++) {
        if (boarded < Infinity) {
          const rest = after.get(pattern.stops[i]);
          if (rest !== undefined && boarded + pattern.arrive[i] + rest <= limit) {
            lines.add(pattern.line);
            break search;
          }
        }
        const at = before.get(pattern.stops[i]);
        if (at !== undefined && at - pattern.depart[i] < boarded) boarded = at - pattern.depart[i];
      }
    }
  }
  return { lines, fastestSeconds: fastest };
}

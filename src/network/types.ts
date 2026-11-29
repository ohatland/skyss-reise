import type { TripEnds } from '@/model/types';

/** A stop place in the network, with where it is. */
export interface NetworkStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

/**
 * One variant of a line: the stops it calls at in order, and when a vehicle
 * that leaves the first stop at zero arrives at and leaves each of them, in
 * seconds, by the timetable of one of its journeys.
 */
export interface NetworkPattern {
  id: string;
  /** The line as the traveller knows it: "410", "23E". */
  line: string;
  lineId: string;
  mode: string;
  stops: string[];
  arrive: number[];
  depart: number[];
}

/** Where a search starts or ends: a stop, and the walk between it and the address in seconds. */
export type Access = Record<string, number>;

/**
 * The route network: the lines that can be part of a trip between the two
 * addresses, as they run in the terrain, with no departure times. Built once,
 * and again when the timetable changes.
 */
export interface Network {
  /** When it was built, ISO 8601, and the date whose timetable the run times are from. */
  builtAt: string;
  date: string;
  /** The lines that are in, sorted. */
  lines: string[];
  patterns: NetworkPattern[];
  /** Every stop the patterns call at. */
  stops: NetworkStop[];
  /** The fastest way through in each direction with no waiting, in seconds. Null where there is none. */
  fastestSeconds: { toWork: number | null; fromWork: number | null };
  limits: NetworkLimits;
  /**
   * The two places the network is built between: those of a saved trip, or of
   * a one-off trip. `fastestSeconds.toWork` is the way from the first to the
   * second, and `fromWork` the way back. Absent in a network from before trips
   * could be saved, which is between the two places written in the code.
   */
  ends?: TripEnds;
  /** The lines the traveller never wants, as the list was when the network was built. Absent before there was a list. */
  excluded?: string[];
}

/** What decides which lines are in. */
export interface NetworkLimits {
  /** The most vehicles a trip may use. */
  maxVehicles: number;
  /** How much longer than the fastest way a way through may be, with no waiting counted. */
  slowerFactor: number;
  /** How far the traveller walks between two stops to change, in metres as the crow flies. */
  transferWalkMetres: number;
  /** The least time a change takes, in seconds. */
  transferSeconds: number;
  /** How far from an address a stop may be to start or end at, in metres as the crow flies. */
  addressWalkMetres: number;
}

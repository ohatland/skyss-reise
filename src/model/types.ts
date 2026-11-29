/** A stop place in Entur's register, or one of the traveller's own places. */
export interface StopRef {
  /** NSR stop place id, or `place:<id>` for home and work. */
  id: string;
  name: string;
}

/** Where a trip starts or ends: an address the traveller walks to and from, or a stop. */
export interface Place {
  id: string;
  name: string;
  coordinates?: { latitude: number; longitude: number };
  stopPlaceId?: string;
  /** The municipality, for a place found by a search. */
  municipality?: string;
  /** Every stop place that is this stop, where several share its name and are one to the traveller, such as at a terminal. */
  stopPlaceIds?: string[];
  /** The address, where the name is the traveller's own word for the place: "Jobb" is at "Lønningsflaten 22". */
  address?: string;
}

/**
 * A trip through a route network, by the way it goes and by what may be logged
 * of it. It names no place, so it can be logged as it is.
 *
 * - `toWork` and `fromWork`: the saved trip between the two places written in
 *   the code, as it is saved and turned round. The names are from when that
 *   was the only saved trip, and are kept so that the log reads as before.
 * - `out` and `back`: any other saved trip, as it is saved and turned round.
 *   Its places are the traveller's own, and what could tell them is not logged.
 * - `oneOff`: the one-off trip between two places picked on the front page.
 */
export type TripId = 'toWork' | 'fromWork' | 'out' | 'back' | 'oneOff';

/** A trip the traveller has saved: a name of their own, and the two places it goes between. */
export interface SavedTrip {
  id: string;
  name: string;
  from: Place;
  to: Place;
}

/** Where a trip starts and ends. */
export interface TripEnds {
  from: Place;
  to: Place;
}

export function placeRef(place: Place): StopRef {
  return { id: place.stopPlaceId ?? `place:${place.id}`, name: place.name };
}

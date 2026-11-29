import { STOPS } from '@/config';
import type { Place, SavedTrip, TripEnds, TripId } from '@/model/types';

/** Work is an address, so that walking to and from the stops is part of the trip. */
export const WORK: Place = {
  id: 'work',
  name: 'Jobb',
  address: 'Lønningsflaten 22',
  coordinates: { latitude: 60.283051, longitude: 5.242414 },
};

/** Home is the stop itself until a walking time from the door is set. */
export const HOME: Place = {
  id: 'home',
  name: 'Krokåsskiftet',
  stopPlaceId: STOPS.krokasskiftet,
};

/** Where the traveller is, as an end of a one-off trip. The coordinates are read from the phone when it is searched for. */
export const HERE: Place = { id: 'here', name: 'Min posisjon' };

/**
 * The trip the app began with, from when home and work were written in the
 * code. It is the first saved trip on a phone that has none, and the route
 * network built before trips could be saved is its network.
 */
export const COMMUTE: SavedTrip = { id: 'jobb', name: 'Jobb', from: HOME, to: WORK };

const samePoint = (a: Place, b: Place) => a.coordinates?.latitude === b.coordinates?.latitude && a.coordinates?.longitude === b.coordinates?.longitude;
const sameAs = (a: Place, b: Place) => a.id === b.id && a.stopPlaceId === b.stopPlaceId && samePoint(a, b);

/** Whether a trip is saved from work to home: between the two places written in the code, the other way round. */
export function isCommuteTurned(ends: TripEnds): boolean {
  return sameAs(ends.from, WORK) && sameAs(ends.to, HOME);
}

/**
 * Whether a trip goes between the two places written in the code, which are
 * public already, saved either way. Any other trip is between places of the
 * traveller's own.
 */
export function isCommuteInCode(ends: TripEnds): boolean {
  return (sameAs(ends.from, HOME) && sameAs(ends.to, WORK)) || isCommuteTurned(ends);
}

/**
 * The trip id of a saved trip, as it is saved or turned round. Between the two
 * places in the code it tells where the trip goes, whichever way it is saved:
 * `toWork` is always from home to work.
 */
export function tripIdOf(ends: TripEnds, back: boolean): TripId {
  if (isCommuteInCode(ends)) return back !== isCommuteTurned(ends) ? 'fromWork' : 'toWork';
  return back ? 'back' : 'out';
}

/**
 * Whether the trip goes the other way than its places are saved. `toWork` and
 * `fromWork` tell where the trip goes, so for the trip between the places in
 * the code saved from work to home, it is `toWork` that is the other way.
 */
export const isBack = (trip: TripId, saved?: TripEnds): boolean =>
  saved && isCommuteTurned(saved) && (trip === 'toWork' || trip === 'fromWork') ? trip === 'toWork' : trip === 'fromWork' || trip === 'back';

/** Whether the places of the trip are the traveller's own, so that nothing that could tell them is logged. */
export const isPrivate = (trip: TripId): boolean => trip !== 'toWork' && trip !== 'fromWork';

const TRIP_IDS: TripId[] = ['toWork', 'fromWork', 'out', 'back', 'oneOff'];

export const isTripId = (value: unknown): value is TripId => TRIP_IDS.includes(value as TripId);

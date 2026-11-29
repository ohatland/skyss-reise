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
}

export type TripTypeId = 'toWork' | 'fromWork';

/** Any trip the front page can show: one of the commutes, or the one-off trip between two places the traveller picks. */
export type TripId = TripTypeId | 'oneOff';

/** Where a trip starts and ends. */
export interface TripEnds {
  from: Place;
  to: Place;
}

export interface TripType {
  id: TripTypeId;
  label: string;
  from: Place;
  to: Place;
}

export function placeRef(place: Place): StopRef {
  return { id: place.stopPlaceId ?? `place:${place.id}`, name: place.name };
}

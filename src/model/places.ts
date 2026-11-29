import { STOPS } from '@/config';
import type { Place, TripType, TripTypeId } from '@/model/types';

/** Work is an address, so that walking to and from the stops is part of the trip. */
export const WORK: Place = {
  id: 'work',
  name: 'Jobb',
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

export const TRIP_TYPES: Record<TripTypeId, TripType> = {
  toWork: {
    id: 'toWork',
    label: 'Til jobb',
    from: HOME,
    to: WORK,
  },
  fromWork: {
    id: 'fromWork',
    label: 'Fra jobb',
    from: WORK,
    to: HOME,
  },
};

/**
 * Entur asks every consumer to identify itself in the ET-Client-Name header,
 * as "company-application". Set EXPO_PUBLIC_ENTUR_CLIENT_NAME to your own value.
 */
export const ENTUR_CLIENT_NAME = process.env.EXPO_PUBLIC_ENTUR_CLIENT_NAME ?? 'privat-reiseapp';

export const ENTUR_JOURNEY_PLANNER_URL = 'https://api.entur.io/journey-planner/v3/graphql';

/** Entur's service for where the vehicles are, with the delay they report. */
export const ENTUR_VEHICLES_URL = 'https://api.entur.io/realtime/v2/vehicles/graphql';

/** How often the map asks where the vehicles are. They report about every half minute. */
export const MAP_REFRESH_INTERVAL_MS = 15_000;

/**
 * Who the period ticket is valid with: Skyss (bus, light rail and boat) and Vy's
 * trains. The airport coach is private, and is fetched only when the traveller
 * has taken it off the list of lines they never want. The ticket's zone is
 * not checked, so a train leaving the zone would still be suggested.
 */
export const TICKET_AUTHORITIES = ['SKY:Authority:SKY', 'VYG:Authority:VYT'];

export const STOPS = {
  krokasskiftet: 'NSR:StopPlace:32541',
  birkelandsskiftet: 'NSR:StopPlace:58537',
  grana: 'NSR:StopPlace:29485',
  blomsterdalen: 'NSR:StopPlace:29492',
  kokstadskiftet: 'NSR:StopPlace:59582',
  bergenBusstasjon: 'NSR:StopPlace:30810',
  mohlenpris: 'NSR:StopPlace:30918',
  lagunen: 'NSR:StopPlace:59849',
  storavatnet: 'NSR:StopPlace:31984',
  kleppestoTerminal: 'NSR:StopPlace:30815',
  kleppestoBatkai: 'NSR:StopPlace:32539',
  strandkaiterminalen: 'NSR:StopPlace:59223',
} as const;

/** How often status screens refetch from Entur. */
export const REFRESH_INTERVAL_MS = 30_000;

/** How often the on-board screen looks at Entur: margins move faster with the traveller under way. */
export const ON_BOARD_REFRESH_INTERVAL_MS = 20_000;

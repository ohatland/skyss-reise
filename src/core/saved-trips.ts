import { osloDate } from '@/core/oslo-time';
import type { SavedTrip, TripEnds } from '@/model/types';
import type { Network } from '@/network/types';

const MONTHS = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];

/** "29. nov." for a moment, by the date in Norway. */
export function shortDate(iso: string): string {
  const [, month, day] = osloDate(new Date(iso)).split('-').map(Number);
  return `${day}. ${MONTHS[month - 1]}`;
}

/** The two places of a saved trip in a list: "Krokåsskiftet ↔ Lønningsflaten 22". A place the traveller has named is told by its address. */
export function placesLine(trip: TripEnds): string {
  return `${trip.from.address ?? trip.from.name} ↔ ${trip.to.address ?? trip.to.name}`;
}

/** What a list tells of the network of a trip: "94 linjer · bygget 29. nov.". */
export function networkLine(network: Pick<Network, 'lines' | 'builtAt'> | null): string {
  if (!network) return 'Rutenettet er ikke bygget';
  const lines = network.lines.length;
  return `${lines} ${lines === 1 ? 'linje' : 'linjer'} · bygget ${shortDate(network.builtAt)}`;
}

/** What a change to the places of a saved trip asks of its network. */
export type PlacesChange =
  /** The same two places the same way: the network stands. */
  | 'none'
  /** The same two places the other way: the network is turned round, and nothing is built. */
  | 'turned'
  /** Another place: a network is built. */
  | 'other';

export function placesChange(before: TripEnds | null, after: TripEnds): PlacesChange {
  if (!before) return 'other';
  if (before.from.id === after.from.id && before.to.id === after.to.id) return 'none';
  if (before.from.id === after.to.id && before.to.id === after.from.id) return 'turned';
  return 'other';
}

/** The network of a trip whose two places have changed ends: the same lines, the ways through the other way round. */
export function turnedNetwork(network: Network): Network {
  if (!network.ends) return network;
  const { toWork, fromWork } = network.fastestSeconds;
  return { ...network, ends: { from: network.ends.to, to: network.ends.from }, fastestSeconds: { toWork: fromWork, fromWork: toWork } };
}

/** Whether the lines lead from one place to the other either way. A trip with no way through is not worth saving. */
export function hasWay(network: Pick<Network, 'fastestSeconds'>): boolean {
  return network.fastestSeconds.toWork !== null || network.fastestSeconds.fromWork !== null;
}

/** The name a trip is saved with: the traveller's, or that of where it goes when they gave none. */
export function tripName(name: string, ends: TripEnds): string {
  return name.trim() || ends.to.name;
}

/** The saved trip with the id of a route parameter. Null for a new trip, and for one that is gone. */
export function tripOfRoute(trips: SavedTrip[], id: string | string[] | undefined): SavedTrip | null {
  return trips.find((trip) => trip.id === id) ?? null;
}

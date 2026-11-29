import { TICKET_AUTHORITIES } from '@/config';
import type { Network, NetworkPattern } from '@/network/types';

/**
 * The airport coach, as an entry in the list of lines the traveller never
 * wants. It stands for every line that is not run for the ticket's
 * authorities, whatever its code: FB50 and FB51 around Bergen.
 */
export const AIRPORT_COACH = 'Flybussen';

/** The list on a phone that has none: the airport coach, which the period ticket does not cover. */
export const DEFAULT_EXCLUDED: string[] = [AIRPORT_COACH];

/** "SKY" of "SKY:Authority:SKY" and of "SKY:Line:23". */
const codespace = (id: string): string => id.split(':')[0];
const TICKET_CODESPACES = new Set(TICKET_AUTHORITIES.map(codespace));

/** Whether the line is one the ticket does not cover. In a network the only such lines are the airport coaches. */
export const isAirportCoach = (line: Pick<NetworkPattern, 'lineId'>): boolean => !TICKET_CODESPACES.has(codespace(line.lineId));

const isCoachEntry = (entry: string): boolean => entry.toLowerCase() === AIRPORT_COACH.toLowerCase();

/** A line as it is kept in the list: "23e" is "23E", and the airport coach is written one way. Null for nothing. */
export function lineEntry(text: string): string | null {
  const entry = text.trim().replace(/\s+/g, ' ');
  if (!entry) return null;
  return isCoachEntry(entry) ? AIRPORT_COACH : entry.toUpperCase();
}

/** The list with a line added, each line once, the airport coach first and the rest as a timetable sorts them. */
export function withExcluded(list: string[], text: string): string[] {
  const entry = lineEntry(text);
  if (!entry || list.includes(entry)) return list;
  return sortExcluded([...list, entry]);
}

export function withoutExcluded(list: string[], entry: string): string[] {
  return list.filter((one) => one !== entry);
}

function sortExcluded(list: string[]): string[] {
  const lines = list.filter((entry) => entry !== AIRPORT_COACH).sort((a, b) => a.localeCompare(b, 'nb', { numeric: true }));
  return list.includes(AIRPORT_COACH) ? [AIRPORT_COACH, ...lines] : lines;
}

/** What is read from the phone as a list: strings only, each once. Null when it is no list. */
export function toExcluded(stored: unknown): string[] | null {
  if (!Array.isArray(stored)) return null;
  const entries = stored.flatMap((one) => (typeof one === 'string' ? (lineEntry(one) ?? []) : []));
  return sortExcluded([...new Set(entries)]);
}

/** Whether the traveller has said they never want this line. */
export function isExcluded(line: Pick<NetworkPattern, 'line' | 'lineId'>, excluded: string[]): boolean {
  return excluded.some((entry) => (entry === AIRPORT_COACH ? isAirportCoach(line) : entry === line.line.toUpperCase()));
}

/** Whether the airport coaches are to be fetched at all when a network is built. */
export const wantsAirportCoach = (excluded: string[]): boolean => !excluded.includes(AIRPORT_COACH);

/**
 * The network without the lines the traveller never wants, so that a line put
 * on the list is gone from every trip at once. The same network is given back
 * when none of its lines are on the list.
 */
export function withoutLines(network: Network, excluded: string[]): Network {
  const patterns = network.patterns.filter((pattern) => !isExcluded(pattern, excluded));
  if (patterns.length === network.patterns.length) return network;
  const left = new Set(patterns.map((pattern) => pattern.line));
  return { ...network, patterns, lines: network.lines.filter((line) => left.has(line)) };
}

/** The list a network was built with. One from before there was a list was built without the airport coach. */
export const excludedOf = (network: Pick<Network, 'excluded'>): string[] => network.excluded ?? DEFAULT_EXCLUDED;

/**
 * Whether the network was built with this list. If not, it is built again: a
 * line taken off the list is not in it, and which lines lead through may be
 * others without a line that was put on.
 */
export function isBuiltWith(network: Pick<Network, 'excluded'>, excluded: string[]): boolean {
  const built = excludedOf(network);
  return built.length === excluded.length && built.every((entry) => excluded.includes(entry));
}

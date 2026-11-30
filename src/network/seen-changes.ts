import type { PlannedTrip, RideRow } from '@/core/trips';
import type { Been } from '@/network/along';

/** How long the changes in the cards are remembered. */
export const CHANGES_KEPT_SECONDS = 60 * 60;

/** A stop a traveller is about to come to counts as come to: the arrival is a forecast. */
const ABOUT_TO_SECONDS = 60;

const seen = new Map<string, Map<string, Been>>();

const ms = (time: string) => new Date(time).getTime();

/**
 * Remembers where the trips shown on the front page change, and when the
 * traveller is there, so that one who has not said that they boarded can pick
 * the vehicle of a later leg after the card is gone. `key` tells one trip from
 * another, see `tripKey`. The first card is the trip the app told them to take,
 * and one it has told of once stays so. Kept in memory only, while the app is
 * open, and for the trip shown last alone.
 */
export function noteChanges(key: string, cards: PlannedTrip[], now: Date = new Date()): void {
  const changes = seen.get(key) ?? new Map<string, Been>();
  seen.clear();
  seen.set(key, changes);
  for (const [k, card] of cards.entries()) {
    const rides = card.rows.filter((row): row is RideRow => row.kind === 'ride');
    rides.slice(1).forEach((ride, i) => {
      const arriving = rides[i];
      const id = `${arriving.serviceJourneyId}|${arriving.date}|${ride.from.id}`;
      changes.set(id, { stopId: ride.from.id, at: arriving.arrival.expected, told: k === 0 || changes.get(id)?.told === true });
    });
  }
  for (const [id, change] of changes) if (ms(change.at) < now.getTime() - CHANGES_KEPT_SECONDS * 1000) changes.delete(id);
}

/** The changes remembered that the traveller may have come to within the last hour, the last one last. */
export function changesComeTo(key: string, now: Date = new Date()): Been[] {
  return [...(seen.get(key)?.values() ?? [])]
    .filter(({ at }) => ms(at) >= now.getTime() - CHANGES_KEPT_SECONDS * 1000 && ms(at) <= now.getTime() + ABOUT_TO_SECONDS * 1000)
    .sort((a, b) => ms(a.at) - ms(b.at));
}

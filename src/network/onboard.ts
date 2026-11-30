import { MISSED_GRACE_SECONDS, PLAN_MIN_MARGIN_SECONDS } from '@/core/transfer';
import { transferKey, transfersOf, transfersThatMayBeCaught } from '@/network/transfers';
import { holdsWithMargin, isComfortable, rankTrips, type PlannedTrip, type RideRow, type TripCard } from '@/core/trips';
import type { JourneyCall } from '@/entur/journey';
import type { TripEnds, TripId } from '@/model/types';
import { toTripCard } from '@/network/cards';
import { earliestFinder, headingOf, momentAt, secondsInto, type FoundRide, type SearchIndex } from '@/network/search';
import { oneOfEachRun } from '@/network/timetable';
import type { Access, NetworkStop } from '@/network/types';
import { cardsAroundPlan, heldFrom, type OnBoardPlan, type PlanMemory, type PlanReason } from '@/onboard/follow';
import { describeVehicle, follow, type Following } from '@/onboard/vehicle';

/** How long after the traveller is at a stop a vehicle may leave it and still be a card. */
export const CHANGE_AHEAD_SECONDS = 60 * 60;

/** How far ahead of now a way on is looked for. One that is not under way by then is no card. */
export const SEARCH_AHEAD_SECONDS = 3 * 60 * 60;

/**
 * A vehicle that by the timetable has left before the traveller can board it
 * may be late. One that would be caught if it were up to this late is worth
 * asking Entur about, and at most this many of them at a look, those that need
 * to be the least late first.
 */
export const LATE_LOOKUP_SECONDS = 10 * 60;
export const LATE_LOOKUPS = 20;

/** A stop ahead where the traveller can get off the vehicle they are on, and when it is there. */
interface Stay {
  /** The call of the vehicle, and the stop as the search knows it. */
  call: number;
  stop: number;
  arrives: number;
}

/** One way of changing to a vehicle: off at a stop ahead, and on where the vehicle calls at it or near it. */
interface Change {
  stay: Stay;
  /** The position in the other vehicle's run where it is boarded. */
  position: number;
  walk: number;
  margin: number;
}

/** A trip on from the vehicle the traveller is on: that vehicle first, then the rest. */
interface Way {
  rides: FoundRide[];
  arrival: number;
  walkSecondsAfter: number;
}

export interface NetworkOnBoardInput {
  tripType: TripId;
  /** The places the trip is between, for the labels of the cards. */
  ends: TripEnds;
  /** The day's timetable laid out for searching, with Entur's forecast for the vehicles looked up so far. */
  index: SearchIndex;
  /** The stops where the trip ends, with the walk from each to the address. */
  target: Access;
  /** Every call of the vehicle the traveller is on, as Entur gives them now. */
  journey: JourneyCall[];
  following: Following;
  now: Date;
  /** What the last look left to remember. Null at the first. */
  memory: PlanMemory | null;
}

export interface NetworkOnBoard {
  plan: OnBoardPlan;
  /**
   * The vehicles whose forecast is worth having for the next round: those of
   * the cards shown, and those that have left by the timetable but would be
   * caught if they are late.
   */
  lookUp: string[];
}

const NO_MEMORY: PlanMemory = { held: null, seen: [], removed: [] };

const ms = (time: string) => new Date(time).getTime();
const shownMinute = (time: string) => Math.floor(ms(time) / 60_000);
const rideRows = (trip: PlannedTrip): RideRow[] => trip.rows.flatMap((row) => (row.kind === 'ride' ? [row] : []));

/** The vehicles and stops of a trip, read back from its id. */
function ridesOfId(id: string): { journeyId: string; from: string; to: string }[] {
  return id.split('|').map((part) => {
    const at = part.indexOf('@');
    // After the journey comes the date, ten characters, and a colon.
    const [from, to] = part.slice(at + 12).split('>');
    return { journeyId: part.slice(0, at), from, to };
  });
}

/**
 * When the traveller must commit to a card: when the vehicle they change to
 * leaves, or, with no change, when they get off the one they are on.
 */
const commitsAt = (card: PlannedTrip): number => {
  const [own, next] = rideRows(card);
  return ms(next ? next.departure.expected : own.arrival.expected);
};

/**
 * True when `other` makes `card` pointless on board: it lets the traveller
 * board the next vehicle no earlier and is there no later, and is better on
 * one of the two. Staying on beats a card that has the traveller get off no
 * later and be there no sooner. As on the front page, a card with a change of less than a
 * minute beats none, and one whose changes are all comfortable is not beaten
 * by one with a tight change.
 */
function beats(other: PlannedTrip, card: PlannedTrip): boolean {
  if (!holdsWithMargin(other)) return false;
  if (isComfortable(card) && !isComfortable(other)) return false;
  // Against staying on, a card commits the traveller when they get off: the vehicle then goes on without them.
  const staysOn = rideRows(other).length === 1;
  const later = commitsAt(other) - (staysOn ? ms(rideRows(card)[0].arrival.expected) : commitsAt(card));
  const sooner = ms(card.arrival) - ms(other.arrival);
  return later >= 0 && sooner >= 0 && (later > 0 || sooner > 0);
}

/**
 * The trips on from the vehicle the traveller is on, found by searching the
 * route network: one card per vehicle they can change to at a stop ahead,
 * each with the way on that is there first, and the stop to change at chosen
 * by the search. Staying on and walking from a stop within reach of the
 * address is a card too. A pure function of its input.
 *
 * A vehicle that can be boarded at several stops ahead is one card. It is
 * boarded where the traveller is there first, and among such stops where the
 * transfer time is largest, the first of them when they are equal. A
 * departure Entur lists twice, as two journeys with one timetable, is one
 * vehicle and one card, as on the front page.
 *
 * The rules are those of docs/design/om-bord.md: the active plan is there first with a minute on
 * every change and is held on to; a change forecast as missed stays, in red,
 * by what is remembered of it; and cards more than half an hour behind the
 * plan are kept for "show more". Cards another card beats are kept there too.
 */
export function planOnBoardInNetwork(input: NetworkOnBoardInput): NetworkOnBoard {
  const { tripType, index, journey, following, now } = input;
  const before = input.memory ?? NO_MEMORY;
  const base = { tripType, at: now.toISOString(), following };
  const followed = follow(journey, following, now);
  if (!followed) {
    return { plan: { ...base, vehicle: null, ...cardsAroundPlan([], undefined), planReason: null, memory: before }, lookUp: [] };
  }

  const { calls } = followed;
  const { date } = index.timetable;
  const trips = index.timetable.trips;
  const nowSeconds = secondsInto(date, now);
  const midnight = now.getTime() - nowSeconds * 1000;
  const seconds = (time: string) => (ms(time) - midnight) / 1000;
  const stopIndex = new Map(index.timetable.stops.map((id, i) => [id, i]));
  const target = new Map<number, number>();
  for (const [id, walk] of Object.entries(input.target)) {
    const stop = stopIndex.get(id);
    if (stop !== undefined) target.set(stop, walk);
  }

  // The vehicle the traveller is on, as Entur follows it. Its own run in the timetable is not one to change to,
  // and neither is a run with the same timetable, which is the same departure listed twice.
  const described = describeVehicle(followed, []);
  const boarding = calls[followed.boarding ?? 0];
  const ownId = boarding.serviceJourneyId;
  const own = trips.find((trip) => trip.journeyId === ownId);
  const sameRun = (a: number[], b: number[]) => a.length === b.length && a.every((value, i) => value === b[i]);
  const isOwn = (trip: (typeof trips)[number]) =>
    trip.journeyId === ownId ||
    (own !== undefined && trip.line === own.line && sameRun(trip.stops, own.stops) && sameRun(trip.aimed ?? trip.times, own.aimed ?? own.times));

  const place = (call: JourneyCall): NetworkStop => {
    const known = stopIndex.get(call.stopPlaceId);
    return known === undefined ? { id: call.stopPlaceId, name: call.stopName, latitude: 0, longitude: 0 } : { ...index.stops[known], name: call.stopName };
  };
  const ownRide = (to: JourneyCall): FoundRide => ({
    line: boarding.line,
    mode: boarding.transportMode,
    journeyId: ownId,
    date,
    from: place(boarding),
    to: place(to),
    departs: seconds(boarding.actualDeparture ?? boarding.expectedDeparture),
    arrives: seconds(to.actualArrival ?? to.expectedArrival),
    aimedDeparts: seconds(boarding.aimedDeparture),
    aimedArrives: seconds(to.aimedArrival),
    destination: described.destination,
    fromPlatform: boarding.platform,
    toPlatform: to.platform,
    live: described.live,
    walkSecondsBefore: 0,
    marginSeconds: null,
  });

  const stays: Stay[] = calls.flatMap((call, i) => {
    const stop = stopIndex.get(call.stopPlaceId);
    return followed.open[i] && stop !== undefined ? [{ call: i, stop, arrives: seconds(call.actualArrival ?? call.expectedArrival) }] : [];
  });

  // Every vehicle that calls where the traveller can get off, or within a walk of it, and how each change to it looks.
  const near = new Map<number, { stay: Stay; walk: number }[]>();
  const reach = (stop: number, from: { stay: Stay; walk: number }) => {
    const list = near.get(stop);
    if (list) list.push(from);
    else near.set(stop, [from]);
  };
  for (const stay of stays) {
    reach(stay.stop, { stay, walk: 0 });
    for (const walk of index.walks[stay.stop]) reach(walk.to, { stay, walk: walk.seconds });
  }

  // Entur lists some departures twice. They are one vehicle and one card: the journey that reports is the one, and
  // the other is asked about with it, since either may be the one.
  const standsFor = oneOfEachRun(trips);
  const twins = new Map<string, string[]>();
  trips.forEach((trip, t) => {
    const one = trips[standsFor[t]].journeyId;
    if (standsFor[t] !== t) twins.set(one, [...(twins.get(one) ?? []), trip.journeyId]);
  });

  const changes = new Map<number, Change[]>();
  const late = new Map<string, number>();
  trips.forEach((trip, t) => {
    if (isOwn(trip) || standsFor[t] !== t) return;
    for (let position = 0; position < trip.stops.length - 1; position++) {
      const from = near.get(trip.stops[position]);
      if (!from) continue;
      const departs = trip.times[position];
      for (const { stay, walk } of from) {
        const margin = departs - stay.arrives - walk;
        if (departs - stay.arrives > CHANGE_AHEAD_SECONDS || margin < -LATE_LOOKUP_SECONDS) continue;
        if (departs >= nowSeconds) {
          const list = changes.get(t);
          if (list) list.push({ stay, position, walk, margin });
          else changes.set(t, [{ stay, position, walk, margin }]);
        }
        // Still on the timetable, and gone by it: how late it must be to be caught.
        const lateBy = Math.max(-margin, nowSeconds - departs);
        if (trip.aimed === undefined && lateBy > 0 && lateBy <= LATE_LOOKUP_SECONDS) {
          late.set(trip.journeyId, Math.min(late.get(trip.journeyId) ?? Infinity, lateBy));
        }
      }
    }
  });

  // The way on from a vehicle boarded at a position, and where that vehicle is then left. With the least time for
  // a change asked for, the way found without it is the answer when every change of it has that time.
  const until = nowSeconds + SEARCH_AHEAD_SECONDS;
  const earliest = earliestFinder(index, target, until);
  const searched = new Map<string, (Way & { off: number }) | null>();
  const search = (t: number, position: number, transferSeconds: number): (Way & { off: number }) | null => {
    const key = `${t}|${position}|${transferSeconds}`;
    const known = searched.get(key);
    if (known !== undefined) return known;
    let found: (Way & { off: number }) | null = null;
    const loose = transferSeconds > 0 ? search(t, position, 0) : null;
    if (loose && loose.rides.every((ride, k) => k === 0 || ride.marginSeconds! >= transferSeconds)) found = loose;
    else if (transferSeconds <= 0 || loose) {
      const way = earliest({ trip: t, position }, transferSeconds);
      if (way) {
        const off = trips[t].stops.indexOf(stopIndex.get(way.rides[0].to.id)!, position + 1);
        found = { ...way, off: off < 0 ? Infinity : off };
      }
    }
    searched.set(key, found);
    return found;
  };

  const better = (a: Change, b: Change) => a.margin - b.margin || b.stay.call - a.stay.call || b.walk - a.walk;

  /**
   * The trip by a vehicle with the changes to it that are open: boarded where the traveller is there first, and
   * of the changes that give that, the one with the largest transfer time, the first of them when equal.
   */
  const wayBy = (t: number, open: Change[], transferSeconds: number): (Way & { change: Change }) | null => {
    if (open.length === 0) return null;
    const found = search(t, Math.min(...open.map((change) => change.position)), transferSeconds);
    if (!found) return null;
    // Boarded anywhere before it is left, the way on is the same.
    const change = open.filter((one) => one.position < found.off).reduce((best, one) => (better(one, best) > 0 ? one : best));
    const trip = trips[t];
    const [next, ...rest] = found.rides;
    const boarded: FoundRide = {
      ...next,
      from: index.stops[trip.stops[change.position]],
      departs: trip.times[change.position],
      aimedDeparts: (trip.aimed ?? trip.times)[change.position],
      destination: headingOf(index, trip, change.position),
      fromPlatform: trip.platforms?.[change.position] ?? null,
      walkSecondsBefore: change.walk,
      marginSeconds: change.margin,
    };
    return { rides: [ownRide(calls[change.stay.call]), boarded, ...rest], arrival: found.arrival, walkSecondsAfter: found.walkSecondsAfter, change };
  };

  const tripByJourney = new Map<string, number>();
  trips.forEach((trip, t) => {
    // A way remembered by the journey that turned out not to report is followed by the one that does.
    if (!isOwn(trip)) tripByJourney.set(trip.journeyId, standsFor[t]);
  });

  /** A trip named by its vehicles and stops, with the times as they are now. Null when it can no longer be made. */
  const retimed = (id: string): Way | null => {
    const [first, ...rest] = ridesOfId(id);
    if (first.journeyId !== ownId || first.from !== boarding.stopPlaceId) return null;
    const stay = stays.find((one) => calls[one.call].stopPlaceId === first.to);
    if (!stay) return null;
    const rides: FoundRide[] = [ownRide(calls[stay.call])];
    let at = { stop: stay.stop, arrives: stay.arrives };
    for (const [k, ride] of rest.entries()) {
      const t = tripByJourney.get(ride.journeyId);
      const [from, to] = [stopIndex.get(ride.from), stopIndex.get(ride.to)];
      if (t === undefined || from === undefined || to === undefined) return null;
      const trip = trips[t];
      const on = trip.stops.indexOf(from);
      const off = on < 0 ? -1 : trip.stops.indexOf(to, on + 1);
      const walk = from === at.stop ? 0 : index.walks[at.stop].find((one) => one.to === from)?.seconds;
      if (off < 0 || walk === undefined) return null;
      // The vehicle to change to now must not have left.
      if (k === 0 && trip.times[on] < nowSeconds) return null;
      rides.push({
        line: trip.line,
        mode: trip.mode,
        journeyId: trip.journeyId,
        date,
        from: index.stops[from],
        to: index.stops[to],
        departs: trip.times[on],
        arrives: trip.times[off],
        aimedDeparts: (trip.aimed ?? trip.times)[on],
        aimedArrives: (trip.aimed ?? trip.times)[off],
        destination: headingOf(index, trip, on),
        fromPlatform: trip.platforms?.[on] ?? null,
        toPlatform: trip.platforms?.[off] ?? null,
        live: trip.started === true,
        walkSecondsBefore: walk,
        marginSeconds: trip.times[on] - at.arrives - walk,
      });
      at = { stop: to, arrives: trip.times[off] };
    }
    const walkHome = target.get(at.stop);
    return walkHome === undefined ? null : { rides, arrival: at.arrives + walkHome, walkSecondsAfter: walkHome };
  };

  const vehicleOf = (ride: FoundRide) => ({ serviceJourneyId: ride.journeyId, date });
  const changeKey = (from: FoundRide, to: FoundRide) => transferKey(vehicleOf(from), from.to.id, vehicleOf(to), to.from.id);
  const margins = (way: Way) => way.rides.slice(1).map((ride) => ride.marginSeconds!);

  const toTrip = (way: Way, missed: (number | null)[] = []): TripCard => {
    const card = toTripCard(
      { rides: way.rides, leaveAt: way.rides[0].departs, arrival: way.arrival, walkSecondsBefore: 0, walkSecondsAfter: way.walkSecondsAfter },
      input.ends,
      date,
    );
    let ride = -1;
    const rows = card.rows.map((row) => {
      if (row.kind !== 'ride') return row;
      ride += 1;
      const otherwise = missed[ride];
      return row.transfer && row.transfer.marginSeconds < 0 && typeof otherwise === 'number'
        ? { ...row, transfer: { ...row.transfer, arrivalIfMissed: momentAt(date, otherwise) } }
        : row;
    });
    // One card per vehicle to change to. With none, the card is that of staying on.
    return { ...card, rows, cardKey: `${(way.rides[1] ?? way.rides[0]).journeyId}@${date}` };
  };

  // Which changes are taken though the forecast says they are missed: by what is remembered of them.
  const transfers = transfersThatMayBeCaught(before);

  const shownWays: { way: Way; t: number; change: Change | null }[] = [];
  const strict: Way[] = [];
  const caught: Way[] = [];
  // Where the traveller is there by each vehicle caught at each stop: what a missed change costs is read from it.
  const fromStop: { call: number; t: number; arrival: number }[] = [];

  // Staying on, and walking from the stop that is there first.
  let stayOn: Way | null = null;
  for (const stay of stays) {
    const walkHome = target.get(stay.stop);
    if (walkHome === undefined) continue;
    fromStop.push({ call: stay.call, t: -1, arrival: stay.arrives + walkHome });
    if (!stayOn || stay.arrives + walkHome < stayOn.arrival) {
      stayOn = { rides: [ownRide(calls[stay.call])], arrival: stay.arrives + walkHome, walkSecondsAfter: walkHome };
    }
  }
  if (stayOn) {
    shownWays.push({ way: stayOn, t: -1, change: null });
    strict.push(stayOn);
    caught.push(stayOn);
  }

  for (const [t, all] of changes) {
    const trip = trips[t];
    const keyOf = (change: Change) =>
      transferKey({ serviceJourneyId: ownId, date }, calls[change.stay.call].stopPlaceId, { serviceJourneyId: trip.journeyId, date }, index.timetable.stops[trip.stops[change.position]]);
    const allowed = all.filter((change) => transfers.allowKey(keyOf(change), change.margin));
    const inTime = allowed.filter((change) => change.margin >= 0);

    // A change further ahead that is missed by no more than a minute is taken too, in red, where the rule takes it:
    // it may yet be caught. Otherwise the way on is one where every change after the first is caught.
    const graced = wayBy(t, allowed, -MISSED_GRACE_SECONDS);
    const gracedHolds = graced !== null && graced.rides.slice(2).every((ride, k) => transfers.allowKey(changeKey(graced.rides[k + 1], ride), ride.marginSeconds!));
    const shown = gracedHolds ? graced : wayBy(t, allowed, 0);
    const safe = shown && margins(shown).every((margin) => margin >= 0) ? shown : wayBy(t, inTime, 0);
    if (safe) {
      caught.push(safe);
      const found = search(t, Math.min(...inTime.map((change) => change.position)), 0);
      for (const change of inTime) if (found && change.position < found.off) fromStop.push({ call: change.stay.call, t, arrival: found.arrival });
    }
    const withMargin = wayBy(t, all.filter((change) => change.margin >= PLAN_MIN_MARGIN_SECONDS), PLAN_MIN_MARGIN_SECONDS);
    if (withMargin) strict.push(withMargin);

    // The way this card showed last is kept while a change further ahead in it is forecast as missed and the
    // rule still takes it, and it is there before the way the search now finds.
    const last = before.ways?.[`${trip.journeyId}@${date}`];
    const kept = last ? retimed(last) : null;
    const keeps =
      kept !== null &&
      kept.arrival < (shown?.arrival ?? Infinity) &&
      kept.rides.slice(1).every((ride, k) => transfers.allowKey(changeKey(kept.rides[k], ride), ride.marginSeconds!));
    if (keeps) shownWays.push({ way: kept, t, change: null });
    else if (shown) shownWays.push({ way: shown, t, change: shown.change });
  }

  const shown = shownWays.map(({ way, t }) => {
    // What a missed change costs: the next way on from where the traveller then stands, whichever way that goes.
    const off = stays.find((stay) => calls[stay.call].stopPlaceId === way.rides[0].to.id);
    const otherwise = fromStop.filter((one) => one.call === off?.call && one.t !== t).map((one) => one.arrival);
    const first = otherwise.length ? Math.min(...otherwise) : null;
    // Further ahead, it is the way the search finds without the missed change.
    const later = t < 0 ? null : (caught.find((one) => one.rides[1]?.journeyId === way.rides[1]?.journeyId)?.arrival ?? null);
    return toTrip(way, [null, first, ...way.rides.slice(2).map(() => later)]);
  });

  // The best trip: there first with a minute on every change. Where none has it, the first with every change
  // caught, and failing that the first of the cards.
  type Level = 'strict' | 'caught' | 'shown';
  const holdsAt: Record<Level, (way: Way) => boolean> = {
    strict: (way) => margins(way).every((margin) => margin >= PLAN_MIN_MARGIN_SECONDS),
    caught: (way) => margins(way).every((margin) => margin >= 0),
    shown: (way) => way.rides.slice(1).every((ride, k) => transfers.allowKey(changeKey(way.rides[k], ride), ride.marginSeconds!)),
  };
  let level: Level = 'shown';
  let best: PlannedTrip | undefined = rankTrips(shown)[0];
  for (const [name, ways] of [['strict', strict], ['caught', caught]] as const) {
    const [first] = rankTrips(ways.map((way) => toTrip(way)));
    if (first) {
      [best, level] = [first, name];
      break;
    }
  }

  // The plan from the last look is held on to, with its vehicles and its stops, while it holds as well as the best
  // trip does and that trip is not there a whole minute sooner.
  const held = heldFrom(before.held, { serviceJourneyId: ownId, date });
  let reason: PlanReason = 'first';
  if (held && best) {
    const way = retimed(held.id);
    if (!way || !holdsAt[level](way)) reason = 'failed';
    else {
      const heldNow = toTrip(way);
      if (shownMinute(best.arrival) < shownMinute(heldNow.arrival)) reason = 'earlier';
      else [best, reason] = [shown.find((trip) => trip.id === heldNow.id) ?? heldNow, 'held'];
    }
  }

  const ranked = best ? rankTrips([...shown, best]) : rankTrips(shown);
  const activePlan = ranked.find((trip) => trip.id === best?.id);
  const around = cardsAroundPlan(ranked, activePlan);
  const beaten = new Set(
    around.trips.filter((card) => card !== around.activePlan && around.trips.some((other) => other !== card && beats(other, card))),
  );
  const cards = {
    ...around,
    trips: around.trips.filter((card) => !beaten.has(card)),
    hidden: [...beaten, ...around.hidden].sort((a, b) => ms(a.arrival) - ms(b.arrival)),
  };

  const seen = new Set(before.seen);
  for (const trip of ranked) for (const key of transfersOf(trip)) seen.add(key);

  // The stops ahead where a card has the traveller get off.
  const everyCard = [...cards.trips, ...cards.hidden];
  const offAt = new Set(everyCard.flatMap((card) => [card, ...card.alternatives]).map((trip) => rideRows(trip)[0].to.id));
  const alightings = stays.filter((stay) => offAt.has(calls[stay.call].stopPlaceId)).map((stay) => ({ alighting: stay.call }));

  const withTwins = (id: string) => [id, ...(twins.get(id) ?? [])];
  const shownVehicles = cards.trips.flatMap((card) => rideRows(card).map((row) => row.serviceJourneyId)).filter((id) => id !== ownId).flatMap(withTwins);
  const lateFirst = [...late].sort((a, b) => a[1] - b[1]).slice(0, LATE_LOOKUPS).flatMap(([id]) => withTwins(id));

  return {
    plan: {
      ...base,
      vehicle: describeVehicle(followed, alightings),
      ...cards,
      planReason: activePlan ? reason : null,
      memory: {
        held: activePlan
          ? { id: activePlan.id, vehicles: rideRows(activePlan).map((row) => ({ serviceJourneyId: row.serviceJourneyId, date: row.date })) }
          : null,
        seen: [...seen],
        removed: transfers.removed(),
        ways: Object.fromEntries(everyCard.map((card) => [card.cardKey, card.id])),
      },
    },
    lookUp: [...new Set([...shownVehicles, ...lateFirst])],
  };
}

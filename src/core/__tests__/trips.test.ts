import { formatClock } from '@/core/time';
import { marginStatus, transferMarginSeconds } from '@/core/transfer';
import {
  cardsBestFirst,
  cardsOf,
  hideBeaten,
  holdsWithMargin,
  isComfortable,
  keepsTimetable,
  rankTrips,
  type PlannedTrip,
  type RideRow,
  type TripCard,
  type TripRow,
} from '@/core/trips';
import { at, DAY, stop } from '@/entur/__fixtures__/calls';
import type { StopRef } from '@/model/types';

const work: StopRef = { id: 'place:work', name: 'Jobb' };
const grana = stop('Grana');
const birkelandsskiftet = stop('Birkelandsskiftet');
const dolvik = stop('Dolvik');
const busstasjonen = stop('Bergen busstasjon');
const krokasskiftet = stop('Krokåsskiftet');

/** One vehicle of a trip: a clock as "15:10" or "15:10:30", or a moment as ISO 8601. */
interface Hop {
  id: string;
  line: string;
  from: StopRef;
  to: StopRef;
  departs: string;
  arrives: string;
}

const moment = (time: string) => new Date(time.includes('T') ? time : at(time));

/**
 * A trip as the search gives it, on time and by these vehicles: every change
 * is at one stop, with the time from arrival to departure as transfer time.
 * `walkBefore` is the walk from the address to the first stop, in seconds.
 * The card is that of the last vehicle.
 */
function tripOf(hops: Hop[], { walkBefore = 0 }: { walkBefore?: number } = {}): PlannedTrip {
  const rides = hops.map((hop, k): RideRow => {
    const departure = moment(hop.departs).toISOString();
    const arrival = moment(hop.arrives).toISOString();
    const before = hops[k - 1];
    const marginSeconds = before ? transferMarginSeconds({ arrival: moment(before.arrives).toISOString(), departure, walkSeconds: 0 }) : null;
    return {
      kind: 'ride',
      line: hop.line,
      mode: 'bus',
      destination: hop.to.name,
      serviceJourneyId: `journey:${hop.id}`,
      date: DAY,
      from: hop.from,
      fromPlatform: null,
      to: hop.to,
      toPlatform: null,
      departure: { aimed: departure, expected: departure, realtime: true },
      arrival: { aimed: arrival, expected: arrival, realtime: true },
      marking: { kind: 'realtime' },
      started: true,
      precise: false,
      predictionInaccurate: false,
      typicalDelay: { departure: null, arrival: null },
      transfer:
        marginSeconds === null ? null : { marginSeconds, status: marginStatus(marginSeconds), walkSeconds: 0, walkCounted: false, arrivalIfMissed: null },
    };
  });
  const [first] = rides;
  const last = rides[rides.length - 1];
  const leaves = new Date(first.departure.expected).getTime() - walkBefore * 1000;
  const rows: TripRow[] = walkBefore > 0 ? [{ kind: 'walk', position: 'start', from: work, to: first.from, seconds: walkBefore }, ...rides] : rides;
  const durationSeconds = (new Date(last.arrival.expected).getTime() - leaves) / 1000;
  return {
    id: rides.map((ride) => `${ride.serviceJourneyId}@${DAY}:${ride.from.id}>${ride.to.id}`).join('|'),
    cardKey: `${last.serviceJourneyId}@${DAY}`,
    rows,
    from: walkBefore > 0 ? work : first.from,
    to: last.to,
    leaveAt: walkBefore > 0 ? new Date(leaves).toISOString() : null,
    late: false,
    left: false,
    departure: first.departure,
    departureMarking: first.marking,
    arrival: last.arrival.expected,
    arrivalRealtime: true,
    durationSeconds,
    scheduledDurationSeconds: durationSeconds,
    typicalArrivalDelay: null,
  };
}

const direct = (id: string, line: string, departs: string, arrives: string) =>
  tripOf([{ id, line, from: birkelandsskiftet, to: krokasskiftet, departs, arrives }]);

/** By the bus station, where the bus home leaves at 15:55 and is there at 16:30. */
const viaBusstasjonen = (id: string, tram: string, departs: string, changes: string, bus: string) =>
  tripOf([
    { id: `${id}-first`, line: tram, from: birkelandsskiftet, to: busstasjonen, departs, arrives: changes },
    { id: `${id}-last`, line: bus, from: busstasjonen, to: krokasskiftet, departs: '15:55', arrives: '16:30' },
  ]);

/** Three vehicles, the second leaving Dolvik at the given clock. */
const three = (second = '15:35') =>
  tripOf([
    { id: 'x', line: '3', from: birkelandsskiftet, to: dolvik, departs: '15:20', arrives: '15:25' },
    { id: 'y', line: '4', from: dolvik, to: busstasjonen, departs: second, arrives: '15:45' },
    { id: 'z', line: '403', from: busstasjonen, to: krokasskiftet, departs: '15:55', arrives: '16:30' },
  ]);

describe('rankTrips', () => {
  const names = (ranked: PlannedTrip[]) => ranked.map((trip) => trip.rows.flatMap((row) => (row.kind === 'ride' ? [row.line] : [])).join('+'));

  it('puts the trip that gets there first on top, whenever it leaves', () => {
    const ranked = rankTrips([direct('a', '50E', '15:10', '16:40'), direct('b', '51', '15:30', '16:20'), direct('c', '53', '15:05', '16:30')]);
    expect(names(ranked)).toEqual(['51', '53', '50E']);
  });

  it('puts the one that starts last first among trips arriving together', () => {
    const ranked = rankTrips([viaBusstasjonen('a', '1', '15:20', '15:50', '400'), direct('b', '50E', '15:10', '16:30'), direct('c', '51', '15:25', '16:30')]);
    expect(names(ranked)).toEqual(['51', '1+400', '50E']);
  });

  it('then the one whose tightest transfer is largest, then the one with the fewest vehicles', () => {
    // Named so that the order of their names is the opposite of the order wanted.
    const tight = viaBusstasjonen('a-tight', '1', '15:20', '15:53', '400');
    const roomy = viaBusstasjonen('z-roomy', '2', '15:20', '15:45', '410');
    const noTransfer = direct('direct', '50E', '15:20', '16:30');
    // A trip without a transfer has nothing that can fail, and so comes before any with one.
    expect(names(rankTrips([tight, roomy, noTransfer]))).toEqual(['50E', '2+410', '1+400']);

    // Both have ten minutes as their tightest transfer.
    expect(names(rankTrips([three(), roomy]))).toEqual(['2+410', '3+4+403']);
    // Ten minutes twice is better than two minutes once, though it is one more vehicle.
    expect(names(rankTrips([tight, three()]))).toEqual(['3+4+403', '1+400']);
  });

  it('lists the same vehicles boarded and left at the same stops once', () => {
    expect(rankTrips([direct('a', '50E', '15:10', '16:40'), direct('a', '50E', '15:10', '16:40')])).toHaveLength(1);
  });
});

describe('cardsOf', () => {
  const short = (trip: PlannedTrip) => `${formatClock(trip.departure.expected)}–${formatClock(trip.arrival)}`;

  it('makes one card of the trips with the same key: the first by rank, with the others behind it', () => {
    const sooner = { ...direct('a', '50E', '15:10', '16:20'), cardKey: 'same' };
    const later = { ...direct('b', '51', '15:20', '16:30'), cardKey: 'same' };
    const cards = cardsOf(rankTrips([later, sooner]));

    expect(cards.map(short)).toEqual(['15:10–16:20']);
    expect(cards[0].alternatives.map(short)).toEqual(['15:20–16:30']);
  });

  it('keeps another vehicle as a card of its own, sorted by arrival', () => {
    const cards = cardsOf(rankTrips([direct('b', '51', '15:20', '16:30'), direct('a', '50E', '15:10', '16:20')]));
    expect(cards.map((card) => `${short(card)} ${card.alternatives.length}`)).toEqual(['15:10–16:20 0', '15:20–16:30 0']);
  });

  it('gives no cards for no trips', () => {
    expect(cardsOf([])).toEqual([]);
  });
});

/**
 * A trip from Birkelandsskiftet to Krokåsskiftet that leaves and arrives at the
 * given clocks. With a transfer time, it changes vehicle on the way with that
 * much to spare; without, it is one vehicle all the way.
 */
function tripAt(name: string, departs: string, arrives: string, marginSeconds?: number): PlannedTrip {
  if (marginSeconds === undefined) return direct(name, name, departs, arrives);
  const changes = new Date(new Date(at(departs)).getTime() + 10 * 60_000);
  const onward = new Date(changes.getTime() + marginSeconds * 1000);
  return tripOf([
    { id: `${name}-first`, line: name, from: birkelandsskiftet, to: busstasjonen, departs, arrives: changes.toISOString() },
    { id: `${name}-last`, line: `${name}x`, from: busstasjonen, to: krokasskiftet, departs: onward.toISOString(), arrives },
  ]);
}

const named = (found: PlannedTrip[]) => found.map((trip) => trip.rows.flatMap((row) => (row.kind === 'ride' ? [row.line] : []))[0]);

describe('the cards of the front page, the best one first', () => {
  const order = (...found: PlannedTrip[]) => named(cardsBestFirst(rankTrips(found)));

  it('has the margin of a best trip when every transfer has a minute or more', () => {
    expect(holdsWithMargin(tripAt('a', '15:00', '16:00', 60))).toBe(true);
    expect(holdsWithMargin(tripAt('b', '15:00', '16:00', 59))).toBe(false);
    expect(holdsWithMargin(tripAt('direct', '15:00', '16:00'))).toBe(true);
  });

  it('puts the trip that is there first with a minute on every transfer on top, and the rest by when they are there', () => {
    const risky = tripAt('risky', '15:00', '16:20', 30);
    const best = tripAt('best', '15:00', '16:30', 100);
    const later = tripAt('later', '15:00', '16:40', 400);
    const last = tripAt('last', '15:00', '16:50', 10);
    // The risky one is there ten minutes before the best, and stands under it.
    expect(order(later, last, risky, best)).toEqual(['best', 'risky', 'later', 'last']);
  });

  it('is sorted by when the traveller is there when no trip has a minute on every transfer', () => {
    expect(order(tripAt('b', '15:00', '16:30', 59), tripAt('a', '15:00', '16:20', 0))).toEqual(['a', 'b']);
    expect(order()).toEqual([]);
  });

  it('keeps two cards that are there in the same minute in the same order as the seconds move', () => {
    // The later start comes first of two that are there at 16:30, whichever is there first by the second.
    expect(order(tripAt('early', '15:00', '16:30:10'), tripAt('late', '15:05', '16:30:50'))).toEqual(['late', 'early']);
    expect(order(tripAt('early', '15:00', '16:30:50'), tripAt('late', '15:05', '16:30:10'))).toEqual(['late', 'early']);
    // A minute apart on the screen, the one that is there first comes first.
    expect(order(tripAt('early', '15:00', '16:30:59'), tripAt('late', '15:05', '16:31:00'))).toEqual(['early', 'late']);
  });

  it('counts the start in whole minutes too', () => {
    // Both start at 15:00 as shown. The seconds of the start do not decide; the larger tightest transfer does.
    const tighter = tripAt('tighter', '15:00:50', '16:30', 200);
    const roomier = tripAt('roomier', '15:00:10', '16:30', 400);
    expect(order(tighter, roomier)).toEqual(['roomier', 'tighter']);
  });

  it('takes the best among cards that are there in the same minute by the same order', () => {
    // Both hold. The comfortable one comes first, as within a card.
    const yellow = tripAt('yellow', '15:05', '16:30:10', 100);
    const green = tripAt('green', '15:00', '16:30:50', 400);
    expect(order(yellow, green, tripAt('risky', '15:00', '16:10', 5))).toEqual(['green', 'risky', 'yellow']);
  });

  describe('within one card', () => {
    const sameCard = (trip: PlannedTrip): PlannedTrip => ({ ...trip, cardKey: 'same' });

    it('shows a trip with a minute on every transfer before one that is there sooner without', () => {
      const sooner = sameCard(tripAt('sooner', '15:00', '16:20', 0));
      const safer = sameCard(tripAt('safer', '15:00', '16:30', 100));
      const [card] = cardsBestFirst(rankTrips([sooner, safer]));

      expect(named([card])).toEqual(['safer']);
      expect(named(card.alternatives)).toEqual(['sooner']);
      // By rank alone the one that is there first is the card.
      expect(named(cardsOf(rankTrips([sooner, safer])))).toEqual(['sooner']);
    });

    it('shows the first by rank among those with a minute on every transfer, and when none has it', () => {
      const first = sameCard(tripAt('first', '15:00', '16:20', 60));
      const second = sameCard(tripAt('second', '15:00', '16:30', 400));
      expect(named(cardsBestFirst(rankTrips([second, first])))).toEqual(['first']);

      const risky = sameCard(tripAt('risky', '15:00', '16:20', 10));
      const riskier = sameCard(tripAt('riskier', '15:00', '16:30', 0));
      const [card] = cardsBestFirst(rankTrips([riskier, risky]));
      expect(named([card])).toEqual(['risky']);
      expect(named(card.alternatives)).toEqual(['riskier']);
    });
  });
});

describe('comfortable transfers', () => {
  it('are those with more than three minutes to spare', () => {
    expect(isComfortable(tripAt('a', '15:00', '16:00', 181))).toBe(true);
    expect(isComfortable(tripAt('b', '15:00', '16:00', 180))).toBe(false);
    expect(isComfortable(tripAt('c', '15:00', '16:00', 0))).toBe(false);
  });

  it('are all of them: one tight transfer among several makes the trip tight', () => {
    expect(isComfortable(three('15:35'))).toBe(true);
    expect(isComfortable(three('15:27'))).toBe(false);
  });

  it('are not needed on a trip with one vehicle, which counts as comfortable', () => {
    expect(isComfortable(tripAt('a', '15:00', '16:00'))).toBe(true);
  });

  it('come before a later start among trips that are there together', () => {
    // The tight one lets the traveller leave four minutes later; the comfortable one is still preferred.
    const tight = tripAt('tight', '14:41', '16:07', 158);
    const comfortable = tripAt('comfortable', '14:37', '16:07', 413);
    expect(named(rankTrips([tight, comfortable]))).toEqual(['comfortable', 'tight']);
  });

  it('do not come before being there earlier', () => {
    const tight = tripAt('tight', '14:41', '16:06', 158);
    const comfortable = tripAt('comfortable', '14:37', '16:07', 413);
    expect(named(rankTrips([comfortable, tight]))).toEqual(['tight', 'comfortable']);
  });

  it('leave the later start to decide between two comfortable trips, and between two tight ones', () => {
    expect(named(rankTrips([tripAt('early', '14:37', '16:07', 600), tripAt('late', '14:41', '16:07', 200)]))).toEqual(['late', 'early']);
    expect(named(rankTrips([tripAt('early', '14:37', '16:07', 170), tripAt('late', '14:41', '16:07', 20)]))).toEqual(['late', 'early']);
  });

  it('decide which trip of a card is the card', () => {
    const tight = { ...tripAt('tight', '14:41', '16:07', 158), cardKey: 'same' };
    const comfortable = { ...tripAt('comfortable', '14:37', '16:07', 413), cardKey: 'same' };
    const [card] = cardsOf(rankTrips([tight, comfortable]));
    expect(named([card])).toEqual(['comfortable']);
    expect(named(card.alternatives)).toEqual(['tight']);
  });
});

describe('hideBeaten', () => {
  const cards = (...found: PlannedTrip[]): TripCard[] => cardsOf(rankTrips(found));
  const split = (...found: PlannedTrip[]) => {
    const { shown, hidden } = hideBeaten(cards(...found));
    return { shown: named(shown), hidden: named(hidden) };
  };

  it('hides a card when another starts later and is there at the same time', () => {
    expect(split(tripAt('early', '15:00', '16:30'), tripAt('late', '15:10', '16:30'))).toEqual({ shown: ['late'], hidden: ['early'] });
  });

  it('hides a card when another starts at the same time and is there sooner', () => {
    expect(split(tripAt('slow', '15:00', '16:40'), tripAt('fast', '15:00', '16:30'))).toEqual({ shown: ['fast'], hidden: ['slow'] });
  });

  it('hides a card when another both starts later and is there sooner', () => {
    expect(split(tripAt('worse', '15:00', '16:40'), tripAt('better', '15:10', '16:30'))).toEqual({ shown: ['better'], hidden: ['worse'] });
  });

  it('shows both when one starts later and the other is there sooner', () => {
    expect(split(tripAt('first', '15:00', '16:30'), tripAt('second', '15:10', '16:40'))).toEqual({ shown: ['first', 'second'], hidden: [] });
  });

  it('shows both of two cards that start and are there at the same moments, in the order they are ranked', () => {
    // Neither is better than the other on start or arrival. The larger tightest transfer ranks first.
    const tighter = tripAt('tighter', '15:00', '16:30', 200);
    const roomier = tripAt('roomier', '15:00', '16:30', 400);
    expect(split(tighter, roomier)).toEqual({ shown: ['roomier', 'tighter'], hidden: [] });
    expect(split(roomier, tighter)).toEqual({ shown: ['roomier', 'tighter'], hidden: [] });
  });

  it('does not hide a card with only comfortable transfers because of a card with a tight one', () => {
    const comfortable = tripAt('comfortable', '15:00', '16:30', 400);
    const tight = tripAt('tight', '15:10', '16:30', 100);
    // Both are there at the same time, so the comfortable one ranks first though it starts earlier.
    expect(split(comfortable, tight)).toEqual({ shown: ['comfortable', 'tight'], hidden: [] });
    // Nor one without a transfer, which is as comfortable as it gets.
    expect(split(tripAt('direct', '15:00', '16:30'), tight)).toEqual({ shown: ['direct', 'tight'], hidden: [] });
  });

  it('hides a card with a tight transfer because of a comfortable one, or of another tight one', () => {
    const tight = tripAt('tight', '15:00', '16:30', 100);
    expect(split(tight, tripAt('comfortable', '15:10', '16:30', 400))).toEqual({ shown: ['comfortable'], hidden: ['tight'] });
    expect(split(tight, tripAt('tightToo', '15:10', '16:30', 70))).toEqual({ shown: ['tightToo'], hidden: ['tight'] });
  });

  it('does not hide any card because of one with a transfer of less than a minute', () => {
    const early = tripAt('early', '15:00', '16:30', 100);
    // It starts later and is there at the same time, but with 59 seconds it may not hold.
    expect(split(early, tripAt('risky', '15:10', '16:30', 59))).toEqual({ shown: ['risky', 'early'], hidden: [] });
    expect(split(early, tripAt('holds', '15:10', '16:30', 60))).toEqual({ shown: ['holds'], hidden: ['early'] });
    // Nor a card without a transfer, nor another risky one.
    expect(split(tripAt('direct', '15:00', '16:40'), tripAt('risky', '15:10', '16:30', 0))).toEqual({ shown: ['risky', 'direct'], hidden: [] });
    expect(split(tripAt('riskyToo', '15:00', '16:30', 10), tripAt('risky', '15:10', '16:30', 59))).toEqual({ shown: ['risky', 'riskyToo'], hidden: [] });
  });

  it('hides a card with a transfer of less than a minute because of one that holds', () => {
    expect(split(tripAt('risky', '15:00', '16:30', 30), tripAt('holds', '15:10', '16:30', 100))).toEqual({ shown: ['holds'], hidden: ['risky'] });
  });

  it('shows a card it is told to keep, whatever beats it', () => {
    const found = cards(tripAt('early', '15:00', '16:30'), tripAt('late', '15:10', '16:30'));
    const early = found.find((card) => named([card])[0] === 'early');
    const { shown, hidden } = hideBeaten(found, early);
    expect({ shown: named(shown), hidden: named(hidden) }).toEqual({ shown: ['late', 'early'], hidden: [] });
  });

  it('hides a comfortable card because of another comfortable one', () => {
    expect(split(tripAt('early', '15:00', '16:30', 400), tripAt('late', '15:10', '16:30', 200))).toEqual({ shown: ['late'], hidden: ['early'] });
  });

  it('hides every card in a chain where each is beaten by the next', () => {
    const found = split(tripAt('a', '15:00', '16:30'), tripAt('b', '15:05', '16:30'), tripAt('c', '15:10', '16:30'));
    expect(found).toEqual({ shown: ['c'], hidden: ['b', 'a'] });
  });

  it('keeps the shown cards sorted by when the traveller is there, and the hidden ones too', () => {
    const found = split(
      tripAt('a', '15:00', '16:30'),
      tripAt('b', '15:20', '16:50'),
      tripAt('c', '15:40', '17:10'),
      tripAt('slowA', '14:50', '16:45'),
      tripAt('slowB', '15:15', '17:00'),
    );
    expect(found).toEqual({ shown: ['a', 'b', 'c'], hidden: ['slowA', 'slowB'] });
  });

  it('counts the start as when the traveller must leave the address', () => {
    const onFoot = tripOf([{ id: '50E', line: '50E', from: birkelandsskiftet, to: krokasskiftet, departs: '15:30', arrives: '16:30' }], { walkBefore: 1200 });
    const byBus = tripOf([{ id: '57', line: '57', from: grana, to: krokasskiftet, departs: '15:25', arrives: '16:30' }], { walkBefore: 240 });
    // The 57 leaves its stop first, but the traveller leaves work eleven minutes later for it.
    const { shown, hidden } = hideBeaten(cards(onFoot, byBus));
    expect(named(shown)).toEqual(['57']);
    expect(named(hidden)).toEqual(['50E']);
  });

  it('keeps the trips behind a hidden card', () => {
    const behind = { ...tripAt('behind', '14:50', '16:30'), cardKey: 'early' };
    const early = { ...tripAt('early', '15:00', '16:30'), cardKey: 'early' };
    const { hidden } = hideBeaten(cards(behind, early, tripAt('late', '15:10', '16:30')));
    expect(named(hidden)).toEqual(['early']);
    expect(named(hidden[0].alternatives)).toEqual(['behind']);
  });

  it('gives nothing for no cards', () => {
    expect(hideBeaten([])).toEqual({ shown: [], hidden: [] });
  });
});

describe('light rail and boat', () => {
  it('keep their timetable, and buses do not', () => {
    expect(['tram', 'water', 'bus', 'rail'].map(keepsTimetable)).toEqual([true, true, false, false]);
  });
});

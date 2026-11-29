import {
  boardingText,
  cardLabels,
  cardLines,
  startsWalking,
  opensTurnedRound,
  labelsOnEveryCard,
  missedTransferText,
  placeName,
  tripOfParam,
  transferSpoken,
  transferWalkLine,
  typicalDelayText,
  walkMinutes,
  walkText,
} from '@/core/front-page';
import type { PlannedTrip, RideRow, Transfer, WalkRow } from '@/core/trips';
import { COMMUTE, HERE, WORK, isBack, isPrivate, tripIdOf } from '@/model/places';
import { endsOf } from '@/network/trip';
import { placeRef } from '@/model/types';

const work = { id: 'place:work', name: 'Jobb' };
const krokas = { id: 'NSR:StopPlace:32541', name: 'Krokåsskiftet' };
const grana = { id: 'NSR:StopPlace:29485', name: 'Grana' };
const birkeland = { id: 'NSR:StopPlace:58537', name: 'Birkelandsskiftet' };

function ride(from = krokas, to = grana, platform: string | null = null): RideRow {
  const time = { aimed: '2026-11-16T06:07:00Z', expected: '2026-11-16T06:09:00Z', realtime: true };
  return {
    kind: 'ride',
    line: '400',
    mode: 'bus',
    destination: 'Bergen',
    serviceJourneyId: 'SJ:1',
    date: '2026-11-16',
    from,
    fromPlatform: platform,
    to,
    toPlatform: null,
    departure: time,
    arrival: time,
    marking: { kind: 'realtime' },
    started: true,
    precise: false,
    predictionInaccurate: false,
    typicalDelay: { departure: null, arrival: null },
    transfer: null,
  };
}

function walk(position: WalkRow['position'], from: WalkRow['from'], to: WalkRow['to']): WalkRow {
  return { kind: 'walk', position, from, to, seconds: 224 };
}

function trip(overrides: Partial<PlannedTrip>): PlannedTrip {
  return {
    id: 'trip',
    cardKey: 'card',
    rows: [ride()],
    from: krokas,
    to: work,
    leaveAt: null,
    late: false,
    left: false,
    departure: ride().departure,
    departureMarking: { kind: 'realtime' },
    arrival: '2026-11-16T07:16:00Z',
    arrivalRealtime: true,
    durationSeconds: 0,
    scheduledDurationSeconds: 0,
    typicalArrivalDelay: null,
    ...overrides,
  };
}

describe('opensTurnedRound', () => {
  it('opens a saved trip the way it is saved before noon, and turned round from noon, Norwegian time', () => {
    expect(opensTurnedRound(new Date('2026-11-16T10:59:00Z'))).toBe(false); // 11:59 in winter
    expect(opensTurnedRound(new Date('2026-11-16T11:00:00Z'))).toBe(true); // 12:00
    expect(opensTurnedRound(new Date('2026-07-01T09:59:00Z'))).toBe(false); // 11:59 in summer
    expect(opensTurnedRound(new Date('2026-07-01T10:00:00Z'))).toBe(true);
    expect(opensTurnedRound(new Date('2026-11-16T22:59:00Z'))).toBe(true); // 23:59
    expect(opensTurnedRound(new Date('2026-11-16T23:30:00Z'))).toBe(false); // 00:30 the next day
  });

  it('gives the trip between the places in the code the names it had: to work in the morning, from work after noon', () => {
    const ends = { from: COMMUTE.from, to: COMMUTE.to };
    expect(tripIdOf(ends, opensTurnedRound(new Date('2026-11-30T07:00:00+01:00')))).toBe('toWork');
    expect(tripIdOf(ends, opensTurnedRound(new Date('2026-11-30T16:00:00+01:00')))).toBe('fromWork');
  });

  it('gives that trip the same names when it is saved from work to home: the name tells where it goes', () => {
    const turned = { from: COMMUTE.to, to: COMMUTE.from };
    expect(tripIdOf(turned, false)).toBe('fromWork');
    expect(tripIdOf(turned, true)).toBe('toWork');
    // The places are the same two either way, so the trip is found the right way round.
    expect(endsOf({ ends: turned }, 'toWork')).toEqual({ from: COMMUTE.from, to: COMMUTE.to });
    expect(endsOf({ ends: turned }, 'fromWork')).toEqual(turned);
    expect(endsOf({ ends: { from: COMMUTE.from, to: COMMUTE.to } }, 'fromWork')).toEqual(turned);
  });

  it('gives any other saved trip a name that tells the way only', () => {
    const ends = { from: { id: 'a', name: 'Hjemme' }, to: { id: 'b', name: 'Hytta' } };
    expect(tripIdOf(ends, opensTurnedRound(new Date('2026-11-30T07:00:00+01:00')))).toBe('out');
    expect(tripIdOf(ends, opensTurnedRound(new Date('2026-11-30T16:00:00+01:00')))).toBe('back');
    // The places in the code with one of them changed are the traveller's own.
    expect(tripIdOf({ from: COMMUTE.from, to: { ...COMMUTE.to, coordinates: { latitude: 60.3, longitude: 5.3 } } }, false)).toBe('out');
    expect([isPrivate('toWork'), isPrivate('fromWork'), isPrivate('out'), isPrivate('back'), isPrivate('oneOff')]).toEqual([false, false, true, true, true]);
    expect([isBack('toWork'), isBack('fromWork'), isBack('out'), isBack('back'), isBack('oneOff')]).toEqual([false, true, false, true, false]);
  });
});

const transfer = (marginSeconds: number, walkSeconds: number, walkCounted = false): Transfer => ({
  marginSeconds,
  status: marginSeconds < 0 ? 'missed' : marginSeconds > 180 ? 'good' : 'tight',
  walkSeconds,
  walkCounted,
  arrivalIfMissed: null,
});

describe('cardLines', () => {
  const first = ride();
  const next: RideRow = { ...ride(), line: '23E', transfer: transfer(240, 0) };
  const now = new Date(new Date(first.departure.expected).getTime() - 10 * 60 * 1000).toISOString();

  it('gives one line per vehicle, with the walks folded in and none as lines of their own', () => {
    const { lines, endWalk } = cardLines([walk('start', work, krokas), first, walk('between', krokas, work), next, walk('end', krokas, work)], now);
    expect(lines.map((line) => line.row.line)).toEqual([first.line, '23E']);
    // The walks are 224 seconds each.
    expect(lines.map((line) => line.walk)).toEqual([
      { time: '3:44', longerThanTransfer: false },
      { time: '3:44', longerThanTransfer: false },
    ]);
    expect(endWalk).toMatchObject({ position: 'end', seconds: 224 });
  });

  it('tells how long there is until the first vehicle leaves, as a transfer time', () => {
    const { lines } = cardLines([first, next], now);
    expect(lines[0].margin).toEqual({ seconds: 600, status: 'good' });
    expect(lines[1].margin).toEqual({ seconds: 240, status: 'good' });
  });

  it('calls for running when the walk to the first vehicle is longer than the time there is', () => {
    const soon = new Date(new Date(first.departure.expected).getTime() - 120 * 1000).toISOString();
    const [line] = cardLines([walk('start', work, krokas), first], soon).lines;
    expect(line.margin).toEqual({ seconds: 120, status: 'tight' });
    expect(line.walk).toEqual({ time: '3:44', longerThanTransfer: true });
  });

  it('tells no time for the first vehicle without a moment to count from, or once it has left', () => {
    expect(cardLines([first], null).lines[0].margin).toBeNull();
    const after = new Date(new Date(first.departure.expected).getTime() + 1000).toISOString();
    expect(cardLines([first], after).lines[0].margin).toBeNull();
  });

  describe('while the traveller waits at a stop', () => {
    // Got off four minutes before the 23E leaves, and has waited three of them.
    const waitedFor: RideRow = { ...next, transfer: transfer(240, 0) };
    const oneMinuteLeft = new Date(new Date(waitedFor.departure.expected).getTime() - 60 * 1000).toISOString();

    it('tells how long there is until the vehicle waited for leaves, and not the transfer time from when they got off', () => {
      const then: RideRow = { ...ride(), line: '51', transfer: transfer(300, 0) };
      const { lines } = cardLines([waitedFor, then], oneMinuteLeft, true);
      expect(lines[0].margin).toEqual({ seconds: 60, status: 'tight' });
      // A change further ahead is a transfer time as ever.
      expect(lines[1].margin).toEqual({ seconds: 300, status: 'good' });
    });

    it('runs down as the moment moves, where the transfer time stood still', () => {
      const later = new Date(new Date(oneMinuteLeft).getTime() + 20 * 1000).toISOString();
      expect(cardLines([waitedFor], later, true).lines[0].margin).toEqual({ seconds: 40, status: 'tight' });
      expect(cardLines([waitedFor], later).lines[0].margin).toEqual({ seconds: 240, status: 'good' });
    });

    it('calls for running when the walk to another stop is longer than the time there is', () => {
      const [line] = cardLines([walk('between', krokas, work), { ...waitedFor, transfer: transfer(16, 224, true) }], oneMinuteLeft, true).lines;
      expect(line.margin).toEqual({ seconds: 60, status: 'tight' });
      expect(line.walk).toEqual({ time: '3:44', longerThanTransfer: true });
    });

    it('falls back on the transfer time once the vehicle has left, and without a moment to count from', () => {
      const after = new Date(new Date(waitedFor.departure.expected).getTime() + 1000).toISOString();
      expect(cardLines([waitedFor], after, true).lines[0].margin).toEqual({ seconds: 240, status: 'good' });
      expect(cardLines([waitedFor], null, true).lines[0].margin).toEqual({ seconds: 240, status: 'good' });
    });
  });

  it('shows the walk between platforms under the transfer time, as before', () => {
    const [, line] = cardLines([first, { ...next, transfer: transfer(108, 152) }], now).lines;
    expect(line.walk).toEqual({ time: '2:32', longerThanTransfer: true });
  });
});

describe('a trip the traveller should have set out for', () => {
  it('tells when the vehicle leaves, not when to go', () => {
    const walked = trip({ leaveAt: '2026-11-16T14:19:00Z', from: work, to: krokas });
    expect(cardLabels(walked).start).toBe('Gå fra jobb');
    expect(startsWalking({ ...walked, late: true })).toBe(false);
    expect(cardLabels({ ...walked, late: true }).start).toBe(`Avgang ${ride().from.name}`);
  });
});

describe('a trip whose first vehicle has just left', () => {
  it('shows the departure of the vehicle, not when to leave the address', () => {
    const walked = trip({ leaveAt: '2026-11-16T14:19:00Z', from: work, to: krokas });
    expect(startsWalking(walked)).toBe(true);
    expect(startsWalking({ ...walked, left: true })).toBe(false);
    expect(cardLabels({ ...walked, left: true }).start).toBe(`Avgang ${ride().from.name}`);
  });
});

describe('cardLabels', () => {
  it('names the stop the first vehicle leaves from when the trip starts at a stop', () => {
    expect(cardLabels(trip({}))).toEqual({ start: 'Avgang Krokåsskiftet', end: 'Fremme jobb' });
  });

  it('says when to leave work when the trip starts walking', () => {
    const fromWork = trip({
      from: work,
      to: krokas,
      leaveAt: '2026-11-16T14:19:00Z',
      rows: [walk('start', work, grana), ride(grana, krokas)],
    });
    expect(cardLabels(fromWork)).toEqual({ start: 'Gå fra jobb', end: 'Fremme Krokåsskiftet' });
  });
});

describe('labelsOnEveryCard', () => {
  it('keeps the labels on the first card when every card starts and ends at the same place', () => {
    expect(labelsOnEveryCard([trip({}), trip({})])).toBe(false);
  });

  it('puts them on every card when the cards end at different stops', () => {
    expect(labelsOnEveryCard([trip({}), trip({ to: birkeland })])).toBe(true);
  });
});

describe('rows', () => {
  it('describes walks by where they go', () => {
    expect(walkText(walk('start', work, grana))).toBe('til Grana');
    expect(walkText(walk('end', grana, work))).toBe('fra Grana');
    expect(walkText(walk('between', grana, birkeland))).toBe('fra Grana til Birkelandsskiftet');
  });

  it('rounds walks to whole minutes, at least one', () => {
    expect(walkMinutes(224)).toBe(4);
    expect(walkMinutes(1200)).toBe(20);
    expect(walkMinutes(10)).toBe(1);
  });

  it('adds the platform to the stop where there is one', () => {
    expect(boardingText(ride(birkeland, grana, 'C'))).toBe('Birkelandsskiftet, plattform C');
    expect(boardingText(ride())).toBe('Krokåsskiftet');
  });
});

describe('typicalDelayText', () => {
  it('tells the typical delay in whole minutes', () => {
    expect(typicalDelayText(trip({ typicalArrivalDelay: { p50Seconds: 370, p90Seconds: 600 } }))).toBe(
      'Typisk fremme 6 min senere',
    );
  });

  it('says nothing when it rounds to zero or there is none', () => {
    expect(typicalDelayText(trip({ typicalArrivalDelay: { p50Seconds: 20, p90Seconds: 60 } }))).toBeNull();
    expect(typicalDelayText(trip({}))).toBeNull();
  });
});

describe('missedTransferText', () => {
  const changeTo = (marginSeconds: number, arrivalIfMissed: string | null): RideRow => ({
    ...ride(grana, birkeland),
    serviceJourneyId: `SJ:${marginSeconds}`,
    transfer: { marginSeconds, status: marginSeconds < 0 ? 'missed' : marginSeconds > 180 ? 'good' : 'tight', walkSeconds: 0, walkCounted: false, arrivalIfMissed },
  });

  it('tells when the traveller is there if a transfer forecast as missed is not caught', () => {
    const red = trip({ rows: [ride(), changeTo(-10, '2026-11-16T07:29:40Z')] });
    // 07:29 UTC is 08:29 in Norway in winter.
    expect(missedTransferText(red)).toBe('Rekker du den ikke: fremme 08:29');
  });

  it('tells nothing for a trip whose transfers are caught, however tight', () => {
    expect(missedTransferText(trip({ rows: [ride(), changeTo(0, '2026-11-16T07:29:00Z')] }))).toBeNull();
    expect(missedTransferText(trip({ rows: [ride(), changeTo(400, '2026-11-16T07:29:00Z')] }))).toBeNull();
    expect(missedTransferText(trip({}))).toBeNull();
  });

  it('tells nothing when there is no way on after the missed transfer', () => {
    expect(missedTransferText(trip({ rows: [ride(), changeTo(-10, null)] }))).toBeNull();
  });

  it('tells of the first missed transfer when a trip has two', () => {
    const twice = trip({ rows: [ride(), changeTo(-27, '2026-11-16T18:26:00Z'), changeTo(-43, '2026-11-16T18:22:00Z')] });
    expect(missedTransferText(twice)).toBe('Rekker du den ikke: fremme 19:26');
  });
});

describe('the walk under a transfer time', () => {

  it('is the walk between the platforms, written as the transfer time is', () => {
    expect(transferWalkLine(transfer(260, 152))).toEqual({ time: '2:32', longerThanTransfer: false });
    expect(transferWalkLine(transfer(260, 40))).toEqual({ time: '0:40', longerThanTransfer: false });
  });

  it('is marked when the walk is longer than the transfer time, and not when they are the same', () => {
    expect(transferWalkLine(transfer(108, 152))).toEqual({ time: '2:32', longerThanTransfer: true });
    expect(transferWalkLine(transfer(152, 152))).toEqual({ time: '2:32', longerThanTransfer: false });
    expect(transferWalkLine(transfer(-10, 40))).toEqual({ time: '0:40', longerThanTransfer: true });
  });

  it('is not shown for a walk of less than half a minute, or where there is none', () => {
    expect(transferWalkLine(transfer(260, 30))).toEqual({ time: '0:30', longerThanTransfer: false });
    expect(transferWalkLine(transfer(260, 29))).toBeNull();
    expect(transferWalkLine(transfer(260, 0))).toBeNull();
  });

  it('is not shown for a walk between two stops, which has a row of its own and is taken off already', () => {
    expect(transferWalkLine(transfer(93, 536, true))).toBeNull();
  });

  it('is told to the screen reader after the transfer time, where it is shown', () => {
    // The walk is longer than the time there is: it has to be run.
    expect(transferSpoken(transfer(108, 152))).toBe('overgangstid 1:48, gange, må løpes 2:32');
    expect(transferSpoken(transfer(200, 152))).toBe('overgangstid 3:20, gange 2:32');
    expect(transferSpoken(transfer(260, 0))).toBe('overgangstid 4:20');
    expect(transferSpoken(transfer(93, 536, true))).toBe('overgangstid 1:33');
    expect(transferSpoken(transfer(-10, 20))).toBe('overgangstid −0:10');
  });
});

describe('the names of places', () => {
  it('have a small letter where they are common nouns, and an address keeps its own', () => {
    expect(placeName(placeRef(WORK))).toBe('jobb');
    expect(placeName(placeRef(HERE))).toBe('min posisjon');
    expect(placeName(placeRef({ id: '256', name: 'Torget 1', coordinates: { latitude: 60, longitude: 5 } }))).toBe('Torget 1');
  });
});

describe('tripOfParam', () => {
  it('is the trip the parameter names, and none otherwise', () => {
    expect(tripOfParam('oneOff')).toBe('oneOff');
    expect(tripOfParam('fromWork')).toBe('fromWork');
    expect(tripOfParam('back')).toBe('back');
    expect(tripOfParam('noe')).toBeNull();
    expect(tripOfParam(['out'])).toBeNull();
    expect(tripOfParam(undefined)).toBeNull();
  });
});

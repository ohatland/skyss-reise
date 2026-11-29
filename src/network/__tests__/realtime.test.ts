import { endsOf } from '@/network/trip';
import { toTripCard } from '@/network/cards';
import { toExpected, withExpected, withRealtime } from '@/network/realtime';
import { indexTimetable, nextBusCards } from '@/network/search';
import type { Timetable } from '@/network/timetable';
import type { NetworkStop } from '@/network/types';

const stop = (id: string, step: number): NetworkStop => ({ id, name: id, latitude: 60 + step * 0.01, longitude: 5 });
const stops = [stop('NSR:StopPlace:32541', 0), stop('a', 1), stop('b', 2), stop('work', 3)];
const HOME = stops[0].id;
const at = (clock: string) => {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};
const trip = (line: string, calls: [string, string][]) => ({
  line,
  mode: 'bus',
  journeyId: `journey:${line}`,
  stops: calls.map(([id]) => stops.findIndex((s) => s.id === id)),
  times: calls.map(([, clock]) => at(clock)),
});
const base: Timetable = {
  date: '2026-11-30',
  stops: stops.map((s) => s.id),
  trips: [trip('410', [[HOME, '07:00'], ['a', '07:10'], ['b', '07:20']]), trip('23E', [['b', '07:22'], ['work', '07:40']]), trip('24', [['b', '07:35'], ['work', '07:55']])],
};
const midnight = new Date('2026-11-30T00:00:00+01:00').getTime();
const call = (id: string, aimed: string, expected: string, actual: string | null = null, platform: string | null = null) => ({
  quay: { publicCode: platform, stopPlace: { id } },
  aimedDepartureTime: `2026-11-30T${aimed}+01:00`,
  expectedDepartureTime: `2026-11-30T${expected}+01:00`,
  actualDepartureTime: actual && `2026-11-30T${actual}+01:00`,
  cancellation: false,
});
const cards = (timetable: Timetable) =>
  nextBusCards(indexTimetable(timetable, stops, 300), { [HOME]: 0 }, { work: 0 }, at('06:55'), { aheadSeconds: 3600, transferSeconds: 60 });

describe('toExpected', () => {
  it("reads Entur's forecast in seconds from midnight, and that the vehicle has left a stop", () => {
    const expected = toExpected([call(HOME, '07:00:00', '07:03:00', '07:03:10'), call('a', '07:10:00', '07:14:00')], midnight);
    expect(expected).toEqual({
      calls: [
        { stop: HOME, aimed: at('07:00'), expected: at('07:03'), platform: null, sign: null },
        { stop: 'a', aimed: at('07:10'), expected: at('07:14'), platform: null, sign: null },
      ],
      started: true,
      cancelled: false,
    });
  });

  it('takes a vehicle whose every call is cancelled as cancelled', () => {
    expect(toExpected([{ ...call('a', '07:10:00', '07:10:00'), cancellation: true }], midnight).cancelled).toBe(true);
  });
});

describe('withExpected', () => {
  it('puts the forecast in place of the timetable and keeps the timetable beside it', () => {
    const expected = toExpected([call(HOME, '07:00:00', '07:03:00', '07:03:00'), call('a', '07:10:00', '07:14:00'), call('b', '07:20:00', '07:24:00')], midnight);
    expect(withExpected(base.trips[0], expected, base.stops)).toMatchObject({
      times: [at('07:03'), at('07:14'), at('07:24')],
      aimed: [at('07:00'), at('07:10'), at('07:20')],
      started: true,
    });
  });

  it('lets a stop the forecast lacks keep the delay of the stop before it', () => {
    const expected = toExpected([call(HOME, '07:00:00', '07:05:00')], midnight);
    expect(withExpected(base.trips[0], expected, base.stops)?.times).toEqual([at('07:05'), at('07:15'), at('07:25')]);
  });

  it('is nothing for a cancelled vehicle', () => {
    expect(withExpected(base.trips[0], { calls: [], started: false, cancelled: true }, base.stops)).toBeNull();
  });
});

describe('the search with forecasts', () => {
  it('moves to a later bus when the one the traveller is on is late for the change', () => {
    expect(cards(base)[0].rides.map((ride) => ride.line)).toEqual(['410', '23E']);
    // Four minutes late: at b at 07:24, after the 23E has left at 07:22.
    const late = new Map([['journey:410', toExpected([call(HOME, '07:00:00', '07:04:00', '07:04:00'), call('a', '07:10:00', '07:14:00'), call('b', '07:20:00', '07:24:00')], midnight)]]);
    const [card] = cards(withRealtime(base, late));
    expect(card.rides.map((ride) => ride.line)).toEqual(['410', '24']);
    expect(card.rides[0]).toMatchObject({ departs: at('07:04'), aimedDeparts: at('07:00'), live: true });
  });

  it('drops a cancelled bus', () => {
    const cancelled = new Map([['journey:23E', { calls: [], started: false, cancelled: true }]]);
    expect(cards(withRealtime(base, cancelled))[0].rides.map((ride) => ride.line)).toEqual(['410', '24']);
  });
});

describe('a card whose vehicle the traveller is walking to', () => {
  it('tells when to leave until that moment has passed, and then when the vehicle leaves', () => {
    const [found] = nextBusCards(indexTimetable(base, stops, 300), { [HOME]: 300 }, { work: 0 }, at('06:50'), { aheadSeconds: 3600, transferSeconds: 60 });
    const before = toTripCard(found, endsOf({}, 'toWork'), '2026-11-30', at('06:50'));
    expect(before).toMatchObject({ leaveAt: '2026-11-30T05:55:00.000Z', late: false });
    const walking = toTripCard(found, endsOf({}, 'toWork'), '2026-11-30', at('06:57'));
    expect(walking).toMatchObject({ leaveAt: '2026-11-30T05:55:00.000Z', late: true });
    // The walk is still told, as a row the card folds in under the first vehicle.
    expect(walking.rows[0]).toMatchObject({ kind: 'walk', position: 'start', seconds: 300 });
  });
});

describe('platforms', () => {
  it('come with the forecast, and are on the card for the vehicles looked up', () => {
    const looked = new Map([
      ['journey:23E', toExpected([call('b', '07:22:00', '07:22:00', null, 'D'), call('work', '07:40:00', '07:40:00', null, '')], midnight)],
    ]);
    const card = toTripCard(cards(withRealtime(base, looked))[0], endsOf({}, 'toWork'), '2026-11-30');
    const rides = card.rows.flatMap((row) => (row.kind === 'ride' ? [row] : []));
    expect(rides.map((ride) => [ride.line, ride.fromPlatform, ride.toPlatform])).toEqual([
      ['410', null, null],
      ['23E', 'D', null],
    ]);
  });
});

describe('toTripCard', () => {
  it("gives the card the shape of the app's cards: one per bus to board, with times, markings and transfer times", () => {
    const late = new Map([['journey:410', toExpected([call(HOME, '07:00:00', '07:01:00', '07:01:00'), call('a', '07:10:00', '07:11:00'), call('b', '07:20:00', '07:20:30')], midnight)]]);
    const card = toTripCard(cards(withRealtime(base, late))[0], endsOf({}, 'toWork'), '2026-11-30');

    expect(card.cardKey).toBe('journey:410@2026-11-30');
    expect(card.leaveAt).toBeNull();
    expect(card.arrival).toBe('2026-11-30T06:40:00.000Z');
    expect(card.departureMarking).toEqual({ kind: 'deviation', scheduledClock: '07:00' });
    const rides = card.rows.flatMap((row) => (row.kind === 'ride' ? [row] : []));
    expect(rides.map((ride) => [ride.line, ride.from.name, ride.to.name, ride.destination, ride.started])).toEqual([
      ['410', HOME, 'b', 'b', true],
      ['23E', 'b', 'work', 'work', false],
    ]);
    // At b at 07:20:30, the 23E leaves at 07:22: a minute and a half, nothing taken off for walking.
    expect(rides[1].transfer).toMatchObject({ marginSeconds: 90, status: 'tight', walkSeconds: 0, walkCounted: false });
    expect(rides[1].marking).toEqual({ kind: 'scheduled' });
  });
});

describe('where a vehicle is headed', () => {
  const signed = (id: string, clock: string, frontText: string | null) => ({ ...call(id, clock, clock), destinationDisplay: { frontText } });

  it('is what its sign says where it is boarded, once the forecast is looked up, and its last stop until then', () => {
    expect(cards(base)[0].rides[0].destination).toBe('b');
    // The sign changes on the way, and the last stop has none: it keeps that of the stop before it.
    const expected = toExpected([signed(HOME, '07:00:00', 'Lægdene - Montana'), signed('a', '07:10:00', 'Montana'), signed('b', '07:20:00', null)], midnight);
    const looked = withRealtime(base, new Map([['journey:410', expected]]));
    expect(looked.trips[0].signs).toEqual(['Lægdene - Montana', 'Montana', 'Montana']);
    expect(cards(looked)[0].rides[0].destination).toBe('Lægdene - Montana');
  });

  it('is the last stop for a vehicle whose forecast has no sign', () => {
    const looked = withRealtime(base, new Map([['journey:410', toExpected([call(HOME, '07:00:00', '07:00:00')], midnight)]]));
    expect(cards(looked)[0].rides[0].destination).toBe('b');
  });
});

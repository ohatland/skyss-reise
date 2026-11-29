import { formatClock } from '@/core/time';
import { formatMargin } from '@/core/transfer';
import { missedTransferText } from '@/core/front-page';
import type { TripCard } from '@/core/trips';
import { setLogSinks } from '@/logging/logger';
import { endsOf } from '@/network/trip';
import { linesAndStopsOf } from '@/network/cards';
import { planFrontPage, type FrontMemory } from '@/network/front';
import { datesBeside, planInNetwork, timetableFor } from '@/network/plan';
import { withRealtime, type Expected } from '@/network/realtime';
import { indexTimetable } from '@/network/search';
import { joinTimetables, secondsBetweenDates, type Timetable, type TimetableResponse } from '@/network/timetable';
import type { Network, NetworkStop } from '@/network/types';

const DAY = '2026-11-30';
// Stops about 1.1 km apart, so that none is within walking distance of another.
const stop = (id: string, step: number): NetworkStop => ({ id, name: id, latitude: 60 + step * 0.01, longitude: 5 });
const stops = [stop('home', 0), stop('near', 1), stop('a', 2), stop('b', 3), stop('work', 4)];
const at = (clock: string) => {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};
const moment = (clock: string) => new Date(`${DAY}T${clock.length === 5 ? `${clock}:00` : clock}+01:00`);
const trip = (line: string, calls: [string, string][]) => ({
  line,
  mode: 'bus',
  journeyId: `journey:${line}`,
  stops: calls.map(([id]) => stops.findIndex((s) => s.id === id)),
  times: calls.map(([, clock]) => at(clock)),
});
const timetable = (trips: ReturnType<typeof trip>[]): Timetable => ({ date: DAY, stops: stops.map((s) => s.id), trips });

/** Entur's forecast for a vehicle that is this many seconds late at every stop. */
const lateBy = (table: Timetable, line: string, seconds: number): [string, Expected] => {
  const one = table.trips.find((found) => found.line === line)!;
  return [
    one.journeyId,
    { calls: one.stops.map((s, i) => ({ stop: table.stops[s], aimed: one.times[i], expected: one.times[i] + seconds, platform: null })), started: true, cancelled: false },
  ];
};

const look = (table: Timetable, clock: string, memory: FrontMemory | null = null, over: { origin?: Record<string, number>; delays?: [string, number][]; lookUpBoarding?: boolean; fromPosition?: boolean } = {}) =>
  planFrontPage({
    ends: endsOf({}, 'toWork'),
    index: indexTimetable(withRealtime(table, new Map((over.delays ?? []).map(([line, seconds]) => lateBy(table, line, seconds)))), stops, 300),
    origin: over.origin ?? { home: 0 },
    target: { work: 0 },
    now: moment(clock),
    memory,
    lookUpBoarding: over.lookUpBoarding,
    fromPosition: over.fromPosition,
  });

/** A card as it reads: the first vehicle and when it leaves, then each change with its transfer time, and when the traveller is there. */
const text = (card: TripCard) =>
  [
    ...card.rows.flatMap((row) => (row.kind === 'ride' ? [`${row.line} ${formatClock(row.departure.expected)}${row.transfer ? ` (${formatMargin(row.transfer.marginSeconds)})` : ''}`] : [])),
    `fremme ${formatClock(card.arrival)}`,
  ].join(', ');

// The 410 from home, then the 23E from a with two minutes, or the 24 a quarter of an hour later.
const the410 = trip('410', [['home', '07:10'], ['a', '07:20']]);
const the23E = trip('23E', [['a', '07:22'], ['work', '07:40']]);
const the24 = trip('24', [['a', '07:35'], ['work', '07:55']]);
// The next 410, which only the 24 after that can follow.
const next410 = trip('411', [['home', '07:25'], ['a', '07:34']]);
const later24 = trip('25', [['a', '07:50'], ['work', '08:10']]);
const morning = timetable([the410, the23E, the24, next410, later24]);

describe('a card on the front page', () => {
  it('is one per vehicle to board next, the one that is there first on top', () => {
    const found = look(morning, '07:00');
    expect(found.trips.map(text)).toEqual(['410 07:10, 23E 07:22 (2:00), fremme 07:40', '411 07:25, 24 07:35 (1:00), fremme 07:55']);
    expect(found.hidden).toEqual([]);
    expect(found.left).toEqual([]);
  });

  it('stays until its vehicle has left, marked late once the traveller should have set out', () => {
    const walking = { origin: { home: 240 } };
    expect(look(morning, '07:05', null, walking).trips[0]).toMatchObject({ late: false, left: false });
    // Four minutes to walk, and three until it leaves.
    expect(look(morning, '07:07', null, walking).trips[0]).toMatchObject({ late: true, left: false, cardKey: `journey:410@${DAY}` });
  });

  it('is set aside when another card leaves no earlier and is there no later', () => {
    // A 409 two minutes before the 410, which catches the same onward bus.
    const earlier = trip('409', [['home', '07:08'], ['a', '07:18']]);
    const onward = trip('23E', [['a', '07:24'], ['work', '07:40']]);
    const found = look(timetable([earlier, the410, onward]), '07:00');
    expect(found.trips.map(text)).toEqual(['410 07:10, 23E 07:24 (4:00), fremme 07:40']);
    expect(found.hidden.map(text)).toEqual(['409 07:08, 23E 07:24 (6:00), fremme 07:40']);
  });

  it('is not set aside by a card with a tight change when its own changes are all comfortable', () => {
    const earlier = trip('409', [['home', '07:08'], ['a', '07:18']]);
    const found = look(timetable([earlier, the410, the23E]), '07:00');
    // There at the same minute, the one with comfortable changes stands first.
    expect(found.trips.map(text)).toEqual(['409 07:08, 23E 07:22 (4:00), fremme 07:40', '410 07:10, 23E 07:22 (2:00), fremme 07:40']);
    expect(found.hidden).toEqual([]);
  });
});

describe('a departure Entur lists twice', () => {
  const twin = { ...the410, journeyId: 'journey:410-twin' };
  const table = timetable([the410, twin, the23E]);

  it('is one card, and both journeys are asked about', () => {
    const found = look(table, '07:00');
    expect(found.trips.map(text)).toEqual(['410 07:10, 23E 07:22 (2:00), fremme 07:40']);
    expect(found.lookUp.map((one) => one.journeyId)).toEqual(['journey:410', 'journey:23E', 'journey:410-twin']);
  });

  it('is the journey that reports', () => {
    const index = indexTimetable(withRealtime(table, new Map([lateBy({ ...table, trips: [twin] }, '410', 60)])), stops, 300);
    const found = planFrontPage({ ends: endsOf({}, 'toWork'), index, origin: { home: 0 }, target: { work: 0 }, now: moment('07:00'), memory: null });
    expect(found.trips.map((card) => [card.cardKey, text(card)])).toEqual([[`journey:410-twin@${DAY}`, '410 07:11, 23E 07:22 (1:00), fremme 07:40']]);
  });
});

describe('a vehicle that has just left', () => {
  it('has a card for five minutes, apart from the cards still to catch', () => {
    const found = look(morning, '07:12');
    expect(found.trips.map(text)).toEqual(['411 07:25, 24 07:35 (1:00), fremme 07:55']);
    expect(found.left.map(text)).toEqual(['410 07:10, 23E 07:22 (2:00), fremme 07:40']);
    expect(found.left[0]).toMatchObject({ left: true, late: false });
    expect(look(morning, '07:15').left).toHaveLength(1);
    expect(look(morning, '07:15:01').left).toEqual([]);
  });

  it('is kept for "show more" when a card still to catch is there as soon', () => {
    // A 409 that left at 07:08 and a 410 still to come, both for the same 23E.
    const earlier = trip('409', [['home', '07:08'], ['a', '07:18']]);
    const onward = trip('23E', [['a', '07:24'], ['work', '07:40']]);
    const found = look(timetable([earlier, the410, onward]), '07:09');
    expect(found.left).toEqual([]);
    expect(found.hidden.map((card) => [text(card), card.left])).toEqual([['409 07:08, 23E 07:24 (6:00), fremme 07:40', true]]);
  });

  it('has not left when it is late: with the forecast it is a card as before', () => {
    const found = look(morning, '07:12', null, { delays: [['410', 180]] });
    expect(found.left).toEqual([]);
    expect(found.trips.map(text)[0]).toBe('410 07:13, 24 07:35 (12:00), fremme 07:55');
  });

  it('has passed once it has left the stop its card boards it at, though it calls at another stop within reach after', () => {
    const through = trip('410', [['home', '07:10'], ['near', '07:13'], ['a', '07:20']]);
    const table = timetable([through, the23E]);
    const from = (found: { rows: TripCard['rows'] }) => found.rows.find((row) => row.kind === 'ride');
    // Home lets the traveller leave latest: the other stop is ten minutes away, and the bus there three minutes later.
    const both = { origin: { home: 0, near: 600 } };
    expect(from(look(table, '07:09', null, both).trips[0])).toMatchObject({ from: { id: 'home' } });
    const gone = look(table, '07:11', null, both);
    expect(gone.trips).toEqual([]);
    expect(gone.left.map((card) => [card.left, from(card)?.from.id])).toEqual([[true, 'home']]);
    // It is not a card from the other stop meanwhile, and is gone five minutes after it left home.
    expect(look(table, '07:15:01', null, both)).toMatchObject({ trips: [], left: [], hidden: [] });
  });

  it('is boarded at the later stop when that lets the traveller leave later, and has not passed until it has left it', () => {
    const through = trip('410', [['home', '07:10'], ['near', '07:13'], ['a', '07:20']]);
    const found = look(timetable([through, the23E]), '07:11', null, { origin: { home: 600, near: 0 } });
    expect(found.left).toEqual([]);
    expect(found.trips[0]).toMatchObject({ late: false, left: false });
    expect(found.trips[0].rows.find((row) => row.kind === 'ride')).toMatchObject({ from: { id: 'near' } });
  });
});

describe('a change that turns tight or is missed', () => {
  // The first look shows the 410 with two minutes to the 23E.
  const first = look(morning, '07:00');

  it('stays on its card, and the card is no longer the best', () => {
    // The 410 is 90 seconds late: half a minute to the 23E.
    const found = look(morning, '07:01', first.memory, { delays: [['410', 90]] });
    expect(found.trips.map(text)).toEqual(['411 07:25, 24 07:35 (1:00), fremme 07:55', '410 07:11, 23E 07:22 (0:30), fremme 07:40']);
  });

  it('stays in red until it is missed by more than three minutes, with when the traveller is there otherwise', () => {
    const found = look(morning, '07:01', first.memory, { delays: [['410', 300]] });
    const red = found.trips.find((card) => card.cardKey === `journey:410@${DAY}`)!;
    expect(text(red)).toBe('410 07:15, 23E 07:22 (−3:00), fremme 07:40');
    expect(missedTransferText(red)).toBe('Rekker du den ikke: fremme 07:55');
  });

  it('is given up when it is missed by more than that, and does not come back until it is caught', () => {
    const givenUp = look(morning, '07:01', first.memory, { delays: [['410', 301]] });
    expect(givenUp.trips.map(text)).toContain('410 07:15, 24 07:35 (9:59), fremme 07:55');
    expect(givenUp.memory.removed).toHaveLength(1);

    // Two minutes too late: nothing changes.
    const still = look(morning, '07:02', givenUp.memory, { delays: [['410', 240]] });
    expect(still.trips.map(text)).toContain('410 07:14, 24 07:35 (11:00), fremme 07:55');
    expect(still.memory.removed).toHaveLength(1);

    // Caught with nothing to spare: it is back.
    const back = look(morning, '07:03', still.memory, { delays: [['410', 120]] });
    expect(back.trips.map(text)).toContain('410 07:12, 23E 07:22 (0:00), fremme 07:40');
    expect(back.memory.removed).toEqual([]);
  });

  it('is not shown when it is first seen as missed, nor as tight while a safer way lies behind it', () => {
    expect(look(morning, '07:01', null, { delays: [['410', 150]] }).trips.map(text)).toContain('410 07:12, 24 07:35 (12:30), fremme 07:55');
    expect(look(morning, '07:01', null, { delays: [['410', 90]] }).trips.map(text)).toContain('410 07:11, 24 07:35 (13:30), fremme 07:55');
  });

  it('is shown in red when it is first seen as missed by no more than a minute and no way has the minute', () => {
    const only = timetable([the410, the23E]);
    const [red] = look(only, '07:01', null, { delays: [['410', 150]] }).trips;
    expect(text(red)).toBe('410 07:12, 23E 07:22 (−0:30), fremme 07:40');
    // With no way on that is caught, there is nothing to tell under it.
    expect(missedTransferText(red)).toBeNull();
    expect(text(look(only, '07:01', null, { delays: [['410', 180]] }).trips[0])).toBe('410 07:13, 23E 07:22 (−1:00), fremme 07:40');
    // Missed by more than the minute, it is not taken, and the bus leads nowhere.
    expect(look(only, '07:01', null, { delays: [['410', 181]] }).trips).toEqual([]);
  });

  it('is shown in red with when the traveller is there otherwise, where a later way is caught with less than a minute', () => {
    // After the 23E, a 26 that leaves a as the late 410 is there: caught with nothing to spare, so no way has the minute.
    const the26 = trip('26', [['a', '07:22:30'], ['work', '07:50']]);
    const [red] = look(timetable([the410, the23E, the26]), '07:01', null, { delays: [['410', 150]] }).trips;
    expect(text(red)).toBe('410 07:12, 23E 07:22 (−0:30), fremme 07:40');
    expect(missedTransferText(red)).toBe('Rekker du den ikke: fremme 07:50');
  });

  it('is not taken again at first sight once it has been given up', () => {
    const first = look(morning, '07:00');
    const givenUp = look(timetable([the410, the23E]), '07:01', first.memory, { delays: [['410', 301]] });
    expect(givenUp.memory.removed).toHaveLength(1);
    // Half a minute too late: within the minute, but given up, and so not shown.
    expect(look(timetable([the410, the23E]), '07:02', givenUp.memory, { delays: [['410', 150]] }).trips).toEqual([]);
  });

  it('is shown as tight when there is no safer way', () => {
    const found = look(timetable([the410, the23E]), '07:01', null, { delays: [['410', 90]] });
    expect(found.trips.map(text)).toEqual(['410 07:11, 23E 07:22 (0:30), fremme 07:40']);
  });
});

describe('a trip that lasts far longer than the fastest one', () => {
  // The 420 is at work in half an hour. The 430 leaves five minutes before it, and waits at a until nine.
  const fast = trip('420', [['home', '07:10'], ['work', '07:40']]);
  const waits = trip('430', [['home', '07:05'], ['a', '07:15']]);
  const atNine = trip('431', [['a', '09:00'], ['work', '09:20']]);

  it('is not shown, nor kept for "show more", when it lasts more than twice as long and half an hour more', () => {
    const found = look(timetable([fast, waits, atNine]), '07:00');
    expect(found.trips.map(text)).toEqual(['420 07:10, fremme 07:40']);
    expect(found.hidden).toEqual([]);
    // Its vehicle can still be picked by a traveller who is on it.
    expect(found.boarding[0].choices.map((choice) => choice.line)).toEqual(['430', '420']);
  });

  it('is shown when it is the only one, so that the front page is never empty while a bus goes', () => {
    expect(look(timetable([waits, atNine]), '07:00').trips.map(text)).toEqual(['430 07:05, 431 09:00 (105:00), fremme 09:20']);
  });

  it('is shown when it lasts more than twice as long but less than half an hour more', () => {
    // Ten minutes against thirty-five: more than twice, and twenty-five minutes more.
    const quick = trip('440', [['home', '07:10'], ['work', '07:20']]);
    const slow = trip('441', [['home', '07:12'], ['work', '07:47']]);
    const found = look(timetable([quick, slow]), '07:10');
    expect([...found.trips, ...found.hidden].map(text)).toEqual(['440 07:10, fremme 07:20', '441 07:12, fremme 07:47']);
  });

  it('is shown when it lasts half an hour more but not twice as long', () => {
    const long = trip('450', [['home', '07:10'], ['work', '08:10']]);
    const longer = trip('451', [['home', '07:12'], ['work', '08:50']]);
    const found = look(timetable([long, longer]), '07:10');
    expect([...found.trips, ...found.hidden].map(text)).toEqual(['450 07:10, fremme 08:10', '451 07:12, fremme 08:50']);
  });

  it('counts from now for a card the traveller should have set out for, and from when it leaves otherwise', () => {
    // A bus in fifty minutes that is at work in half an hour is as fast as one that leaves now.
    const later = trip('421', [['home', '07:50'], ['work', '08:20']]);
    expect(look(timetable([fast, later]), '07:00').trips.map(text)).toEqual(['420 07:10, fremme 07:40', '421 07:50, fremme 08:20']);
  });
});

describe('with the walk counted from where the phone is', () => {
  // Ten minutes on foot to the stop. The 460 leaves in five, the 461 in twenty.
  const soon = trip('460', [['home', '07:05'], ['work', '07:30']]);
  const then = trip('461', [['home', '07:20'], ['work', '07:50']]);
  const table = timetable([soon, then]);
  const walk = { origin: { home: 600 } };

  it('shows a card the traveller does not catch on foot below those they do, and still shows it', () => {
    const found = look(table, '07:00', null, { ...walk, fromPosition: true });
    expect(found.trips.map((card) => [text(card), card.late])).toEqual([
      ['461 07:20, fremme 07:50', false],
      ['460 07:05, fremme 07:30', true],
    ]);
    expect(found.hidden).toEqual([]);
  });

  it('leaves the order as it was when the walk is from the address', () => {
    expect(look(table, '07:00', null, walk).trips.map((card) => [text(card), card.late])).toEqual([
      ['460 07:05, fremme 07:30', true],
      ['461 07:20, fremme 07:50', false],
    ]);
  });
});

describe('what the front page asks Entur about', () => {
  it('is the vehicles of the cards shown, and those that have left by the timetable within ten minutes', () => {
    expect(look(morning, '07:00').lookUp.map((one) => one.journeyId)).toEqual(['journey:410', 'journey:23E', 'journey:411', 'journey:24']);
    // At 07:18 the 410 is no card any more, but may be eight minutes late.
    expect(look(morning, '07:18').lookUp.map((one) => one.journeyId)).toEqual(['journey:411', 'journey:24', 'journey:410']);
    expect(look(morning, '07:21').lookUp.map((one) => one.journeyId)).toEqual(['journey:411', 'journey:24']);
  });
});

describe('the vehicles to pick among', () => {
  it('are those of the cards, by stop with the nearest first, with the one that has just passed', () => {
    const through = trip('410', [['home', '07:10'], ['a', '07:20']]);
    const fromNear = trip('412', [['near', '07:16'], ['a', '07:21']]);
    const found = look(timetable([through, fromNear, the23E, the24, next410, later24]), '07:12', null, { origin: { home: 0, near: 120 } });
    expect(found.boarding.map((one) => [one.stop.name, one.choices.map((choice) => `${choice.line} ${formatClock(choice.expected)}${choice.passed ? ' passert' : ''}`)])).toEqual([
      ['home', ['410 07:10 passert', '411 07:25']],
      ['near', ['412 07:16']],
    ]);
  });

  it('leave out one that leaves more than half an hour ahead, and are all asked about for the picker', () => {
    const far = trip('413', [['home', '07:50'], ['work', '08:20']]);
    const table = timetable([the410, the23E, the24, far]);
    expect(look(table, '07:00').boarding[0].choices.map((choice) => choice.line)).toEqual(['410']);
    expect(look(table, '07:00', null, { lookUpBoarding: true }).lookUp.map((one) => one.journeyId)).toContain('journey:410');
  });
});

describe('what the map shows', () => {
  it('is the lines of the cards, those behind "show more" and those that have just left too, and the stops they use', () => {
    const earlier = trip('409', [['home', '07:08'], ['a', '07:18']]);
    const onward = trip('23E', [['a', '07:24'], ['work', '07:40']]);
    const unused = trip('99', [['b', '07:00'], ['near', '07:30']]);
    const found = look(timetable([earlier, the410, onward, unused]), '07:09');
    const { lines, stops: used } = linesAndStopsOf([...found.trips, ...found.left, ...found.hidden], stops);
    expect(lines.sort()).toEqual(['23E', '409', '410']);
    expect(used.map((one) => one.id)).toEqual(['home', 'a', 'work']);
  });
});

describe('the night after midnight', () => {
  const night = '2026-12-01';

  it('needs the timetable of the day before in the small hours, and of the day after late in the evening', () => {
    expect(datesBeside(night, at('00:30'))).toEqual([DAY]);
    expect(datesBeside(night, at('12:00'))).toEqual([]);
    expect(datesBeside(night, at('21:30'))).toEqual(['2026-12-02']);
  });

  it('joins in the runs of the day before that are still under way, with their own service date', () => {
    // A night bus at 00:40, which belongs to the day before, and the same journey in the evening of that day.
    const nightBus = { ...trip('N', [['home', '00:40'], ['work', '01:20']]), times: [at('24:40'), at('25:20')] };
    const evening = trip('E', [['home', '19:00'], ['work', '19:40']]);
    const joined = joinTimetables({ date: night, stops: stops.map((s) => s.id), trips: [] }, [timetable([nightBus, evening])], at('00:30') - 3600, at('00:30') + 3 * 3600);
    expect(secondsBetweenDates(DAY, night)).toBe(86400);
    expect(joined.trips).toEqual([{ ...nightBus, date: DAY, times: [at('00:40'), at('01:20')] }]);

    const found = planFrontPage({
      ends: endsOf({}, 'toWork'),
      index: indexTimetable(joined, stops, 300),
      origin: { home: 0 },
      target: { work: 0 },
      now: new Date(`${night}T00:30:00+01:00`),
      memory: null,
    });
    expect(found.trips.map(text)).toEqual(['N 00:40, fremme 01:20']);
    // The vehicle is that of the day before: on board follows it by that date.
    expect(found.trips[0].rows[0]).toMatchObject({ date: DAY });
    expect(found.lookUp).toEqual([{ journeyId: 'journey:N', date: DAY }]);
  });
});

describe('planInNetwork', () => {
  const HOME = 'NSR:StopPlace:32541';
  const work = { id: 'work', name: 'Kokstad', latitude: 60.283051, longitude: 5.242414 };
  const network: Network = {
    builtAt: 'front-test',
    date: DAY,
    lines: ['N'],
    patterns: [{ id: 'pattern:N', line: 'N', lineId: 'line:N', mode: 'bus', stops: [], arrive: [], depart: [] }],
    stops: [{ id: HOME, name: 'Krokåsskiftet', latitude: 60.4, longitude: 5.2 }, work],
    fastestSeconds: { toWork: null, fromWork: null },
    limits: { maxVehicles: 4, slowerFactor: 2.25, transferWalkMetres: 300, transferSeconds: 60, addressWalkMetres: 2000 },
  };

  beforeEach(() => setLogSinks([]));

  it('finds the night bus of the day before after midnight, and asks for its forecast by that date', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const { query, variables } = JSON.parse(init.body as string) as { query: string; variables: Record<string, unknown> };
      let data: unknown;
      if (query.includes('NetworkTimetable')) {
        asked.push(`timetable ${String(variables.date)}`);
        const response: TimetableResponse = {
          lines: [
            {
              publicCode: 'N',
              transportMode: 'bus',
              journeyPatterns: [
                {
                  quays: [{ stopPlace: { id: HOME } }, { stopPlace: { id: work.id } }],
                  // Only the day before has the run, forty minutes past midnight.
                  serviceJourneysForDate: variables.date === DAY ? [{ id: 'journey:N', passingTimes: [{ departure: { time: '00:40:00', dayOffset: 1 } }, { departure: { time: '01:20:00', dayOffset: 1 } }] }] : [],
                },
              ],
            },
          ],
        };
        data = response;
      } else {
        asked.push(`forecast ${String(variables.date)}`);
        data = {
          j0: {
            estimatedCalls: [
              { quay: { publicCode: null, stopPlace: { id: HOME } }, aimedDepartureTime: '2026-12-01T00:40:00+01:00', expectedDepartureTime: '2026-12-01T00:43:00+01:00', actualDepartureTime: null, cancellation: false },
              { quay: { publicCode: null, stopPlace: { id: work.id } }, aimedDepartureTime: '2026-12-01T01:20:00+01:00', expectedDepartureTime: '2026-12-01T01:23:00+01:00', actualDepartureTime: null, cancellation: false },
            ],
          },
        };
      }
      return { ok: true, status: 200, json: async () => ({ data }) } as Response;
    }) as unknown as typeof fetch;

    const plan = await planInNetwork(network, 'toWork', new Date('2026-12-01T00:30:00+01:00'), { entur: { fetchImpl } });
    expect(asked).toEqual(['timetable 2026-12-01', `timetable ${DAY}`, `forecast ${DAY}`]);
    expect(plan.trips.map(text)).toEqual(['N 00:43, fremme 01:23']);
    expect(plan.trips[0].rows[0]).toMatchObject({ date: DAY, serviceJourneyId: 'journey:N' });
  });

  it('does not give up the timetable with the screen that asked for it first, since others wait for the same answer', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      signals.push(init.signal);
      return { ok: true, status: 200, json: async () => ({ data: { lines: [] } }) } as Response;
    }) as unknown as typeof fetch;
    const asking = new AbortController();
    await timetableFor({ ...network, builtAt: 'shared' }, DAY, { fetchImpl, signal: asking.signal });
    expect(signals).toEqual([undefined]);
  });
});

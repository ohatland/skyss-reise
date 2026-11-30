import { earliestFinder, earliestWith, indexTimetable, momentAt, nextBusCards, secondsInto, worthShowing } from '@/network/search';
import { addTrips, type Timetable } from '@/network/timetable';
import type { NetworkStop } from '@/network/types';

// Stops about 1.1 km apart, so that none is within walking distance of another, and one beside b.
const stop = (id: string, step: number, east = 0): NetworkStop => ({ id, name: id, latitude: 60 + step * 0.01, longitude: 5 + east });
const stops = [stop('home', 0), stop('a', 1), stop('b', 2), stop('b2', 2, 0.002), stop('c', 3), stop('work', 4)];
const at = (clock: string) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60;
};
const trip = (line: string, calls: [string, string][]) => ({
  line,
  mode: 'bus',
  journeyId: `${line}@${calls[0][1]}`,
  stops: calls.map(([id]) => stops.findIndex((s) => s.id === id)),
  times: calls.map(([, clock]) => at(clock)),
});
const timetable = (trips: ReturnType<typeof trip>[]): Timetable => ({ date: '2026-11-30', stops: stops.map((s) => s.id), trips });
const cards = (table: Timetable, clock: string, over = {}) =>
  nextBusCards(indexTimetable(table, stops, 300), { home: 0 }, { work: 0, c: 300 }, at(clock), { aheadSeconds: 3600, transferSeconds: 60, ...over });
const text = (card: { rides: { line: string; from: NetworkStop; to: NetworkStop }[] }) => card.rides.map((r) => `${r.line} ${r.from.id}>${r.to.id}`).join(' | ');

describe('nextBusCards', () => {
  const direct = trip('direct', [['home', '07:00'], ['a', '07:10'], ['b', '07:20'], ['c', '07:30'], ['work', '07:40']]);
  const first = trip('first', [['home', '07:05'], ['a', '07:12'], ['b', '07:18']]);
  const second = trip('second', [['b', '07:20'], ['work', '07:32']]);

  it('gives one card per vehicle that can be boarded, with the way on that is there first', () => {
    const found = cards(timetable([direct, first, second]), '06:55');
    expect(found.map((card) => [text(card), card.arrival])).toEqual([
      // Off first at b at 07:18, two minutes to the second, there at 07:32.
      ['first home>b | second b>work', at('07:32')],
      // The direct one is there at 07:35 by walking from c, but changing to the first at a catches the second too.
      ['direct home>a | first a>b | second b>work', at('07:32')],
    ]);
    expect(found[0].rides[1].marginSeconds).toBe(120);
    expect(found[1].rides[1].marginSeconds).toBe(120);
  });

  it('does not offer a vehicle that has left, nor one beyond the time looked ahead', () => {
    expect(cards(timetable([direct, first, second]), '07:01').map(text)).toEqual(['first home>b | second b>work']);
    expect(cards(timetable([direct, first, second]), '06:55', { aheadSeconds: 420 }).map(text)).toEqual(['direct home>a | first a>b | second b>work']);
  });

  it('takes a change only when the least time for one is left', () => {
    const tight = trip('second', [['b', '07:18'], ['work', '07:30']]);
    // The first is at b at 07:18, when the second leaves: no change, and the first leads nowhere.
    expect(cards(timetable([first, tight]), '06:55').map(text)).toEqual([]);
    expect(cards(timetable([first, tight]), '06:55', { transferSeconds: 0 }).map(text)).toEqual(['first home>b | second b>work']);
  });

  it('walks between two stops close by to change, and counts the walk in the margin', () => {
    const onward = trip('onward', [['b2', '07:25'], ['work', '07:35']]);
    const [card] = cards(timetable([first, onward]), '06:55');
    expect(text(card)).toBe('first home>b | onward b2>work');
    expect(card.rides[1].walkSecondsBefore).toBeGreaterThan(60);
    expect(card.rides[1].marginSeconds).toBeCloseTo(7 * 60 - card.rides[1].walkSecondsBefore);
  });

  it('counts the walk from the address, and keeps the card until the vehicle has left', () => {
    const index = indexTimetable(timetable([direct]), stops, 300);
    const options = { aheadSeconds: 3600, transferSeconds: 60 };
    const [card] = nextBusCards(index, { home: 240 }, { work: 0 }, at('06:50'), options);
    expect(card.leaveAt).toBe(at('06:56'));
    // The traveller should have set out a minute ago, and may be on the way: the card stays.
    expect(nextBusCards(index, { home: 240 }, { work: 0 }, at('06:57'), options).map((one) => one.leaveAt)).toEqual([at('06:56')]);
    // The vehicle has left.
    expect(nextBusCards(index, { home: 240 }, { work: 0 }, at('07:01'), options)).toEqual([]);
  });
});

describe('two stop places with one name', () => {
  it('are one place: changing between them is no walk', () => {
    const terminal = [...stops.slice(0, 2), { ...stops[2], name: 'Lagunen terminal' }, { ...stops[3], name: 'Lagunen terminal' }, ...stops.slice(4)];
    const first = trip('first', [['home', '07:05'], ['b', '07:18']]);
    const onward = trip('onward', [['b2', '07:25'], ['work', '07:35']]);
    const table = timetable([first, onward]);
    const [card] = nextBusCards(indexTimetable(table, terminal, 300), { home: 0 }, { work: 0 }, at('06:55'), { aheadSeconds: 3600, transferSeconds: 60 });
    expect(card.rides[1]).toMatchObject({ walkSecondsBefore: 0, marginSeconds: 7 * 60 });
  });
});

describe('the walk from the last stop', () => {
  it('is taken when it is there sooner than riding to the door', () => {
    const direct = trip('direct', [['home', '07:00'], ['c', '07:30'], ['work', '07:40']]);
    const [card] = cards(timetable([direct]), '06:55');
    expect(text(card)).toBe('direct home>c');
    expect(card.arrival).toBe(at('07:35'));
    expect(card.walkSecondsAfter).toBe(300);
  });
});

describe('earliestWith', () => {
  it('rides the vehicle given, though another would be there sooner', () => {
    const slow = trip('slow', [['home', '07:00'], ['work', '08:00']]);
    const fast = trip('fast', [['home', '07:01'], ['work', '07:20']]);
    const index = indexTimetable(timetable([slow, fast]), stops, 300);
    const found = earliestWith(index, { trip: 0, position: 0 }, new Map([[5, 0]]), 60);
    expect(found?.rides.map((ride) => ride.line)).toEqual(['slow']);
    expect(found?.arrival).toBe(at('08:00'));
  });
});

describe('worthShowing', () => {
  it('sets aside a card when another leaves no earlier and is there no later', () => {
    const card = (leaveAt: string, arrival: string) => ({ rides: [], leaveAt: at(leaveAt), arrival: at(arrival), walkSecondsBefore: 0, walkSecondsAfter: 0 });
    const early = card('07:00', '08:00');
    const better = card('07:05', '07:50');
    const later = card('07:20', '08:10');
    const { shown, hidden } = worthShowing([better, early, later]);
    expect(shown).toEqual([better, later]);
    expect(hidden).toEqual([early]);
  });
});

describe('addTrips', () => {
  it('reads one time per stop of the variant, and leaves out a run whose times do not match its stops', () => {
    const table: Timetable = { date: '2026-11-30', stops: ['a', 'b'], trips: [] };
    const time = (clock: string, dayOffset = 0) => ({ departure: { time: clock, dayOffset } });
    addTrips(
      table,
      {
        lines: [
          {
            publicCode: '410',
            transportMode: 'bus',
            journeyPatterns: [
              {
                quays: [{ stopPlace: { id: 'a' } }, { stopPlace: { id: 'outside' } }, { stopPlace: { id: 'b' } }],
                serviceJourneysForDate: [
                  { id: 'j1', passingTimes: [time('23:50:00'), time('23:55:00'), time('00:05:00', 1)] },
                  { id: 'short', passingTimes: [time('07:00:00')] },
                ],
              },
            ],
          },
        ],
      },
      new Map([['a', 0], ['b', 1]]),
    );
    expect(table.trips).toEqual([{ line: '410', mode: 'bus', journeyId: 'j1', stops: [0, 1], times: [85800, 86700] }]);
  });
});

describe('secondsInto and momentAt', () => {
  it('count from midnight in Norway', () => {
    expect(secondsInto('2026-11-30', new Date('2026-11-30T07:00:00+01:00'))).toBe(7 * 3600);
    expect(momentAt('2026-11-30', 7 * 3600)).toBe('2026-11-30T06:00:00.000Z');
  });
});

describe('a change counted as less than no time', () => {
  const places = [stop('home', 0), stop('b', 2), stop('c', 3), stop('work', 5)];
  const [home, b, c, work] = [0, 1, 2, 3];
  const run = (line: string, calls: [number, number][]) => ({ line, mode: 'bus', journeyId: line, stops: calls.map(([id]) => id), times: calls.map(([, time]) => time) });
  const rides = (trips: ReturnType<typeof run>[], transferSeconds: number, where = places) =>
    earliestWith(indexTimetable({ date: '2026-11-30', stops: where.map((one) => one.id), trips }, where, 300), { trip: 0, position: 0 }, new Map([[work, 0]]), transferSeconds)?.rides.map(
      (ride) => `${ride.line} ${ride.from.id}>${ride.to.id}`,
    );
  // There half a minute after the vehicles at 07:20 have left.
  const first = run('first', [[home, at('07:00')], [b, at('07:20') + 30]]);
  const onward = run('onward', [[b, at('07:25')], [work, at('07:40')]]);

  // On the morning of 30 November 2026 a vehicle was read as what had brought the traveller to the stop where it was
  // itself boarded, and the search never ended.
  it('does not come back, by a walk of no time, to where a vehicle was boarded before it was boarded', () => {
    const terminal = [places[0], { ...places[b], name: 'B' }, { ...places[b], id: 'b2', name: 'B', longitude: 5.002 }, places[3]];
    expect(rides([first, run('ring', [[b, at('07:20')], [c, at('07:20')]]), onward], -60, terminal)).toEqual(['first home>b', 'onward b>work']);
  });

  it('does not come back by one vehicle to where another was boarded before it was boarded', () => {
    const there = run('there', [[b, at('07:20')], [c, at('07:20')]]);
    const back = run('back', [[c, at('07:20')], [b, at('07:20')]]);
    expect(rides([first, there, back, onward], -60)).toEqual(['first home>b', 'onward b>work']);
  });

  it('does not come back to another side of the terminal where it was boarded before it was boarded', () => {
    const terminal = [places[0], { ...places[b], name: 'B' }, { ...places[b], id: 'b2', name: 'B', longitude: 5.002 }, places[3], places[2]];
    const [b2, far] = [2, 4];
    const there = run('there', [[b, at('07:20')], [far, at('07:20')]]);
    const back = run('back', [[far, at('07:20')], [b2, at('07:20')]]);
    const fromB2 = run('onward', [[b2, at('07:25')], [work, at('07:40')]]);
    expect(rides([first, there, back, fromB2], -60, terminal)).toEqual(['first home>b', 'onward b2>work']);
  });

  it('still takes one that left within the minute', () => {
    expect(rides([first, run('missed', [[b, at('07:19') + 40], [work, at('07:30')]]), onward], -60)).toEqual(['first home>b', 'missed b>work']);
    expect(rides([first, run('missed', [[b, at('07:19') + 40], [work, at('07:30')]]), onward], 0)).toEqual(['first home>b', 'onward b>work']);
  });

  it('goes back to where the first vehicle was boarded when that is the way on', () => {
    const out = run('out', [[home, at('07:00')], [b, at('07:10')]]);
    const back = run('back', [[b, at('07:12')], [home, at('07:22')]]);
    const direct = run('direct', [[home, at('07:25')], [work, at('07:45')]]);
    for (const seconds of [60, 0, -60]) expect(rides([out, back, direct], seconds)).toEqual(['out home>b', 'back b>home', 'direct home>work']);
  });

  it('leaves nothing behind for the next search', () => {
    const index = indexTimetable({ date: '2026-11-30', stops: places.map((one) => one.id), trips: [first, onward] }, places, 300);
    const search = (trip: number) => earliestWith(index, { trip, position: 0 }, new Map([[work, 0]]), 0);
    const alone = search(1);
    expect(search(0)?.rides).toHaveLength(2);
    expect(search(1)).toEqual(alone);
    expect(earliestWith(index, { trip: 0, position: 0 }, new Map([[c, 0]]), 0)).toBeNull();
    expect(search(1)).toEqual(alone);
  });
});

describe('earliestFinder', () => {
  // Numbers that look random and are the same every time.
  const numbers = (seed: number) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

  /** Short runs between a few stops close in time, so that changes are tight, missed by a little, and lead out and back. */
  const network = (random: () => number) => {
    const places = Array.from({ length: 9 }, (_, i) => ({ ...stop(`s${i}`, Math.floor(i / 2), (i % 2) * 0.002), name: i < 4 ? `terminal ${Math.floor(i / 2)}` : `s${i}` }));
    const trips = Array.from({ length: 45 }, (_, t) => {
      const ids: number[] = [];
      while (ids.length < 2 + Math.floor(random() * 4)) {
        const next = Math.floor(random() * places.length);
        if (next !== ids[ids.length - 1]) ids.push(next);
      }
      let time = at('07:00') + Math.floor(random() * 60) * 30;
      const times = ids.map(() => (time += Math.floor(random() * 4) * 20));
      return { line: `${t}`, mode: 'bus', journeyId: `${t}`, stops: ids, times };
    });
    return indexTimetable({ date: '2026-11-30', stops: places.map((one) => one.id), trips }, places, 300);
  };

  it('finds the same ways as a search for one vehicle at a time', () => {
    const random = numbers(3);
    let ways = 0;
    for (let round = 0; round < 60; round++) {
      const index = network(random);
      const target = new Map([
        [8, 0],
        [5, 90],
      ]);
      const until = at('07:00') + 1500;
      const find = earliestFinder(index, target, until);
      index.timetable.trips.forEach((run, t) => {
        for (let position = 0; position < run.stops.length - 1; position++) {
          for (const seconds of [0, 60, -60]) {
            const found = find({ trip: t, position }, seconds);
            expect(found).toEqual(earliestWith(index, { trip: t, position }, target, seconds, until));
            if (found && found.rides.length > 1) ways += 1;
          }
        }
      });
    }
    // Not for want of ways with changes to compare.
    expect(ways).toBeGreaterThan(1000);
  });
});

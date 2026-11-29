import { at } from '@/entur/__fixtures__/calls';
import { boardingInNetwork } from '@/network/boarding';
import { indexTimetable } from '@/network/search';
import type { TimetableTrip } from '@/network/timetable';
import type { NetworkStop } from '@/network/types';

const DAY = '2026-11-16';
// Møhlenpris, a stop across the road with another name, the other side of a terminal with the same name, and one far off.
const stops: NetworkStop[] = [
  { id: 'mohlenpris', name: 'Møhlenpris', latitude: 60, longitude: 5 },
  { id: 'across', name: 'Dokken', latitude: 60, longitude: 5.002 },
  { id: 'mohlenpris2', name: 'Møhlenpris', latitude: 60.001, longitude: 5 },
  { id: 'far', name: 'Krokåsskiftet', latitude: 60.1, longitude: 5 },
];
const sec = (clock: string) => {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};
const run = (id: string, line: string, from: string, departs: string, more: Partial<TimetableTrip> = {}): TimetableTrip => ({
  line,
  mode: 'bus',
  journeyId: id,
  stops: [stops.findIndex((one) => one.id === from), 3],
  times: [sec(departs), sec(departs) + 1800],
  ...more,
});
const listed = (trips: TimetableTrip[], now: string, stop = 'mohlenpris') =>
  boardingInNetwork(indexTimetable({ date: DAY, stops: stops.map((one) => one.id), trips }, stops, 300), stop, new Date(at(now))).map(
    (one) => `${one.stop.name}: ${one.choices.map((choice) => `${choice.line}${choice.passed ? ' passert' : ''}`).join(', ')}`,
  );

describe('boardingInNetwork', () => {
  it('lists what leaves the stop the traveller waits at and the stops within a walk of it, by the name of the stop', () => {
    const trips = [run('a', '410', 'mohlenpris', '16:05'), run('b', '400', 'mohlenpris2', '16:03'), run('c', '3', 'across', '16:04'), run('d', '4', 'far', '16:04')];
    expect(listed(trips, '16:00')).toEqual(['Møhlenpris: 400, 410', 'Dokken: 3']);
  });

  it('lists a vehicle from two minutes after it left to half an hour before it leaves, in the order they leave', () => {
    const trips = [run('gone', '1', 'mohlenpris', '15:57:59'), run('just', '2', 'mohlenpris', '15:58'), run('last', '3', 'mohlenpris', '16:30'), run('beyond', '4', 'mohlenpris', '16:30:01')];
    expect(listed(trips, '16:00')).toEqual(['Møhlenpris: 2 passert, 3']);
  });

  it('has the forecast as the time it leaves, the timetable beside it, and the platform, for a vehicle looked up', () => {
    const late = run('a', '410', 'mohlenpris', '16:03:30', { aimed: [sec('16:02:30'), sec('16:35')], platforms: ['S', null] });
    const [{ choices }] = boardingInNetwork(indexTimetable({ date: DAY, stops: stops.map((one) => one.id), trips: [late] }, stops, 300), 'mohlenpris', new Date(at('16:00')));
    expect(choices).toEqual([
      {
        serviceJourneyId: 'a',
        date: DAY,
        line: '410',
        destination: 'Krokåsskiftet',
        stop: { id: 'mohlenpris', name: 'Møhlenpris' },
        platform: 'S',
        aimed: new Date(at('16:02:30')).toISOString(),
        expected: new Date(at('16:03:30')).toISOString(),
        passed: false,
      },
    ]);
  });

  it('lists a departure Entur has twice once, as the journey that reports', () => {
    const silent = run('silent', '410', 'mohlenpris', '16:05');
    const reports = run('reports', '410', 'mohlenpris', '16:07', { aimed: [sec('16:05'), sec('16:35')], started: true });
    const found = boardingInNetwork(indexTimetable({ date: DAY, stops: stops.map((one) => one.id), trips: [silent, reports] }, stops, 300), 'mohlenpris', new Date(at('16:00')));
    expect(found.flatMap((one) => one.choices.map((choice) => choice.serviceJourneyId))).toEqual(['reports']);
    // Before either reports, it is the first of them.
    expect(listed([silent, run('twin', '410', 'mohlenpris', '16:05')], '16:00')).toEqual(['Møhlenpris: 410']);
  });

  it('says where the vehicle is headed as its sign does, where the forecast has been looked up', () => {
    const signed = run('a', '12', 'mohlenpris', '16:05', { signs: ['Lægdene - Montana', null] });
    const [{ choices }] = boardingInNetwork(indexTimetable({ date: DAY, stops: stops.map((one) => one.id), trips: [signed] }, stops, 300), 'mohlenpris', new Date(at('16:00')));
    expect(choices[0].destination).toBe('Lægdene - Montana');
  });

  it('lists nothing for a stop that is not in the network', () => {
    expect(listed([run('a', '410', 'mohlenpris', '16:05')], '16:00', 'elsewhere')).toEqual([]);
  });
});

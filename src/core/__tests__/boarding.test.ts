import { boardingOfChoice, choiceDestination, choiceTimes, describeChoice, placeShown } from '@/core/boarding';
import type { BoardingChoice } from '@/core/boarding';

const choice = (overrides: Partial<BoardingChoice> = {}): BoardingChoice => ({
  serviceJourneyId: 'journey:410',
  date: '2026-11-25',
  line: '410',
  destination: 'Bergen busstasjon',
  stop: { id: 'NSR:StopPlace:32541', name: 'Krokåsskiftet' },
  platform: null,
  aimed: '2026-11-25T07:05:00+01:00',
  expected: '2026-11-25T07:10:00+01:00',
  passed: false,
  ...overrides,
});

describe('choiceTimes', () => {
  it('strikes the timetable time where the forecast shows another minute', () => {
    expect(choiceTimes(choice())).toEqual({ clock: '07:10', struck: '07:05' });
  });

  it('shows one time where the two are the same minute', () => {
    expect(choiceTimes(choice({ expected: '2026-11-25T07:05:40+01:00' }))).toEqual({ clock: '07:05', struck: null });
  });
});

describe('choiceDestination', () => {
  it('adds the platform where the stop has one', () => {
    expect(choiceDestination(choice())).toBe('Bergen busstasjon');
    expect(choiceDestination(choice({ platform: 'D' }))).toBe('Bergen busstasjon · plattform D');
  });
});

describe('describeChoice', () => {
  it('reads the line, where it is headed, the time and that it has passed', () => {
    expect(describeChoice(choice({ passed: true }))).toBe('410 mot Bergen busstasjon. 07:10, passert. rutetid 07:05');
  });
});

describe('boardingOfChoice', () => {
  it('gives the vehicle and the stop where it is boarded', () => {
    expect(boardingOfChoice(choice())).toEqual({
      serviceJourneyId: 'journey:410',
      date: '2026-11-25',
      boardedAt: 'NSR:StopPlace:32541',
      line: '410',
      destination: 'Bergen busstasjon',
    });
  });
});

describe('placeShown', () => {
  const place = (id: string, told = false) => ({ id, name: id, told, stops: [] });
  const places = [place('town'), place('lyngbo'), place('frieda', true), place('storavatnet', true)];

  it('is the one picked, otherwise the last one told of, otherwise the last one', () => {
    expect(placeShown(places, 'storavatnet')?.id).toBe('storavatnet');
    expect(placeShown(places, null)?.id).toBe('frieda');
    expect(placeShown(places, 'gone')?.id).toBe('frieda');
    expect(placeShown(places.slice(0, 2), null)?.id).toBe('town');
    expect(placeShown([], 'town')).toBeNull();
  });
});

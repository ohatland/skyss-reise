import type { PlannedTrip } from '@/core/trips';
import { at } from '@/entur/__fixtures__/calls';
import { changesComeTo, noteChanges } from '@/network/seen-changes';

const ride = (serviceJourneyId: string, from: string, arrival: string) => ({ kind: 'ride', serviceJourneyId, date: '2026-11-16', from: { id: from, name: from }, arrival: { expected: at(arrival) } });
const card = (...rows: object[]) => ({ rows }) as unknown as PlannedTrip;
const stopsAt = (key: string, now: string) => changesComeTo(key, new Date(at(now))).map((one) => one.stopId);

describe('the changes seen on the front page', () => {
  it('are remembered with when the traveller is there, after the card is gone', () => {
    noteChanges('a', [card(ride('410', 'home', '07:38'), { kind: 'walk' }, ride('24', 'frieda', '07:55'), ride('57', 'terminal', '08:10'))], new Date(at('07:20')));
    noteChanges('a', [], new Date(at('07:40')));
    // Not before the traveller can be there.
    expect(stopsAt('a', '07:36')).toEqual([]);
    expect(stopsAt('a', '07:37')).toEqual(['frieda']);
    expect(stopsAt('a', '07:56')).toEqual(['frieda', 'terminal']);
    expect(changesComeTo('a', new Date(at('07:40')))).toEqual([{ stopId: 'frieda', at: at('07:38'), told: true }]);
  });

  it('are forgotten after an hour', () => {
    expect(stopsAt('a', '08:38')).toEqual(['frieda', 'terminal']);
    expect(stopsAt('a', '08:39')).toEqual(['terminal']);
  });

  it('follow the forecast, and belong to one trip', () => {
    noteChanges('b', [card(ride('410', 'home', '07:38'), ride('24', 'frieda', '07:55'))], new Date(at('07:20')));
    noteChanges('b', [card(ride('410', 'home', '07:42'), ride('24', 'frieda', '07:55'))], new Date(at('07:25')));
    expect(changesComeTo('b', new Date(at('07:45')))).toEqual([{ stopId: 'frieda', at: at('07:42'), told: true }]);
    expect(stopsAt('c', '07:45')).toEqual([]);
  });

  it('tell which the first card told of, also after another has taken its place', () => {
    const first = card(ride('410', 'home', '07:38'), ride('24', 'frieda', '07:55'));
    const second = card(ride('400', 'home', '07:40'), ride('50E', 'mohlenpris', '07:58'));
    const toldOf = () => Object.fromEntries(changesComeTo('e', new Date(at('07:45'))).map((one) => [one.stopId, one.told]));
    noteChanges('e', [first, second], new Date(at('07:20')));
    expect(toldOf()).toEqual({ frieda: true, mohlenpris: false });
    noteChanges('e', [second, first], new Date(at('07:25')));
    expect(toldOf()).toEqual({ frieda: true, mohlenpris: true });
  });

  it('are kept for the trip shown last alone', () => {
    noteChanges('f', [card(ride('410', 'home', '07:38'), ride('24', 'frieda', '07:55'))], new Date(at('07:20')));
    noteChanges('g', [], new Date(at('07:21')));
    expect(stopsAt('f', '07:45')).toEqual([]);
  });

  it('has none for a trip without a change', () => {
    noteChanges('d', [card(ride('410', 'home', '07:38'))], new Date(at('07:20')));
    expect(stopsAt('d', '07:45')).toEqual([]);
  });
});

import { transferKey, transfersThatMayBeCaught, vehicleKey, type TransferMemory } from '@/network/transfers';

const from = { serviceJourneyId: 'journey:50E', date: '2026-11-16' };
const to = { serviceJourneyId: 'journey:410', date: '2026-11-16' };
const change = transferKey(from, 'stop:Møhlenpris', to, 'stop:Møhlenpris');
const other = transferKey(from, 'stop:Bergen busstasjon', { ...to, serviceJourneyId: 'journey:400' }, 'stop:Bergen busstasjon');

describe('the keys', () => {
  it('tell one run of a vehicle from the same journey on another day', () => {
    expect(vehicleKey(from)).toBe('journey:50E@2026-11-16');
    expect(vehicleKey({ ...from, date: '2026-11-17' })).not.toBe(vehicleKey(from));
  });

  it('tell a change by the two vehicles and the stops where one is left and the other boarded', () => {
    expect(change).toBe('journey:50E@2026-11-16:stop:Møhlenpris>journey:410@2026-11-16:stop:Møhlenpris');
  });
});

describe('which changes are taken though the forecast says they are missed', () => {
  const shown: TransferMemory = { seen: [change], removed: [] };

  it('takes one that is caught, and one missed by no more than a minute', () => {
    for (const memory of [null, shown]) {
      const rule = transfersThatMayBeCaught(memory);
      expect([0, -1, -60].map((margin) => rule.allowKey(other, margin))).toEqual([true, true, true]);
      expect(rule.removed()).toEqual([]);
    }
  });

  it('does not take one missed by more than a minute that has not been shown, and has nothing to give up', () => {
    const first = transfersThatMayBeCaught(null);
    expect(first.allowKey(change, -61)).toBe(false);
    expect(first.removed()).toEqual([]);

    const rule = transfersThatMayBeCaught(shown);
    expect(rule.allowKey(other, -61)).toBe(false);
    expect(rule.removed()).toEqual([]);
  });

  it('takes one that was shown until it is missed by more than three minutes, and then gives it up', () => {
    const rule = transfersThatMayBeCaught(shown);
    expect(rule.allowKey(change, -180)).toBe(true);
    expect(rule.removed()).toEqual([]);
    expect(rule.allowKey(change, -181)).toBe(false);
    expect(rule.removed()).toEqual([change]);
  });

  it('does not take one that was given up again until it is caught', () => {
    const givenUp: TransferMemory = { seen: [], removed: [change] };
    const still = transfersThatMayBeCaught(givenUp);
    expect(still.allowKey(change, -30)).toBe(false);
    expect(still.removed()).toEqual([change]);

    const caught = transfersThatMayBeCaught(givenUp);
    expect(caught.allowKey(change, 0)).toBe(true);
    expect(caught.removed()).toEqual([]);
  });

  it('forgets one that was given up when its vehicles are no longer there', () => {
    const rule = transfersThatMayBeCaught({ seen: [], removed: [change] });
    rule.allowKey(other, 120);
    expect(rule.removed()).toEqual([]);
  });
});

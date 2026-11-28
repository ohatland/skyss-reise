import { DEFAULT_REGION, delayStatus, delayText, markerText, regionAround } from '@/core/map';

describe('delayText', () => {
  it.each([
    [-806, 'i rute'],
    [0, 'i rute'],
    [59, 'i rute'],
    [60, '+1 min'],
    [264, '+4 min'],
    [570, '+10 min'],
  ])('%i seconds is %s', (seconds, text) => {
    expect(delayText(seconds)).toBe(text);
  });
});

describe('markerText', () => {
  it('is the line alone on time, and the line with the minutes when late', () => {
    expect(markerText('410', 18)).toBe('410');
    expect(markerText('50E', 264)).toBe('50E +4');
  });
});

describe('delayStatus', () => {
  it.each([
    [59, 'good'],
    [60, 'tight'],
    [299, 'tight'],
    [300, 'missed'],
  ] as const)('%i seconds is %s', (seconds, status) => {
    expect(delayStatus(seconds)).toBe(status);
  });
});

describe('regionAround', () => {
  it('holds every point with some air around', () => {
    const region = regionAround([
      { latitude: 60.3, longitude: 5.2 },
      { latitude: 60.4, longitude: 5.4 },
    ]);
    expect(region.latitude).toBeCloseTo(60.35);
    expect(region.longitude).toBeCloseTo(5.3);
    expect(region.latitudeDelta).toBeCloseTo(0.13);
    expect(region.longitudeDelta).toBeCloseTo(0.26);
  });

  it('is not narrower than a neighbourhood, and is Bergen when there is nothing to show', () => {
    expect(regionAround([{ latitude: 60.3, longitude: 5.2 }])).toMatchObject({ latitudeDelta: 0.02, longitudeDelta: 0.02 });
    expect(regionAround([])).toEqual(DEFAULT_REGION);
  });
});

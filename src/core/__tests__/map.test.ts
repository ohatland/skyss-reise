import { DEFAULT_REGION, delayBadge, delayStatus, delayText, headingOffset, markerText, regionAround } from '@/core/map';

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

describe('delayBadge', () => {
  it('is the minutes late with a plus, and nothing for a bus on time', () => {
    expect(delayBadge(264)).toBe('+4');
    expect(delayBadge(59)).toBeNull();
    expect(delayBadge(-806)).toBeNull();
  });
});

describe('headingOffset', () => {
  it('puts the arrow on the side the bus is heading towards', () => {
    expect(headingOffset(0, 24)).toMatchObject({ x: 0, y: -24, degrees: 0 });
    const east = headingOffset(90, 24)!;
    expect(east.x).toBeCloseTo(24);
    expect(east.y).toBeCloseTo(0);
    const south = headingOffset(540, 24)!;
    expect(south.y).toBeCloseTo(24);
    expect(south.degrees).toBe(180);
    expect(headingOffset(-90, 24)!.x).toBeCloseTo(-24);
  });

  it('is nothing for a bus that does not tell which way it is heading', () => {
    expect(headingOffset(null, 24)).toBeNull();
    expect(headingOffset(Number.NaN, 24)).toBeNull();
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

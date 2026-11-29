import { HOME, WORK } from '@/model/places';
import { metresBetween, walkSeconds } from '@/network/geometry';
import { accessFor, AT_STOP_SECONDS, startOf } from '@/network/trip';
import type { Network, NetworkStop } from '@/network/types';

const limits = { maxVehicles: 4, slowerFactor: 2.25, transferWalkMetres: 300, transferSeconds: 60, addressWalkMetres: 2000 };
const work = WORK.coordinates!;
/** A point so many metres north of another. */
const north = (of: { latitude: number; longitude: number }, metres: number) => ({ latitude: of.latitude + metres / 111195, longitude: of.longitude });
const stopAt = (id: string, name: string, point: { latitude: number; longitude: number }): NetworkStop => ({ id, name, ...point });

// Two stops within reach of work, 300 m and 1500 m north of it, one out of reach, and the stop at home.
const near = stopAt('near', 'Grana', north(work, 300));
const far = stopAt('far', 'Birkelandsskiftet terminal', north(work, 1500));
const beyond = stopAt('beyond', 'Lagunen', north(work, 4000));
const home = stopAt(HOME.stopPlaceId!, 'Krokåsskiftet', { latitude: 60.4, longitude: 5.0 });
const network: Pick<Network, 'ends' | 'stops' | 'limits'> = { stops: [near, far, beyond, home], limits };

const minutes = (seconds: number) => Math.round(seconds / 60);

describe('where a trip starts', () => {
  it('is the stops within reach of the address with the walk from the address, with no position', () => {
    const start = startOf(network, 'fromWork');
    expect(start).toMatchObject({ fromPosition: false, ends: { from: WORK, to: HOME } });
    expect(start.origin).toEqual(accessFor(network, 'fromWork').origin);
    expect(Object.keys(start.origin)).toEqual(['near', 'far']);
    expect(startOf(network, 'fromWork', null)).toEqual(start);
  });

  it('has the walk to each of those stops from where the phone is, when the traveller is near the address', () => {
    // On the way to the far stop: 1200 m north of work, so 300 m from it and 900 m from the near one.
    const position = north(work, 1200);
    const start = startOf(network, 'fromWork', position);
    expect(start.fromPosition).toBe(true);
    expect(Object.keys(start.origin).sort()).toEqual(['far', 'near']);
    expect(start.origin.far).toBeCloseTo(walkSeconds(metresBetween(position, far)), 5);
    expect([minutes(start.origin.far), minutes(start.origin.near)]).toEqual([5, 16]);
    // From the address it was the other way round.
    const fixed = startOf(network, 'fromWork').origin;
    expect([minutes(fixed.far), minutes(fixed.near)]).toEqual([26, 5]);
    // Where the trip ends is as before.
    expect(start.target).toEqual(accessFor(network, 'fromWork').target);
  });

  it('names the start "Min posisjon", and never the position itself', () => {
    const start = startOf(network, 'fromWork', north(work, 1200));
    expect(start.ends).toEqual({ from: { id: 'here', name: 'Min posisjon' }, to: HOME });
    expect(JSON.stringify(start.ends)).not.toContain('latitude');
  });

  it('has no walk to a stop the traveller stands at, as near as the phone can tell', () => {
    const start = startOf(network, 'fromWork', north(far, 40));
    expect(start.origin.far).toBe(0);
    expect(walkSeconds(40)).toBeLessThan(AT_STOP_SECONDS);
    expect(startOf(network, 'fromWork', north(far, 70)).origin.far).toBeGreaterThanOrEqual(AT_STOP_SECONDS);
  });

  it('is as from the address when the traveller is somewhere else', () => {
    // At home, looking at the trip from work.
    expect(startOf(network, 'fromWork', north(home, 100))).toEqual(startOf(network, 'fromWork'));
    // Just out of reach of the address.
    expect(startOf(network, 'fromWork', north(work, 2001)).fromPosition).toBe(false);
    expect(startOf(network, 'fromWork', north(work, 1999)).fromPosition).toBe(true);
  });

  it('counts the walk to the stop a trip starts at, when the traveller is within reach of it', () => {
    // To work starts at the stop at home. The traveller is 400 m from it.
    const start = startOf(network, 'toWork', north(home, 400));
    expect(start.fromPosition).toBe(true);
    expect(Object.keys(start.origin)).toEqual([home.id]);
    expect(minutes(start.origin[home.id])).toBe(7);
    // At work, the stop at home is as before: a start with no walk.
    expect(startOf(network, 'toWork', north(work, 100))).toMatchObject({ fromPosition: false, origin: { [home.id]: 0 } });
  });

  it('does the same for a one-off trip, by the places the network was built for', () => {
    const oneOff = { ...network, ends: { from: { id: 'address', name: 'Torgallmenningen 8', coordinates: work }, to: HOME } };
    expect(startOf(oneOff, 'oneOff')).toMatchObject({ fromPosition: false, ends: oneOff.ends });
    const start = startOf(oneOff, 'oneOff', north(work, 1200));
    expect(start).toMatchObject({ fromPosition: true, ends: { from: { name: 'Min posisjon' } } });
    expect(minutes(start.origin.far)).toBe(5);
  });
});

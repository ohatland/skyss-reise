import { enturQuery, isAborted } from '@/entur/client';
import { searchPlaces } from '@/entur/stops';
import { setLogSinks, type LogProperties } from '@/logging/logger';

const events: { name: string; properties: LogProperties }[] = [];
const errors: unknown[] = [];
beforeEach(() => {
  events.length = 0;
  errors.length = 0;
  setLogSinks([{ event: (name, properties) => events.push({ name, properties }), error: (error) => errors.push(error) }]);
});

/** A fetch that fails as the phone's does when the call is given up: a plain Error, not an AbortError. */
const cancelled = (async () => {
  throw new Error('fetch failed: Fetch request has been canceled');
}) as unknown as typeof fetch;

/** The same as a browser has it. */
const aborted = (async () => {
  throw Object.assign(new Error('signal is aborted without reason'), { name: 'AbortError' });
}) as unknown as typeof fetch;

const givenUp = () => {
  const controller = new AbortController();
  controller.abort();
  return controller.signal;
};

describe('isAborted', () => {
  it('is true for an AbortError, and for any error once the signal of the call is aborted', () => {
    expect(isAborted(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
    expect(isAborted(new Error('fetch failed: Fetch request has been canceled'), givenUp())).toBe(true);
    expect(isAborted(new Error('fetch failed: The network connection was lost.'), new AbortController().signal)).toBe(false);
    expect(isAborted(new Error('Entur answered 500'))).toBe(false);
  });
});

describe('a call that is given up', () => {
  it('is not logged as an error, whichever way the fetch says so', async () => {
    await expect(enturQuery('stop_calls', 'query { x }', {}, { fetchImpl: cancelled, signal: givenUp() })).rejects.toThrow('canceled');
    await expect(enturQuery('stop_calls', 'query { x }', {}, { fetchImpl: aborted, signal: givenUp() })).rejects.toThrow();
    await expect(searchPlaces('Torget', { fetchImpl: cancelled, signal: givenUp() })).rejects.toThrow('canceled');
    expect(errors).toEqual([]);
    expect(events).toEqual([]);
  });

  it('is still thrown, so that the one who asked can tell', async () => {
    await expect(enturQuery('stop_calls', 'query { x }', {}, { fetchImpl: cancelled, signal: givenUp() })).rejects.toBeInstanceOf(Error);
  });
});

describe('a call that fails', () => {
  it('is logged as an error when it was not given up', async () => {
    const lost = (async () => {
      throw new Error('fetch failed: The network connection was lost.');
    }) as unknown as typeof fetch;
    await expect(enturQuery('stop_calls', 'query { x }', {}, { fetchImpl: lost, signal: new AbortController().signal })).rejects.toThrow('lost');
    expect(errors).toHaveLength(1);
    expect(events).toEqual([{ name: 'entur_call', properties: expect.objectContaining({ operation: 'stop_calls', ok: false }) }]);
  });
});

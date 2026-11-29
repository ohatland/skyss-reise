import { useCallback, useEffect, useRef, useState } from 'react';

import { useActive } from '@/hooks/use-active';
import { mayReadPosition, readPosition } from '@/location/position';
import { isAborted } from '@/entur/client';
import { log } from '@/logging/logger';
import { HERE } from '@/model/places';
import type { Place, TripEnds } from '@/model/types';
import { buildNetwork } from '@/network/build';
import { isBuiltWith } from '@/network/lines';
import { adoptNetwork, isHere, leadsThrough } from '@/network/one-off';
import type { Network } from '@/network/types';
import { loadExcludedLines } from '@/storage/excluded-lines';
import { keepOneOff, loadOneOff, loadRecentPlaces, rememberPlaces, saveOneOff } from '@/storage/one-off';

/** What stands between the traveller and the cards of the one-off trip. */
export type OneOffStatus =
  /** Reading the last trip from the phone. */
  | 'loading'
  /** Finding out where the traveller is. */
  | 'locating'
  /** Building the network between the two places. */
  | 'building'
  /** The trip in `network` is the one to show, or there is none yet. */
  | 'ready';

export interface OneOff {
  status: OneOffStatus;
  /** The last trip that was searched for, with its network. Null when there is none. */
  network: Network | null;
  /** The trip being searched for, and the one that could not be. Null when `network` is the trip to show. */
  asked: TripEnds | null;
  /** What went wrong with the trip asked for: the position or the building. */
  failed: 'position' | 'building' | null;
  /** The position could not be read again, so the cards are from where the traveller was when they searched. */
  positionOld: boolean;
  recent: Place[];
  /** Whether the app may know where the traveller is. */
  mayLocate: boolean;
  search: (ends: TripEnds) => void;
  /** Gives up the search under way, as when the traveller goes back to the fields. */
  cancel: () => void;
}

/** The places with the position read where one of them is "Min posisjon". Null when it cannot be read. */
async function located(ends: TripEnds): Promise<TripEnds | null> {
  if (!isHere(ends.from) && !isHere(ends.to)) return ends;
  const coordinates = await readPosition();
  if (!coordinates) return null;
  const here: Place = { ...HERE, coordinates };
  return { from: isHere(ends.from) ? here : ends.from, to: isHere(ends.to) ? here : ends.to };
}

/**
 * The one-off trip: the last one that was searched for, and the search for
 * another. The network for a pair of places is built when the pair is new;
 * turned round, or searched for again, the one at hand is used. While the trip
 * starts or ends at the traveller's position, the position is read again
 * whenever the screen comes into view, and the network built again when they
 * have moved away from it. Nothing is read or asked for until `shown`.
 */
export function useOneOff(shown: boolean): OneOff {
  const active = useActive() && shown;
  const [status, setStatus] = useState<OneOffStatus>('loading');
  const [network, setNetwork] = useState<Network | null>(null);
  const [asked, setAsked] = useState<TripEnds | null>(null);
  const [failed, setFailed] = useState<OneOff['failed']>(null);
  const [positionOld, setPositionOld] = useState(false);
  const [recent, setRecent] = useState<Place[]>([]);
  const [mayLocate, setMayLocate] = useState(false);
  const searching = useRef<AbortController | null>(null);
  /** The trip asked for that is not there yet. */
  const pending = useRef(false);

  const search = useCallback((ends: TripEnds) => {
    searching.current?.abort();
    const current = new AbortController();
    searching.current = current;
    pending.current = true;
    const { signal } = current;

    setAsked(ends);
    setFailed(null);

    (async () => {
      const started = Date.now();
      setStatus(isHere(ends.from) || isHere(ends.to) ? 'locating' : 'building');
      const places = await located(ends);
      if (signal.aborted) return;
      if (!places) {
        setFailed('position');
        setStatus('ready');
        return;
      }
      const positionMs = Date.now() - started;
      const now = new Date();
      const [saved, excluded] = await Promise.all([loadOneOff(), loadExcludedLines()]);
      // A network built with another list of lines the traveller never wants is built again.
      const known = saved && isBuiltWith(saved, excluded) ? adoptNetwork(saved, places, now) : null;
      if (signal.aborted) return;
      if (!known) setStatus('building');
      try {
        const found = known ?? (await buildNetwork({ ends: places, excluded, silent: true, now, entur: { signal } }));
        if (signal.aborted) return;
        // What is logged: that a trip was searched for, and how long it took. Not the places, nor the position.
        log.event('one_off_searched', { ok: true, built: !known, found: leadsThrough(found), positionMs, ms: Date.now() - started });
        pending.current = false;
        setNetwork(found);
        setAsked(null);
        setPositionOld(false);
        setStatus('ready');
        // The trip at hand for the other screens is set at once, and written to the phone after.
        await saveOneOff(found);
        setRecent(await rememberPlaces(places));
      } catch (error) {
        if (isAborted(error, signal)) return;
        log.error(error, { where: 'useOneOff' });
        log.event('one_off_searched', { ok: false, built: true, positionMs, ms: Date.now() - started });
        setFailed('building');
        setStatus('ready');
      }
    })();
  }, []);

  const cancel = useCallback(() => {
    searching.current?.abort();
    searching.current = null;
    pending.current = false;
    setAsked(null);
    setFailed(null);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!active) return;
    let current = true;
    (async () => {
      const [saved, used] = await Promise.all([loadOneOff(), loadRecentPlaces()]);
      if (!current) return;
      setRecent(used);
      // The fields are there while the traveller answers whether the app may know where they are.
      void mayReadPosition(true).then((allowed) => {
        if (current) setMayLocate(allowed);
      });
      // A search under way, or one that failed, stands.
      if (pending.current) return;
      setNetwork(saved);
      // The list of lines the traveller never wants has changed since the trip was searched for: it is searched for again.
      if (saved?.ends && !isBuiltWith(saved, await loadExcludedLines())) {
        if (current && !pending.current) search(saved.ends);
        return;
      }
      if (!current || pending.current) return;
      if (!saved?.ends || (!isHere(saved.ends.from) && !isHere(saved.ends.to))) {
        setStatus('ready');
        return;
      }
      setStatus((now) => (now === 'loading' ? 'locating' : now));
      const places = await located(saved.ends);
      if (!current || pending.current) return;
      if (!places) {
        setPositionOld(true);
        setStatus('ready');
        return;
      }
      setPositionOld(false);
      const moved = adoptNetwork(saved, places, new Date());
      if (!moved) {
        search(places);
        return;
      }
      keepOneOff(moved);
      setNetwork(moved);
      setStatus('ready');
    })();
    return () => {
      current = false;
    };
  }, [active, search]);

  return { status, network, asked, failed, positionOld, recent, mayLocate, search, cancel };
}

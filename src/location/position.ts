import * as Location from 'expo-location';

import type { Point } from '@/network/geometry';

/** A position read this recently is as good as a new one. */
const RECENT_MS = 60_000;
/** A position no more exact than this cannot tell which stops are near, as when the traveller lets the app know only about where they are. */
const MAX_UNCERTAIN_METRES = 1000;
const GIVE_UP_MS = 10_000;

/** Whether the app may read the position. With `ask` the traveller is asked, when they have not answered before. */
export async function mayReadPosition(ask: boolean): Promise<boolean> {
  try {
    const known = await Location.getForegroundPermissionsAsync();
    if (known.granted || !ask || !known.canAskAgain || known.status !== Location.PermissionStatus.UNDETERMINED) return known.granted;
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export interface ReadOptions {
  /** How exact a new reading is asked to be. */
  accuracy?: Location.Accuracy;
  /** A position no more exact than this is not used. */
  maxUncertainMetres?: number;
  /** A position read this recently is as good as a new one. */
  recentMs?: number;
}

/**
 * Where the traveller is, for a search. Null when the app may not know, or
 * cannot find out. The error is not logged, nor anything else about the position.
 */
export async function readPosition(options: ReadOptions = {}): Promise<Point | null> {
  const { accuracy = Location.Accuracy.Balanced, maxUncertainMetres = MAX_UNCERTAIN_METRES, recentMs = RECENT_MS } = options;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await mayReadPosition(true))) return null;
    const recent = await Location.getLastKnownPositionAsync({ maxAge: recentMs, requiredAccuracy: Math.min(200, maxUncertainMetres) });
    const found =
      recent ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), GIVE_UP_MS);
        }),
      ]));
    if (!found || (found.coords.accuracy ?? 0) > maxUncertainMetres) return null;
    return { latitude: found.coords.latitude, longitude: found.coords.longitude };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** For the walk to a stop, the position must tell one side of a road from a few minutes away: about two minutes on foot at most. */
const WALK_UNCERTAIN_METRES = 150;
/** The cards do not wait longer than this for the position. One that comes later is there for the next look. */
const WALK_WAIT_MS = 1500;
/** How long a position that was read stands in for one that is slow to come. */
const WALK_FRESH_MS = 2 * 60_000;
const WALK_RECENT_MS = 20_000;

let lastForWalk: { point: Point; at: number } | null = null;
let readingForWalk: Promise<Point | null> | null = null;

/**
 * Where the traveller is, for the walk to the first stop of the cards. It
 * never holds the cards up: when the phone is slow to answer, the position
 * read last is given while it is fresh, and otherwise none. Null without
 * access too. Kept in memory only, and neither logged nor sent anywhere.
 */
export async function positionForWalk(waitMs = WALK_WAIT_MS): Promise<Point | null> {
  readingForWalk ??= readPosition({ accuracy: Location.Accuracy.High, maxUncertainMetres: WALK_UNCERTAIN_METRES, recentMs: WALK_RECENT_MS })
    .then((point) => {
      if (point) lastForWalk = { point, at: Date.now() };
      return point;
    })
    .finally(() => {
      readingForWalk = null;
    });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = await Promise.race([
    readingForWalk,
    new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), waitMs);
    }),
  ]);
  clearTimeout(timer);
  if (read) return read;
  return lastForWalk && Date.now() - lastForWalk.at <= WALK_FRESH_MS ? lastForWalk.point : null;
}

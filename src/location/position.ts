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

/**
 * Where the traveller is, for a search. Null when the app may not know, or
 * cannot find out. The error is not logged, nor anything else about the position.
 */
export async function readPosition(): Promise<Point | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await mayReadPosition(true))) return null;
    const recent = await Location.getLastKnownPositionAsync({ maxAge: RECENT_MS, requiredAccuracy: 200 });
    const found =
      recent ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), GIVE_UP_MS);
        }),
      ]));
    if (!found || (found.coords.accuracy ?? 0) > MAX_UNCERTAIN_METRES) return null;
    return { latitude: found.coords.latitude, longitude: found.coords.longitude };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

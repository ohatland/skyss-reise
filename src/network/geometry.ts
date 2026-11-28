export interface Point {
  latitude: number;
  longitude: number;
}

/** Metres between two points as the crow flies. Exact enough over the few kilometres it is used for. */
export function metresBetween(a: Point, b: Point): number {
  const radians = Math.PI / 180;
  const x = (b.longitude - a.longitude) * radians * Math.cos(((a.latitude + b.latitude) * radians) / 2);
  const y = (b.latitude - a.latitude) * radians;
  return 6371000 * Math.hypot(x, y);
}

/** How much longer the way on foot is than the straight line, and the walking speed in metres a second. */
const DETOUR = 1.3;
const WALKING_SPEED = 1.25;

/** Seconds to walk a distance given as the crow flies. An estimate until Entur's own walking time is known. */
export function walkSeconds(metres: number): number {
  return (metres * DETOUR) / WALKING_SPEED;
}

/** For each stop, the other stops within `metres`, with the walk in seconds. */
export function walkLinks<T extends Point & { id: string }>(stops: T[], metres: number): Map<string, { to: string; seconds: number }[]> {
  // A grid of cells a little larger than the distance, so that only neighbours are compared.
  const cell = (metres / 111000) * 1.01;
  const key = (point: Point, dx = 0, dy = 0) =>
    `${Math.floor(point.latitude / cell) + dx}|${Math.floor(point.longitude / (cell * 2)) + dy}`;
  const grid = new Map<string, T[]>();
  for (const stop of stops) {
    const at = key(stop);
    const list = grid.get(at);
    if (list) list.push(stop);
    else grid.set(at, [stop]);
  }

  const links = new Map<string, { to: string; seconds: number }[]>();
  for (const stop of stops) {
    const near: { to: string; seconds: number }[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of grid.get(key(stop, dx, dy)) ?? []) {
          if (other.id === stop.id) continue;
          const apart = metresBetween(stop, other);
          if (apart <= metres) near.push({ to: other.id, seconds: walkSeconds(apart) });
        }
      }
    }
    links.set(stop.id, near);
  }
  return links;
}

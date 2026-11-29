import { useEffect, useState } from 'react';

/**
 * The moment it is, read again every second while `ticking`, so that a time
 * that counts down does so on the screen and not only when Entur is looked at.
 * Null while it does not tick, and until the first second has gone.
 */
export function useNow(ticking: boolean): string | null {
  const [now, setNow] = useState<string | null>(null);

  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(new Date().toISOString()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);

  return ticking ? now : null;
}

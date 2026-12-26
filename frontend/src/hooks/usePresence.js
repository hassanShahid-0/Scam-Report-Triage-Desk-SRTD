import { useEffect, useState } from 'react';

/** Keeps a dialog on the page for `duration` ms after it was closed, so that it can leave with an animation. */
export function usePresence(show, duration = 160) {
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) {
      setMounted(true);
      return undefined;
    }
    const timer = setTimeout(() => setMounted(false), duration);
    return () => clearTimeout(timer);
  }, [show, duration]);
  return { mounted: show || mounted, closing: !show && mounted };
}

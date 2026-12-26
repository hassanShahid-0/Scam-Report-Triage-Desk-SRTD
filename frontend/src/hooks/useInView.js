import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../utils/motion';

/** [ref, seen]: `seen` becomes true when the element is scrolled into view, and stays true. Printing shows everything. */
export function useInView() {
  const ref = useRef(null);
  const [seen, setSeen] = useState(() => prefersReducedMotion() || !('IntersectionObserver' in window));
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    const show = () => setSeen(true);
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && show(), { threshold: 0.15 });
    observer.observe(ref.current);
    window.addEventListener('beforeprint', show);
    return () => {
      observer.disconnect();
      window.removeEventListener('beforeprint', show);
    };
  }, [seen]);
  return [ref, seen];
}

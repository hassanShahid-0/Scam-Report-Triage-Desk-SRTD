import { useLayoutEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/motion';

const NUMBER = /^(\D*)(\d[\d,]*(?:\.\d+)?)(.*)$/;
const DURATION = 700;

/**
 * Counts up to a value, and from the old value to a new one when a filter changes. The value may contain
 * text, for example "62.5%" or "Rs 1.6M". Something without a number is shown as it is.
 */
export default function AnimatedNumber({ value }) {
  const ref = useRef(null);
  const from = useRef(0);
  const text = String(value ?? 0);

  useLayoutEffect(() => {
    const el = ref.current;
    const parts = text.match(NUMBER);
    if (!parts || prefersReducedMotion()) {
      el.textContent = text;
      return undefined;
    }
    const [, before, digits, after] = parts;
    const target = Number(digits.replaceAll(',', ''));
    const format = new Intl.NumberFormat('en', { minimumFractionDigits: digits.split('.')[1]?.length ?? 0, maximumFractionDigits: digits.split('.')[1]?.length ?? 0, useGrouping: digits.includes(',') });
    const start = performance.now();
    const origin = from.current;
    let frame;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / DURATION));
      from.current = origin + (target - origin) * (1 - (1 - t) ** 3);
      el.textContent = t === 1 ? text : `${before}${format.format(from.current)}${after}`;
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(frame);
  }, [text]);

  return <span ref={ref} />;
}

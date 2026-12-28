import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { THEMES } from '../utils/constants';
import { prefersReducedMotion } from '../utils/motion';
import { ThemeContext } from './contexts';

const KEY = 'srtd.theme';

/** Until somebody chooses a theme, the setting of the operating system decides between light and dark. */
function firstTheme() {
  try {
    const saved = localStorage.getItem(KEY);
    if (Object.hasOwn(THEMES, saved)) return saved;
  } catch {
    /* storage blocked or unavailable */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** The new colours open in a circle from the middle of `origin`, the element that was clicked. */
function reveal(origin, change) {
  const box = origin?.getBoundingClientRect() ?? { left: window.innerWidth, top: 0, width: 0, height: 0 };
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  document.startViewTransition(change).ready.then(
    () => document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
    ),
    () => {}, // another change came first: the browser shows the last one without the circle
  );
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(firstTheme);
  const [chosen, setChosen] = useState(theme); // known at once; `theme` follows when the animation starts

  // The colours themselves are CSS variables, see styles/_tokens.scss.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.bsTheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--chrome').trim());
  }, [theme]);

  const chooseTheme = useCallback((next, origin) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* storage blocked or unavailable */
    }
    setChosen(next);
    // flushSync finishes the change inside of the transition, so that the browser sees the new page.
    if (document.startViewTransition && !prefersReducedMotion()) reveal(origin, () => flushSync(() => setTheme(next)));
    else setTheme(next);
  }, []);

  const value = useMemo(() => ({ theme, chosen, chooseTheme }), [theme, chosen, chooseTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

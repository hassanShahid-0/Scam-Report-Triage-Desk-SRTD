import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../hooks/useTheme';
import { THEMES } from '../utils/constants';
import ThemeOptions from './ThemeOptions';

/** Button that opens the choice of themes. Escape, or a click beside it, closes it. */
export default function ThemeMenu() {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    root.current.querySelector('input:checked')?.focus();
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onOutside = (e) => !root.current?.contains(e.target) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  return (
    <div ref={root} className="theme-menu">
      <button ref={button} type="button" className="icon-btn" aria-expanded={open} aria-label={`Change theme, now ${THEMES[theme].label.toLowerCase()}`} title="Change theme" onClick={() => setOpen(!open)}>
        <i className="bi bi-palette" aria-hidden="true" />
      </button>
      {open && (
        <div className="theme-pop">
          <p className="theme-title" aria-hidden="true">Theme</p>
          <ThemeOptions />
        </div>
      )}
    </div>
  );
}

import { useId } from 'react';
import { useTheme } from '../hooks/useTheme';
import { THEMES } from '../utils/constants';

/** The themes as radio buttons, each with a small picture in its own colours. The choice is used at once. */
export default function ThemeOptions({ inRow = false }) {
  const { chosen, chooseTheme } = useTheme();
  const name = useId();
  return (
    <fieldset className={`theme-options ${inRow ? 'in-row' : ''}`}>
      <legend className="visually-hidden">Theme</legend>
      {Object.entries(THEMES).map(([key, { label, note }]) => (
        <label key={key}>
          <input type="radio" className="visually-hidden" name={name} value={key} checked={chosen === key} onChange={(e) => chooseTheme(key, e.target.closest('label'))} />
          <span className="theme-swatch" data-bs-theme={key} aria-hidden="true">
            <span className="s-side" /><span className="s-hero" /><span className="s-1" /><span className="s-2" /><span className="s-3" />
          </span>
          <span><strong>{label}</strong><small>{note}</small></span>
          {chosen === key && <i className="bi bi-check-circle-fill" aria-hidden="true" />}
        </label>
      ))}
    </fieldset>
  );
}

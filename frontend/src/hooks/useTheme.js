import { useContext } from 'react';
import { ThemeContext } from '../context/contexts';

/** { theme: the theme on the screen, chosen: the one selected last, chooseTheme(key, clickedElement) }; keys of THEMES */
export const useTheme = () => useContext(ThemeContext);

import { useCallback, useEffect, useState } from 'react';
import { resolveTheme } from '../utils/theme';
import type { Theme } from '../utils/theme';

const STORAGE_KEY = 'landing-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

// Storage throws when the browser blocks site data.
function readSaved(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function save(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // The choice still applies until the page is closed.
  }
}

export function useLandingTheme(): { theme: Theme; toggleTheme: () => void } {
  const [saved, setSaved] = useState<string | null>(readSaved);
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia(DARK_QUERY).matches);

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent) => setPrefersDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const theme = resolveTheme(saved, prefersDark);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    save(next);
    setSaved(next);
  }, [theme]);

  return { theme, toggleTheme };
}

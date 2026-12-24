export type Theme = 'light' | 'dark';

// A saved choice wins; otherwise the device preference decides.
export function resolveTheme(saved: string | null, prefersDark: boolean): Theme {
  if (saved === 'light' || saved === 'dark') return saved;
  return prefersDark ? 'dark' : 'light';
}

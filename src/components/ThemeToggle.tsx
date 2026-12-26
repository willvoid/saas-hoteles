import { Moon, Sun } from 'lucide-react';
import type { Theme } from '../utils/theme';

interface ThemeToggleProps {
  theme: Theme;
  onToggle: () => void;
}

export default function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const label = theme === 'dark' ? 'Usar modo claro' : 'Usar modo oscuro';
  const Icon = theme === 'dark' ? Sun : Moon;

  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} onClick={onToggle}>
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}

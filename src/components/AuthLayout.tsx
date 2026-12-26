import type { ReactNode } from 'react';
import '@fontsource-variable/figtree';
import type { Theme } from '../utils/theme';
import ThemeToggle from './ThemeToggle';
import './AuthLayout.css';

interface AuthLayoutProps {
  theme: Theme;
  onToggleTheme: () => void;
  pageClassName?: string;
  cardClassName?: string;
  children: ReactNode;
}

// Card of the screens outside the panel: sign-in, sign-up and password recovery.
export default function AuthLayout({
  theme,
  onToggleTheme,
  pageClassName = '',
  cardClassName = '',
  children,
}: AuthLayoutProps) {
  return (
    <div className={`auth-page-wrapper auth-public ${pageClassName}`} data-public-theme={theme}>
      <div className={`login-container ${cardClassName}`}>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        {children}
      </div>
    </div>
  );
}

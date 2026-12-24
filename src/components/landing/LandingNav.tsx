import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Hotel, Menu, Moon, Sun, X } from 'lucide-react';
import type { Theme } from '../../utils/theme';
import { REGISTER_PATH } from './content';

interface LandingNavProps {
  isSignedIn: boolean;
  theme: Theme;
  onToggleTheme: () => void;
}

const LINKS = [
  { href: '#planes', label: 'Planes' },
  { href: '#funcionalidades', label: 'Funcionalidades' },
  { href: '#faq', label: 'Preguntas' },
];

export default function LandingNav({ isSignedIn, theme, onToggleTheme }: LandingNavProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <header className="home-nav">
      <div className="home-nav-inner">
        <Link to="/" className="home-brand" onClick={close}>
          <span className="home-brand-icon" aria-hidden="true">
            <Hotel size={20} />
          </span>
          <span>Gestión Hotelera</span>
        </Link>

        <button
          type="button"
          className="home-theme-toggle"
          aria-label={theme === 'dark' ? 'Usar modo claro' : 'Usar modo oscuro'}
          title={theme === 'dark' ? 'Usar modo claro' : 'Usar modo oscuro'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="home-nav-toggle"
          aria-expanded={open}
          aria-controls="home-nav-menu"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>

        <nav
          id="home-nav-menu"
          className={`home-nav-menu${open ? ' is-open' : ''}`}
          aria-label="Principal"
        >
          <ul className="home-nav-links">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} onClick={close}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="home-nav-actions">
            {isSignedIn ? (
              <Link to="/hoteles" className="home-btn home-btn-primary" onClick={close}>
                Ir a mi hotel
              </Link>
            ) : (
              <>
                <Link to="/login" className="home-btn home-btn-ghost" onClick={close}>
                  Iniciar sesión
                </Link>
                <Link to={REGISTER_PATH} className="home-btn home-btn-primary" onClick={close}>
                  Probar gratis
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}

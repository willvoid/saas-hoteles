import { Link } from 'react-router-dom';

interface LandingNavProps {
  isSignedIn: boolean;
}

const LINKS = [
  { href: '#funcionalidades', label: 'Funciones' },
  { href: '#planes', label: 'Precios' },
  { href: '#faq', label: 'Preguntas' },
];

export default function LandingNav({ isSignedIn }: LandingNavProps) {
  return (
    <header className="home-nav">
      <div className="home-wrap home-nav-inner">
        <Link to="/" className="home-brand">
          Gestión Hotelera
        </Link>
        <nav className="home-nav-links" aria-label="Principal">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <Link to={isSignedIn ? '/hoteles' : '/login'} className="home-nav-session">
          {isSignedIn ? 'Ir a mi hotel' : 'Iniciar sesión'}
        </Link>
      </div>
    </header>
  );
}

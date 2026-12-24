import { Link } from 'react-router-dom';
import { REGISTER_PATH } from './content';

export default function LandingFooter() {
  return (
    <footer className="home-footer">
      <div className="home-wrap home-footer-inner">
        <p>© {new Date().getFullYear()} Gestión Hotelera</p>
        <nav aria-label="Pie de página">
          <Link to="/login">Iniciar sesión</Link>
          <Link to={REGISTER_PATH}>Crear cuenta de prueba</Link>
        </nav>
      </div>
    </footer>
  );
}

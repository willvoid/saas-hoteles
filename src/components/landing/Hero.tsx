import { Link } from 'react-router-dom';
import { REGISTER_PATH, TRIAL_DAYS } from './content';
import SampleFolio from './SampleFolio';

export default function Hero() {
  return (
    <section className="home-hero" aria-labelledby="home-hero-title">
      <div>
        <h1 id="home-hero-title" className="home-hero-title">
          Administra tu hotel y emite tus facturas electrónicas
        </h1>
        <p className="home-hero-lead">
          Reservas, habitaciones, caja y factura SIFEN en el mismo sistema, hecho en Paraguay.
        </p>
        <div className="home-hero-actions">
          <Link to={REGISTER_PATH} className="home-btn home-btn-primary home-btn-lg">
            Probar gratis {TRIAL_DAYS} días
          </Link>
          <a href="#planes" className="home-btn home-btn-ghost home-btn-lg">
            Ver planes
          </a>
        </div>
        <p className="home-hero-terms">Sin tarjeta, sin contrato de permanencia y con soporte por WhatsApp.</p>
      </div>
      <SampleFolio />
    </section>
  );
}

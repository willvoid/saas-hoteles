import { Link } from 'react-router-dom';
import { REGISTER_PATH, TRIAL_DAYS } from './content';
import OccupancySheet from './OccupancySheet';

export default function Hero() {
  return (
    <div className="home-hero">
      <div className="home-wrap">
        <section className="home-hero-intro" aria-labelledby="home-hero-title">
          <h1 id="home-hero-title">Reservas, caja y factura electrónica en la misma planilla</h1>
          <div className="home-hero-side">
            <p>
              Sistema de gestión para hoteles de Paraguay. Cada estadía se carga una sola vez, desde la reserva hasta la
              factura SIFEN.
            </p>
            <Link to={REGISTER_PATH} className="home-btn home-btn-primary">
              Probar {TRIAL_DAYS} días gratis
            </Link>
            <p className="home-hero-terms">Sin tarjeta y sin contrato de permanencia.</p>
          </div>
        </section>
        <OccupancySheet />
      </div>
    </div>
  );
}

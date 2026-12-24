import { useState } from 'react';
import { Link } from 'react-router-dom';
import { annualSavings, planFeatures } from '../../utils/plans';
import type { PublicPlan } from '../../utils/plans';
import { formatGs } from '../../utils/currency';
import { buildWhatsAppUrl } from '../../utils/landing';
import { REGISTER_PATH, TRIAL_DAYS } from './content';

const SALES_MESSAGE = 'Hola, quiero cotizar el plan Business para mi cadena de hoteles.';

interface PricingSectionProps {
  plans: PublicPlan[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

type Billing = 'monthly' | 'annual';

function PlanRow({ plan, billing }: { plan: PublicPlan; billing: Billing }) {
  const savings = annualSavings(plan);
  const bySales = plan.contacto_ventas;
  const showAnnual = billing === 'annual' && plan.precio_anual !== null && plan.precio_anual > 0;
  const price = showAnnual ? (plan.precio_anual as number) : plan.precio_mensual;
  const salesUrl = buildWhatsAppUrl(import.meta.env.VITE_WHATSAPP_NUMBER, SALES_MESSAGE);
  // The monthly price per extra hotel is already part of planFeatures.
  const extraHotelAnnual =
    !bySales && showAnnual && plan.precio_hotel_adicional_anual !== null
      ? `Hotel adicional: ${formatGs(plan.precio_hotel_adicional_anual)} al año`
      : null;

  return (
    <li className="home-plan">
      <div className="home-plan-price">
        <h3>{plan.nombre}</h3>
        <p>
          {bySales && <span>Desde </span>}
          <strong>{formatGs(price)}</strong>
          <span> {showAnnual ? 'al año' : 'al mes'}</span>
        </p>
        {showAnnual && savings.monthsFree > 0 && (
          <p className="home-plan-saving">
            {savings.monthsFree} {savings.monthsFree === 1 ? 'mes gratis' : 'meses gratis'} ({savings.percent}% menos)
          </p>
        )}
        {bySales && salesUrl ? (
          <a href={salesUrl} target="_blank" rel="noopener noreferrer" className="home-btn home-btn-quiet">
            Consultar por WhatsApp
          </a>
        ) : (
          <Link to={REGISTER_PATH} className="home-btn home-btn-quiet" aria-label={`Empezar la prueba, plan ${plan.nombre}`}>
            Empezar la prueba
          </Link>
        )}
      </div>
      <ul className="home-plan-limits">
        {planFeatures(plan).map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
        {extraHotelAnnual && <li>{extraHotelAnnual}</li>}
      </ul>
      {plan.modulos.length > 0 && (
        <ul className="home-plan-modules" aria-label={`Qué incluye ${plan.nombre}`}>
          {plan.modulos.map((modulo) => (
            <li key={modulo}>{modulo}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function PricingSection({ plans, loading, error, onRetry }: PricingSectionProps) {
  const [billing, setBilling] = useState<Billing>('monthly');
  const hasAnnual = plans.some((p) => p.precio_anual !== null);

  return (
    <section id="planes" className="home-section home-section-band" aria-labelledby="home-plans-title">
      <div className="home-wrap">
        <div className="home-plans-head">
          <div>
            <h2 id="home-plans-title">Precios en guaraníes, según el tamaño del hotel</h2>
            <p>Los primeros {TRIAL_DAYS} días no se pagan en ningún plan.</p>
          </div>
          {hasAnnual && (
            <div className="home-toggle" role="group" aria-label="Frecuencia de pago">
              <button type="button" aria-pressed={billing === 'monthly'} onClick={() => setBilling('monthly')}>
                Mensual
              </button>
              <button type="button" aria-pressed={billing === 'annual'} onClick={() => setBilling('annual')}>
                Anual
              </button>
            </div>
          )}
        </div>

        {loading && (
          <p className="home-state" role="status">
            Cargando planes...
          </p>
        )}

        {!loading && error && (
          <div className="home-state home-state-error" role="alert">
            <p>{error}</p>
            <button type="button" className="home-btn home-btn-quiet" onClick={onRetry}>
              Reintentar
            </button>
          </div>
        )}

        {!loading && !error && plans.length === 0 && (
          <p className="home-state">Todavía no publicamos los precios. Puedes empezar la prueba igual.</p>
        )}

        {!loading && !error && plans.length > 0 && (
          <ul className="home-plans">
            {plans.map((plan) => (
              <PlanRow key={plan.codigo} plan={plan} billing={billing} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

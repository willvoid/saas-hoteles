import { formatGs } from '../../utils/currency';

// Made-up data, labelled as an example in the UI.
const LINES = [
  { label: '3 noches', amount: 840000 },
  { label: 'Lavandería', amount: 45000 },
  { label: 'Cena', amount: 85000 },
];
const TOTAL = LINES.reduce((sum, line) => sum + line.amount, 0);

export default function SampleFolio() {
  return (
    <figure className="home-sample">
      <div className="home-sample-card">
        <p className="home-sample-title">Cuenta del huésped</p>
        <p className="home-sample-sub">Habitación 102</p>
        <dl>
          {LINES.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{formatGs(line.amount)}</dd>
            </div>
          ))}
          <div className="home-sample-total">
            <dt>Total</dt>
            <dd>{formatGs(TOTAL)}</dd>
          </div>
        </dl>
        <p className="home-sample-status">Factura electrónica emitida</p>
      </div>
      <figcaption>Ejemplo con datos ficticios</figcaption>
    </figure>
  );
}

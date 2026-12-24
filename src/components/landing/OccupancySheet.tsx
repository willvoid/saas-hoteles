import { useState } from 'react';
import type { CSSProperties } from 'react';
import { formatGs } from '../../utils/currency';
import { folioTotal } from '../../utils/landing';
import { DAYS, ROOMS, SAMPLE_STAYS, STATUS_LABELS, TODAY_INDEX } from './sampleStays';
import type { SampleStay, StayStatus } from './sampleStays';

const nightsLabel = (nights: number) => `${nights} ${nights === 1 ? 'noche' : 'noches'}`;

function Folio({ stay }: { stay: SampleStay }) {
  return (
    <div className="home-folio" aria-live="polite">
      <p className="home-folio-head">
        <strong>{stay.guest}</strong>
        <span>
          Habitación {stay.room}, {nightsLabel(stay.nights)}
        </span>
      </p>
      <dl className="home-folio-lines">
        <div>
          <dt>Alojamiento</dt>
          <dd>{formatGs(stay.nights * stay.rate)}</dd>
        </div>
        {stay.charges.map((charge) => (
          <div key={charge.label}>
            <dt>{charge.label}</dt>
            <dd>{formatGs(charge.amount)}</dd>
          </div>
        ))}
        <div className="home-folio-total">
          <dt>Total</dt>
          <dd>{formatGs(folioTotal(stay))}</dd>
        </div>
      </dl>
      <dl className="home-folio-status">
        <div>
          <dt>Caja</dt>
          <dd>{stay.payment}</dd>
        </div>
        <div>
          <dt>SIFEN</dt>
          <dd>{stay.invoice}</dd>
        </div>
      </dl>
    </div>
  );
}

// Interactive sample of the product: picking a stay on the sheet opens its folio.
export default function OccupancySheet() {
  const [selectedId, setSelectedId] = useState('acosta');
  const selected = SAMPLE_STAYS.find((stay) => stay.id === selectedId) ?? SAMPLE_STAYS[0];

  return (
    <section className="home-demo" aria-labelledby="home-demo-title">
      <div className="home-demo-bar">
        <h2 id="home-demo-title">Elige una estadía para ver su cuenta</h2>
        <ul className="home-legend">
          {(Object.keys(STATUS_LABELS) as StayStatus[]).map((status) => (
            <li key={status}>
              <span className={`home-swatch is-${status}`} aria-hidden="true" />
              {STATUS_LABELS[status]}
            </li>
          ))}
        </ul>
      </div>

      <div className="home-demo-body">
        <div className="home-sheet">
          <div className="home-sheet-row home-sheet-days" aria-hidden="true">
            <span />
            {DAYS.map((day, index) => (
              <span key={day} className={index === TODAY_INDEX ? 'is-today' : undefined}>
                {index === TODAY_INDEX ? 'Hoy' : day}
              </span>
            ))}
          </div>
          {ROOMS.map((room) => (
            <div key={room} className="home-sheet-row" role="group" aria-label={`Habitación ${room}`}>
              <span className="home-sheet-room" aria-hidden="true">
                {room}
              </span>
              {DAYS.map((day, index) => (
                <span
                  key={day}
                  className={`home-sheet-cell${index === TODAY_INDEX ? ' is-today' : ''}`}
                  style={{ gridColumn: index + 2 }}
                  aria-hidden="true"
                />
              ))}
              {SAMPLE_STAYS.filter((stay) => stay.room === room).map((stay) => (
                <button
                  key={stay.id}
                  type="button"
                  className={`home-stay is-${stay.status}`}
                  style={{ gridColumn: `${stay.start + 2} / span ${stay.nights}` } as CSSProperties}
                  aria-pressed={stay.id === selected.id}
                  aria-label={`${stay.guest}, ${nightsLabel(stay.nights)} desde el ${DAYS[stay.start]}. ${STATUS_LABELS[stay.status]}`}
                  onClick={() => setSelectedId(stay.id)}
                >
                  {stay.guest}
                </button>
              ))}
            </div>
          ))}
        </div>
        <Folio stay={selected} />
      </div>
      <p className="home-demo-note">Ejemplo con datos ficticios.</p>
    </section>
  );
}

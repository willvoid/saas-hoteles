import { useState } from 'react';
import type { FormEvent } from 'react';
import { Modal } from '../Modal';
import { Campo, CampoMonto } from '../finanzas/Campo';
import { useAnticiposCobro } from '../../hooks/useAnticiposCobro';
import { useRegistrarAnticipo } from '../../hooks/useAnticiposAcciones';
import type { Anticipo } from '../../types/anticipo';

interface AnticipoFormModalProps {
  idReserva: number;
  idUsuario: number;
  onClose: () => void;
  onSaved: (anticipo: Anticipo) => void;
}

/** "Registrar pago": an advance taken in the user's own open shift. */
export default function AnticipoFormModal({ idReserva, idUsuario, onClose, onSaved }: AnticipoFormModalProps) {
  const { cargando, error: errorCarga, idTurno, modosPago } = useAnticiposCobro(idUsuario);
  const [monto, setMonto] = useState('');
  // null = not chosen yet: cash is offered by default.
  const [modoElegido, setModoElegido] = useState<number | '' | null>(null);
  const [observacion, setObservacion] = useState('');
  const { registrar, errores, error: errorBase, saving, ocupado } = useRegistrarAnticipo(idReserva, onSaved);

  const efectivo = modosPago.find((m) => (m.descripcion || '').toLowerCase() === 'efectivo');
  const fkModoPago = modoElegido ?? efectivo?.id_modo_pago ?? modosPago[0]?.id_modo_pago ?? '';
  const sinTurno = !cargando && !errorCarga && idTurno === null;

  // Closing mid-request would hide whether the money was registered.
  const cerrar = () => {
    if (!ocupado()) onClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (idTurno !== null) registrar({ monto, fk_modo_pago: fkModoPago }, idTurno, observacion);
  };

  return (
    <Modal isOpen onClose={cerrar} title="Registrar pago" maxWidth={520}>
      <form onSubmit={handleSubmit} noValidate>
        {(errorBase || errorCarga) && (
          <div className="fin-error-box" role="alert">{errorBase || errorCarga}</div>
        )}
        {sinTurno && (
          <div className="fin-aviso" role="alert">
            Necesitás un turno de caja propio abierto para registrar pagos. Abrilo en Caja y volvé a intentar.
          </div>
        )}

        <div className="form-grid">
          <CampoMonto id="anticipo-monto" label="Monto" value={monto} onChange={setMonto} error={errores.monto} />
          <Campo label="Modo de pago" htmlFor="anticipo-modo" error={errores.fk_modo_pago}>
            <select
              id="anticipo-modo"
              className={`input-field ${errores.fk_modo_pago ? 'input-error' : ''}`}
              value={fkModoPago}
              onChange={(e) => setModoElegido(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Elegí un modo de pago</option>
              {modosPago.map((m) => (
                <option key={m.id_modo_pago} value={m.id_modo_pago}>{m.descripcion}</option>
              ))}
            </select>
          </Campo>
        </div>

        <Campo label="Observación (opcional)" htmlFor="anticipo-obs">
          <input
            id="anticipo-obs"
            className="input-field"
            maxLength={200}
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
          />
        </Campo>

        <div className="fin-form-actions">
          <button type="button" className="btn-ghost" onClick={cerrar} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary-sm" disabled={saving || cargando || idTurno === null}>
            {saving ? 'Guardando…' : 'Registrar pago'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

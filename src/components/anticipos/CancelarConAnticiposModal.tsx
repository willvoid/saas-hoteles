import { useState } from 'react';
import type { FormEvent } from 'react';
import { Modal } from '../Modal';
import { Campo } from '../finanzas/Campo';
import ModoPagoCampo from './ModoPagoCampo';
import { useAnticiposCobro } from '../../hooks/useAnticiposCobro';
import { useCancelarConAnticipos } from '../../hooks/useAnticiposAcciones';
import { modoPagoPorDefecto } from '../../utils/anticipos';
import { formatGs } from '../../utils/currency';
import type { AccionCancelacion } from '../../types/anticipo';

interface CancelarConAnticiposModalProps {
  idReserva: number;
  idUsuario: number;
  saldo: number;
  onClose: () => void;
  onCancelada: () => void;
}

/** Cancels a reservation that holds unused advances: refund or retain them. */
export default function CancelarConAnticiposModal({
  idReserva,
  idUsuario,
  saldo,
  onClose,
  onCancelada,
}: CancelarConAnticiposModalProps) {
  const { cargando, error: errorCarga, idTurno, modosPago } = useAnticiposCobro(idUsuario);
  const [accion, setAccion] = useState<AccionCancelacion | ''>('');
  const [modoElegido, setModoElegido] = useState<number | '' | null>(null);
  const [motivo, setMotivo] = useState('');
  const { cancelar, errores, error, saving, ocupado } = useCancelarConAnticipos(idReserva, onCancelada);

  const fkModoPago = modoElegido ?? modoPagoPorDefecto(modosPago);
  const devuelve = accion === 'DEVOLVER';
  const sinTurno = devuelve && !cargando && !errorCarga && idTurno === null;
  const bloqueado = devuelve && (cargando || idTurno === null);

  const cerrar = () => {
    if (!ocupado()) onClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    cancelar({ accion, fk_modo_pago: fkModoPago, motivo }, idTurno);
  };

  return (
    <Modal isOpen onClose={cerrar} title="Cancelar reserva con pagos" maxWidth={520}>
      <form onSubmit={handleSubmit} noValidate>
        {(error || (devuelve && errorCarga)) && (
          <div className="fin-error-box" role="alert">{error || errorCarga}</div>
        )}
        {sinTurno && (
          <div className="fin-aviso" role="alert">
            Necesitás un turno de caja propio abierto para devolver dinero. Abrilo en Caja y volvé a intentar.
          </div>
        )}
        <p className="fin-hint">
          La reserva tiene {formatGs(saldo)} en pagos sin usar. La cancelación es definitiva.
        </p>

        <Campo label="Qué hacer con los pagos *" htmlFor="cancelar-accion" error={errores.accion}>
          <select
            id="cancelar-accion"
            className={`input-field ${errores.accion ? 'input-error' : ''}`}
            value={accion}
            onChange={(e) => setAccion(e.target.value as AccionCancelacion | '')}
          >
            <option value="">Elegí una opción</option>
            <option value="DEVOLVER">Devolver al huésped</option>
            <option value="RETENER">Retener como ingreso del hotel</option>
          </select>
        </Campo>

        {devuelve && (
          <ModoPagoCampo
            id="cancelar-modo"
            modos={modosPago}
            value={fkModoPago}
            onChange={setModoElegido}
            error={errores.fk_modo_pago}
          />
        )}

        <Campo label="Motivo *" htmlFor="cancelar-motivo" error={errores.motivo}>
          <input
            id="cancelar-motivo"
            className={`input-field ${errores.motivo ? 'input-error' : ''}`}
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </Campo>

        <div className="fin-form-actions">
          <button type="button" className="btn-ghost" onClick={cerrar} disabled={saving}>
            Volver
          </button>
          <button type="submit" className="btn-primary-sm fin-btn-danger" disabled={saving || bloqueado}>
            {saving ? 'Cancelando…' : 'Cancelar reserva'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

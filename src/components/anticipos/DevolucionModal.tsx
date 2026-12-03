import { useState } from 'react';
import type { FormEvent } from 'react';
import { Modal } from '../Modal';
import { Campo, CampoMonto } from '../finanzas/Campo';
import ModoPagoCampo from './ModoPagoCampo';
import { useAnticiposCobro } from '../../hooks/useAnticiposCobro';
import { useDevolverAnticipo } from '../../hooks/useAnticiposAcciones';
import { modoPagoPorDefecto } from '../../utils/anticipos';
import { formatGs } from '../../utils/currency';
import type { ReciboConDetalle } from '../../types/anticipo';

interface DevolucionModalProps {
  recibo: ReciboConDetalle;
  idUsuario: number;
  onClose: () => void;
  onDevuelto: () => void;
}

/** Gives back part or all of the unused amount of a receipt. Not reversible. */
export default function DevolucionModal({ recibo, idUsuario, onClose, onDevuelto }: DevolucionModalProps) {
  const saldo = Number(recibo.saldo);
  const { cargando, error: errorCarga, idTurno, modosPago } = useAnticiposCobro(idUsuario);
  const [monto, setMonto] = useState(String(saldo));
  const [modoElegido, setModoElegido] = useState<number | '' | null>(null);
  const [motivo, setMotivo] = useState('');
  const { devolver, errores, error, saving, ocupado } = useDevolverAnticipo(recibo.id, saldo, onDevuelto);

  const fkModoPago = modoElegido ?? modoPagoPorDefecto(modosPago);
  const sinTurno = !cargando && !errorCarga && idTurno === null;

  // Closing mid-request would hide whether the money was given back.
  const cerrar = () => {
    if (!ocupado()) onClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (idTurno !== null) devolver({ monto, fk_modo_pago: fkModoPago, motivo }, idTurno);
  };

  return (
    <Modal isOpen onClose={cerrar} title="Devolver pago" maxWidth={520}>
      <form onSubmit={handleSubmit} noValidate>
        {(error || errorCarga) && (
          <div className="fin-error-box" role="alert">{error || errorCarga}</div>
        )}
        {sinTurno && (
          <div className="fin-aviso" role="alert">
            Necesitás un turno de caja propio abierto para devolver dinero. Abrilo en Caja y volvé a intentar.
          </div>
        )}
        <p className="fin-hint">
          Recibo Nº {recibo.nro_recibo}. Disponible: {formatGs(saldo)}. La devolución no se puede revertir.
        </p>

        <div className="form-grid">
          <CampoMonto id="devolucion-monto" label="Monto" value={monto} onChange={setMonto} error={errores.monto} />
          <ModoPagoCampo
            id="devolucion-modo"
            modos={modosPago}
            value={fkModoPago}
            onChange={setModoElegido}
            error={errores.fk_modo_pago}
          />
        </div>

        <Campo label="Motivo *" htmlFor="devolucion-motivo" error={errores.motivo}>
          <input
            id="devolucion-motivo"
            className={`input-field ${errores.motivo ? 'input-error' : ''}`}
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </Campo>

        <div className="fin-form-actions">
          <button type="button" className="btn-ghost" onClick={cerrar} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary-sm" disabled={saving || cargando || idTurno === null}>
            {saving ? 'Guardando…' : 'Devolver'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

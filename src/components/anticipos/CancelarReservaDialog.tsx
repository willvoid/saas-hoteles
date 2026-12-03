import { Modal } from '../Modal';
import { ConfirmDialog } from '../ConfirmDialog';
import CancelarConAnticiposModal from './CancelarConAnticiposModal';
import { useAnticiposSaldoReserva } from '../../hooks/useAnticiposSaldoReserva';
import { getTransitionCopy } from '../../utils/reservaEstado';
import { formatGs } from '../../utils/currency';
import { normalizeRole } from '../../utils/permissions';

interface CancelarReservaDialogProps {
  idReserva: number;
  idUsuario: number;
  cargo?: string | null;
  /** The plain status change is in progress. */
  loading: boolean;
  /** Plain status change, for a reservation without unused advances. */
  onConfirmarSinAnticipos: () => void;
  /** The reservation was cancelled together with its advances. */
  onCancelada: () => void;
  onClose: () => void;
}

/**
 * Cancellation of a reservation. The plain confirmation is offered only once the
 * advance balance is known to be zero.
 */
export default function CancelarReservaDialog({
  idReserva,
  idUsuario,
  cargo,
  loading,
  onConfirmarSinAnticipos,
  onCancelada,
  onClose,
}: CancelarReservaDialogProps) {
  const { saldo, error, reintentar } = useAnticiposSaldoReserva(idReserva);
  const role = normalizeRole(cargo);
  const copy = getTransitionCopy('Cancelada');

  if (saldo === 0) {
    return (
      <ConfirmDialog
        isOpen
        title={copy.title}
        message={copy.message}
        confirmLabel={copy.confirmLabel}
        variant={copy.variant}
        loading={loading}
        onConfirm={onConfirmarSinAnticipos}
        onCancel={onClose}
      />
    );
  }

  if (saldo !== null && (role === 'admin' || role === 'gerente')) {
    return (
      <CancelarConAnticiposModal
        idReserva={idReserva}
        idUsuario={idUsuario}
        saldo={saldo}
        onClose={onClose}
        onCancelada={onCancelada}
      />
    );
  }

  return (
    <Modal isOpen onClose={onClose} title={copy.title} maxWidth={440}>
      {error ? (
        <div className="fin-error-box" role="alert">
          {error} No se canceló la reserva.{' '}
          <button type="button" className="btn-ghost" onClick={reintentar}>Reintentar</button>
        </div>
      ) : saldo === null ? (
        <p className="fin-hint">Verificando pagos anticipados…</p>
      ) : (
        <div className="fin-aviso" role="alert">
          La reserva tiene {formatGs(saldo)} en pagos sin usar. Pedile a un administrador o gerente que la
          cancele: tiene que devolver o retener ese dinero.
        </div>
      )}
      <div className="fin-form-actions" style={{ marginTop: 20 }}>
        <button type="button" className="btn-ghost" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

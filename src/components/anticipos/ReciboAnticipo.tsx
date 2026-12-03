import { Modal } from '../Modal';
import { COLORS } from '../../constants/colors';
import { formatGs } from '../../utils/currency';
import type { ReciboConDetalle } from '../../types/anticipo';

interface ReciboAnticipoProps {
  recibo: ReciboConDetalle;
  onClose: () => void;
}

/**
 * Internal receipt of an advance, with preview and print. Always light theme.
 * It shares the id of the invoice ticket so the existing print styles apply.
 */
export default function ReciboAnticipo({ recibo, onClose }: ReciboAnticipoProps) {
  const estab = recibo.establecimiento;
  const direccion = estab
    ? [estab.direccion, estab.numero_casa, estab.complemento_direccion_1].filter(Boolean).join(' ')
    : '';
  const empresa = estab?.empresa?.nombre_fantasia || estab?.empresa?.razon_social;
  const separador = { borderTop: `1px dashed ${COLORS.black}`, margin: '8px 0' };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Recibo de pago"
      maxWidth={420}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn-ghost" onClick={onClose}>Cerrar</button>
          <button className="btn-primary-sm" onClick={() => window.print()}>Imprimir</button>
        </div>
      }
    >
      <div
        id="ticket-imprimible"
        style={{
          background: COLORS.white,
          color: COLORS.black,
          width: '100%',
          maxWidth: 340,
          margin: '0 auto',
          padding: 16,
          fontFamily: "'Courier New', Courier, monospace",
          fontSize: 12,
          lineHeight: 1.5,
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 10 }}>
          {estab?.denominacion && <div style={{ fontWeight: 700, fontSize: 14 }}>{estab.denominacion}</div>}
          {empresa && <div>{empresa}</div>}
          {direccion && <div>{direccion}</div>}
          {estab?.telefono && <div>Tel: {estab.telefono}</div>}
          {estab?.email && <div>{estab.email}</div>}
        </div>

        <div style={{ border: `1px solid ${COLORS.black}`, padding: 6, marginBottom: 10, textAlign: 'center' }}>
          <div style={{ fontWeight: 700, textTransform: 'uppercase' }}>Recibo de anticipo</div>
          <div style={{ fontWeight: 700 }}>No válido como factura</div>
        </div>

        <div>Recibo Nº {recibo.nro_recibo}</div>
        <div>Fecha: {new Date(recibo.created_at).toLocaleString()}</div>
        <div>Reserva: {recibo.reserva?.codigo_reserva || `#${recibo.fk_reserva}`}</div>
        <div>Cliente: {recibo.cliente?.razon_social || '—'}</div>
        <div>Doc: {recibo.cliente?.documento || '—'}</div>
        <div>Pago: {recibo.modo_pago?.descripcion || '—'}</div>
        {recibo.observacion && <div>Obs: {recibo.observacion}</div>}
        {recibo.estado === 'ANULADO' && (
          <div style={{ fontWeight: 700, textAlign: 'center', marginTop: 6 }}>*** ANULADO ***</div>
        )}

        <div style={separador} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 14 }}>
          <span>RECIBIDO</span>
          <span>{formatGs(recibo.monto)}</span>
        </div>
        <div style={separador} />
        <div style={{ marginTop: 32, borderTop: `1px solid ${COLORS.black}`, textAlign: 'center' }}>
          Firma
        </div>
      </div>
    </Modal>
  );
}

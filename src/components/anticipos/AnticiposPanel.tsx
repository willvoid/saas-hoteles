import { useState } from 'react';
import { Ban, Plus, Printer, Undo2 } from 'lucide-react';
import AnticipoFormModal from './AnticipoFormModal';
import ReciboAnticipo from './ReciboAnticipo';
import DevolucionModal from './DevolucionModal';
import { ConfirmarAnulacionModal } from '../finanzas/ConfirmarAnulacionModal';
import { useAnticipos } from '../../hooks/useAnticipos';
import { useAnularAnticipo } from '../../hooks/useAnticiposAcciones';
import { calcularResumen, estadoRecibo, puedeAnularRecibo, puedeDevolverRecibo } from '../../utils/anticipos';
import { formatGs } from '../../utils/currency';
import { normalizeRole } from '../../utils/permissions';
import type { ReciboConDetalle } from '../../types/anticipo';

interface AnticiposPanelProps {
  idReserva: number;
  idUsuario: number;
  cargo?: string | null;
  /** Used as total while the reservation has no folio. */
  totalEstimado: number;
  /** Cancelled reservation: receipts can only be viewed and reprinted. */
  soloLectura?: boolean;
  /** Changes when the folio changes, to refresh the summary. */
  version?: string | number;
}

/** Advance payments of a reservation: summary, receipts, register, refund and annul. */
export default function AnticiposPanel({
  idReserva,
  idUsuario,
  cargo,
  totalEstimado,
  soloLectura = false,
  version,
}: AnticiposPanelProps) {
  const { recibos, folios, cargando, error, recargar } = useAnticipos(idReserva, version);
  const [registrando, setRegistrando] = useState(false);
  /** Receipt to show; it appears once the list holds it. */
  const [idRecibo, setIdRecibo] = useState<number | null>(null);
  const [aAnular, setAAnular] = useState<ReciboConDetalle | null>(null);
  const [motivo, setMotivo] = useState('');
  const [aDevolver, setADevolver] = useState<ReciboConDetalle | null>(null);
  const role = normalizeRole(cargo);
  const resumen = calcularResumen(folios, recibos, totalEstimado);
  const recibo = recibos.find((r) => r.id === idRecibo);

  const anulacion = useAnularAnticipo(() => {
    setAAnular(null);
    recargar();
  });

  const abrirAnulacion = (r: ReciboConDetalle) => {
    setMotivo('');
    anulacion.limpiarError();
    setAAnular(r);
  };

  const cerrarAnulacion = () => {
    if (!anulacion.ocupado()) setAAnular(null);
  };

  return (
    <section className="fin-panel" style={{ marginTop: 20 }}>
      <div className="fin-toolbar">
        <h3 className="fin-section-title" style={{ margin: 0 }}>Pagos anticipados</h3>
        {!soloLectura && (
          <button className="btn-primary-sm" onClick={() => setRegistrando(true)}>
            <Plus size={16} /> Registrar pago
          </button>
        )}
      </div>

      {cargando ? (
        <p className="fin-hint">Cargando pagos…</p>
      ) : error ? (
        <div className="fin-error-box" role="alert">
          {error}{' '}
          <button type="button" className="btn-ghost" onClick={recargar}>Reintentar</button>
        </div>
      ) : (
        <>
          <div className="fin-preview">
            <div>
              <span>{resumen.esEstimado ? 'Total estimado' : 'Total'}</span>
              <strong>{formatGs(resumen.total)}</strong>
            </div>
            <div>
              <span>Pagado</span>
              <strong>{formatGs(resumen.pagado)}</strong>
            </div>
            <div>
              <span>Saldo</span>
              <strong>{resumen.facturado ? 'Facturado' : formatGs(resumen.saldo)}</strong>
            </div>
          </div>
          {resumen.facturado && (
            <p className="fin-hint">La reserva ya tiene una factura emitida: el saldo se liquida en la factura.</p>
          )}
          {resumen.facturado && recibos.some((r) => r.estado === 'REGISTRADO' && Number(r.saldo) > 0) && (
            <p className="fin-hint">Quedan pagos sin usar: un administrador o gerente puede devolverlos.</p>
          )}
          {!resumen.facturado && resumen.aFavor > 0 && (
            <p className="fin-hint">A favor del huésped: {formatGs(resumen.aFavor)}.</p>
          )}

          {recibos.length === 0 ? (
            <p className="fin-hint">No hay pagos registrados.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="fin-sub-table">
                <thead>
                  <tr>
                    <th>Recibo</th>
                    <th>Fecha</th>
                    <th>Modo de pago</th>
                    <th className="fin-monto">Monto</th>
                    <th className="fin-monto">Disponible</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {recibos.map((r) => (
                    <tr key={r.id}>
                      <td>Nº {r.nro_recibo}</td>
                      <td>{new Date(r.created_at).toLocaleString()}</td>
                      <td>{r.modo_pago?.descripcion || '—'}</td>
                      <td className="fin-monto">{formatGs(r.monto)}</td>
                      <td className="fin-monto">{formatGs(r.saldo)}</td>
                      <td>{estadoRecibo(r)}</td>
                      <td>
                        <div className="fin-actions">
                          <button type="button" className="btn-ghost" onClick={() => setIdRecibo(r.id)}>
                            <Printer size={14} /> Recibo
                          </button>
                          {puedeDevolverRecibo(r, role) && (
                            <button type="button" className="btn-ghost" onClick={() => setADevolver(r)}>
                              <Undo2 size={14} /> Devolver
                            </button>
                          )}
                          {!soloLectura && puedeAnularRecibo(r, role) && (
                            <button type="button" className="btn-ghost" onClick={() => abrirAnulacion(r)}>
                              <Ban size={14} /> Anular
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {registrando && (
        <AnticipoFormModal
          idReserva={idReserva}
          idUsuario={idUsuario}
          onClose={() => setRegistrando(false)}
          onSaved={(anticipo) => {
            setRegistrando(false);
            setIdRecibo(anticipo.id);
            recargar();
          }}
        />
      )}

      {aDevolver && (
        <DevolucionModal
          recibo={aDevolver}
          idUsuario={idUsuario}
          onClose={() => setADevolver(null)}
          onDevuelto={() => {
            setADevolver(null);
            recargar();
          }}
        />
      )}

      {recibo && <ReciboAnticipo recibo={recibo} onClose={() => setIdRecibo(null)} />}

      <ConfirmarAnulacionModal
        isOpen={aAnular !== null}
        titulo="Anular recibo"
        error={anulacion.error}
        saving={anulacion.saving}
        onConfirm={() => {
          if (aAnular) anulacion.anular(aAnular.id, motivo);
        }}
        onClose={cerrarAnulacion}
      >
        <p>
          Se anulará el recibo Nº {aAnular?.nro_recibo} por {formatGs(aAnular?.monto)}.
        </p>
        <div className="input-group">
          <label htmlFor="anular-motivo">Motivo *</label>
          <input
            id="anular-motivo"
            className="input-field"
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
      </ConfirmarAnulacionModal>
    </section>
  );
}

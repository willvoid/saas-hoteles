// Pure rules for advance payments. The database recomputes the applied amount
// and rejects a stale one; these helpers mirror its rule for the UI.
import { parseMonto } from './finanzasForm';
import type { AccionCancelacion } from '../types/anticipo';

/** Same text the invoice trigger raises (0033). */
export const MENSAJE_ANTICIPOS_CAMBIARON = 'Los anticipos cambiaron; actualice e intente de nuevo.';

export interface AplicacionAnticipos {
  /** least(available, total) */
  aplicado: number;
  /** total - aplicado: what is collected now (or left on credit). */
  aCobrar: number;
  /** The advances cover the whole total. */
  cubierto: boolean;
}

export function calcularAplicacion(total: number, disponible: number): AplicacionAnticipos {
  const aplicado = Math.max(Math.min(disponible, Math.trunc(total)), 0);
  const aCobrar = total - aplicado;
  return { aplicado, aCobrar, cubierto: aplicado > 0 && aCobrar === 0 };
}

export function sumarSaldos(anticipos: { saldo: number }[]): number {
  return anticipos.reduce((total, a) => total + Number(a.saldo), 0);
}

export function esErrorAnticiposCambiaron(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { message?: unknown }).message === MENSAJE_ANTICIPOS_CAMBIARON
  );
}

// ── Panel, receipt and folio lists ──────────────────────────────────────────

interface CargoMinimo {
  cantidad: number;
  monto_unitario: number;
  estado: string | null;
}

interface ReciboMinimo {
  monto: number;
  saldo: number;
  estado: string;
}

interface ReciboConMovimientos extends ReciboMinimo {
  movimientos?: { tipo: string; monto: number; estado: string }[] | null;
}

interface FacturaMinima {
  estado: string;
}

const tieneFacturaEmitida = (facturas: FacturaMinima[] | null | undefined) =>
  (facturas ?? []).some((f) => f.estado === 'EMITIDA');

/** Same charges and arithmetic the invoice uses (quantity by unit price). */
export function totalCargos(cargos: CargoMinimo[]): number {
  return cargos
    .filter((c) => c.estado !== null && c.estado !== 'INACTIVO')
    .reduce((total, c) => total + Number(c.cantidad) * Number(c.monto_unitario), 0);
}

/** Money of a receipt that stayed in the stay: refunds and retentions out. */
export function netoRecibido(recibo: ReciboConMovimientos): number {
  if (recibo.estado !== 'REGISTRADO') return 0;
  const salidas = (recibo.movimientos ?? [])
    .filter((m) => m.estado === 'REGISTRADO' && (m.tipo === 'DEVOLUCION' || m.tipo === 'RETENCION'))
    .reduce((total, m) => total + Number(m.monto), 0);
  return Number(recibo.monto) - salidas;
}

export interface ResumenAnticipos {
  total: number;
  pagado: number;
  saldo: number;
  /** Paid above the total: stays refundable. */
  aFavor: number;
  /** There is no folio yet, so total is the reservation estimate. */
  esEstimado: boolean;
  /** The reservation has an issued invoice: the balance was settled there. */
  facturado: boolean;
}

export function calcularResumen(
  folios: { cargos_folio: CargoMinimo[] | null; facturas: FacturaMinima[] | null }[],
  recibos: ReciboConMovimientos[],
  totalEstimado: number,
): ResumenAnticipos {
  const esEstimado = folios.length === 0;
  const total = Math.round(
    esEstimado ? Number(totalEstimado) || 0 : totalCargos(folios.flatMap((f) => f.cargos_folio ?? [])),
  );
  const pagado = recibos.reduce((suma, r) => suma + netoRecibido(r), 0);
  return {
    total,
    pagado,
    saldo: Math.max(total - pagado, 0),
    aFavor: Math.max(pagado - total, 0),
    esEstimado,
    facturado: folios.some((f) => tieneFacturaEmitida(f.facturas)),
  };
}

export type EstadoRecibo = 'Disponible' | 'Parcialmente usado' | 'Usado' | 'Anulado';

export function estadoRecibo(recibo: ReciboMinimo): EstadoRecibo {
  if (recibo.estado === 'ANULADO') return 'Anulado';
  if (Number(recibo.saldo) === Number(recibo.monto)) return 'Disponible';
  return Number(recibo.saldo) > 0 ? 'Parcialmente usado' : 'Usado';
}

/** Mirrors anular_anticipo; the open shift is checked by the database. */
export function puedeAnularRecibo(recibo: ReciboMinimo, role: string): boolean {
  return (role === 'admin' || role === 'gerente') && estadoRecibo(recibo) === 'Disponible';
}

export interface AnticipoFormValores {
  monto: string;
  fk_modo_pago: number | '';
}

export function validarAnticipoForm(
  valores: AnticipoFormValores,
): Partial<Record<keyof AnticipoFormValores, string>> {
  const errores: Partial<Record<keyof AnticipoFormValores, string>> = {};
  if (!(parseMonto(valores.monto) > 0)) errores.monto = 'Ingresá un monto mayor a cero.';
  if (!valores.fk_modo_pago) errores.fk_modo_pago = FALTA_MODO_PAGO;
  return errores;
}

export interface FolioConAnticipos {
  id_folio: number;
  facturas: FacturaMinima[] | null;
  reserva: { anticipos: { saldo: number; estado: string }[] | null } | null;
}

export interface SaldoFolioInfo {
  /** Available advances of the folio's reservation (shared by its folios). */
  disponible: number;
  facturado: boolean;
}

export function resumirFolios(folios: FolioConAnticipos[]): Record<number, SaldoFolioInfo> {
  return Object.fromEntries(
    folios.map((f) => [
      f.id_folio,
      {
        disponible: sumarSaldos((f.reserva?.anticipos ?? []).filter((a) => a.estado === 'REGISTRADO')),
        facturado: tieneFacturaEmitida(f.facturas),
      },
    ]),
  );
}

/** What an invoice of the folio would collect today. */
export function saldoDeFolio(total: number | null | undefined, disponible: number): number {
  return Math.max((Number(total) || 0) - disponible, 0);
}

/** Unique ids split into batches, so a long list does not overflow the URL. */
export function enLotes(ids: number[], tamano: number): number[][] {
  const unicos = [...new Set(ids)];
  return Array.from({ length: Math.ceil(unicos.length / tamano) }, (_, i) =>
    unicos.slice(i * tamano, (i + 1) * tamano),
  );
}

// ── Refund and cancellation ─────────────────────────────────────────────────

/** Mirrors devolver_anticipo; the open shift is checked by the database. */
export function puedeDevolverRecibo(recibo: ReciboMinimo, role: string): boolean {
  return (role === 'admin' || role === 'gerente') && recibo.estado === 'REGISTRADO' && Number(recibo.saldo) > 0;
}

const FALTA_MODO_PAGO = 'Elegí un modo de pago.';
const FALTA_MOTIVO = 'Indicá el motivo.';

export interface DevolucionFormValores extends AnticipoFormValores {
  motivo: string;
}

export function validarDevolucionForm(
  valores: DevolucionFormValores,
  saldo: number,
): Partial<Record<keyof DevolucionFormValores, string>> {
  const errores: Partial<Record<keyof DevolucionFormValores, string>> = validarAnticipoForm(valores);
  if (parseMonto(valores.monto) > saldo) errores.monto = 'El monto supera el saldo disponible del recibo.';
  if (!valores.motivo.trim()) errores.motivo = FALTA_MOTIVO;
  return errores;
}

export interface CancelacionFormValores {
  accion: AccionCancelacion | '';
  fk_modo_pago: number | '';
  motivo: string;
}

export function validarCancelacionForm(
  valores: CancelacionFormValores,
): Partial<Record<keyof CancelacionFormValores, string>> {
  const errores: Partial<Record<keyof CancelacionFormValores, string>> = {};
  if (!valores.accion) errores.accion = 'Elegí qué hacer con los pagos.';
  if (valores.accion === 'DEVOLVER' && !valores.fk_modo_pago) errores.fk_modo_pago = FALTA_MODO_PAGO;
  if (!valores.motivo.trim()) errores.motivo = FALTA_MOTIVO;
  return errores;
}

/** Cash is offered by default. */
export function modoPagoPorDefecto(modos: { id_modo_pago: number; descripcion: string | null }[]): number | '' {
  const efectivo = modos.find((m) => (m.descripcion || '').toLowerCase() === 'efectivo');
  return efectivo?.id_modo_pago ?? modos[0]?.id_modo_pago ?? '';
}

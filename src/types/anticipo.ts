import type { Database } from './supabase';

// Advance payments of a reservation (0032/0033). Written only through RPCs.
export type AnticipoEstado = 'REGISTRADO' | 'ANULADO';
export type AnticipoMovimientoTipo = 'APLICACION' | 'DEVOLUCION' | 'RETENCION';
export type AccionCancelacion = 'DEVOLVER' | 'RETENER';

export type Anticipo = Omit<Database['public']['Tables']['anticipos']['Row'], 'estado'> & {
  estado: AnticipoEstado;
};
export type AnticipoMovimiento = Omit<
  Database['public']['Tables']['anticipo_movimientos']['Row'],
  'tipo' | 'estado'
> & {
  tipo: AnticipoMovimientoTipo;
  estado: AnticipoEstado;
};

/** Receipt with what the panel and the printed copy show. */
export type ReciboConDetalle = Anticipo & {
  modo_pago: { descripcion: string | null } | null;
  cliente: { razon_social: string | null; documento: string | null } | null;
  reserva: { codigo_reserva: string | null } | null;
  establecimiento: {
    denominacion: string | null;
    direccion: string | null;
    numero_casa: string | null;
    complemento_direccion_1: string | null;
    telefono: string | null;
    email: string | null;
    empresa: { razon_social: string | null; nombre_fantasia: string | null } | null;
  } | null;
  movimientos: Pick<AnticipoMovimiento, 'tipo' | 'monto' | 'estado'>[] | null;
};

export interface FolioDeReserva {
  id_folio: number;
  cargos_folio: { cantidad: number; monto_unitario: number; estado: string | null }[] | null;
  facturas: { estado: string }[] | null;
}

export interface AnticipoNuevo {
  fk_reserva: number;
  monto: number;
  fk_modo_pago: number;
  fk_turno: number;
  observacion?: string | null;
}

export interface DevolucionAnticipo {
  id: number;
  monto: number;
  fk_modo_pago: number;
  fk_turno: number;
  motivo: string;
}

export interface CancelacionConAnticipos {
  fk_reserva: number;
  accion: AccionCancelacion;
  motivo: string;
  /** Payment method and shift are required by DEVOLVER only. */
  fk_modo_pago?: number | null;
  fk_turno?: number | null;
}

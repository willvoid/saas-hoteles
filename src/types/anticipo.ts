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

import { supabase } from './supabaseClient';
import { errorDeBase } from './finanzasService';
import { sumarSaldos } from '../utils/anticipos';
import type {
  Anticipo,
  AnticipoNuevo,
  CancelacionConAnticipos,
  DevolucionAnticipo,
} from '../types/anticipo';

// Advance payments of a reservation. The client only reads the tables; every
// write goes through an RPC and the database message is forwarded as is.
export const anticipoService = {
  async getAnticiposPorReserva(fk_reserva: number): Promise<Anticipo[]> {
    const { data, error } = await supabase
      .from('anticipos')
      .select('*')
      .eq('fk_reserva', fk_reserva)
      .order('id', { ascending: true });
    if (error) throw errorDeBase(error);
    return (data ?? []) as Anticipo[];
  },

  /** Amount of the reservation still available to apply or refund. */
  async getSaldoReserva(fk_reserva: number): Promise<number> {
    const { data, error } = await supabase
      .from('anticipos')
      .select('saldo')
      .eq('fk_reserva', fk_reserva)
      .eq('estado', 'REGISTRADO')
      .gt('saldo', 0);
    if (error) throw errorDeBase(error);
    return sumarSaldos((data ?? []) as { saldo: number }[]);
  },

  /** Unused advances of a client, across reservations. */
  async getSaldoCliente(fk_cliente: number): Promise<number> {
    const { data, error } = await supabase
      .from('anticipos')
      .select('saldo')
      .eq('fk_cliente', fk_cliente)
      .eq('estado', 'REGISTRADO')
      .gt('saldo', 0);
    if (error) throw errorDeBase(error);
    return sumarSaldos((data ?? []) as { saldo: number }[]);
  },

  async getReservaDeFolio(fk_folio: number): Promise<number> {
    const { data, error } = await supabase
      .from('folios')
      .select('fk_reserva')
      .eq('id_folio', fk_folio)
      .single();
    if (error) throw errorDeBase(error);
    return Number((data as { fk_reserva: number }).fk_reserva);
  },

  /** Advances link to the reservation, so every folio of it shares them. */
  async getSaldoDeFolio(fk_folio: number): Promise<number> {
    return this.getSaldoReserva(await this.getReservaDeFolio(fk_folio));
  },

  async registrarAnticipo(input: AnticipoNuevo): Promise<Anticipo> {
    const { data, error } = await supabase.rpc('registrar_anticipo', {
      p_reserva: input.fk_reserva,
      p_monto: input.monto,
      p_modo_pago: input.fk_modo_pago,
      p_turno: input.fk_turno,
      p_observacion: input.observacion ?? null,
    });
    if (error) throw errorDeBase(error);
    return data as Anticipo;
  },

  async anularAnticipo(id: number, motivo: string): Promise<Anticipo> {
    const { data, error } = await supabase.rpc('anular_anticipo', { p_id: id, p_motivo: motivo });
    if (error) throw errorDeBase(error);
    return data as Anticipo;
  },

  async devolverAnticipo(input: DevolucionAnticipo): Promise<Anticipo> {
    const { data, error } = await supabase.rpc('devolver_anticipo', {
      p_id: input.id,
      p_monto: input.monto,
      p_modo_pago: input.fk_modo_pago,
      p_turno: input.fk_turno,
      p_motivo: input.motivo,
    });
    if (error) throw errorDeBase(error);
    return data as Anticipo;
  },

  async cancelarReservaConAnticipos(input: CancelacionConAnticipos): Promise<void> {
    const { error } = await supabase.rpc('cancelar_reserva_con_anticipos', {
      p_reserva: input.fk_reserva,
      p_accion: input.accion,
      p_modo_pago: input.fk_modo_pago ?? null,
      p_turno: input.fk_turno ?? null,
      p_motivo: input.motivo,
    });
    if (error) throw errorDeBase(error);
  },
};

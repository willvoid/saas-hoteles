import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { table: string; method: string; args: unknown[] }[] = [];
let result: { data: unknown; error: { message: string } | null } = { data: [], error: null };

vi.mock('./supabaseClient', () => {
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    const chain = (method: string) => (...args: unknown[]) => {
      calls.push({ table, method, args });
      return builder;
    };
    for (const m of ['select', 'eq', 'gt', 'in', 'order', 'single']) builder[m] = chain(m);
    builder.then = (resolve: (v: unknown) => void) => resolve(result);
    return builder;
  };
  const rpc = (fn: string, args: unknown) => {
    calls.push({ table: fn, method: 'rpc', args: [args] });
    return Promise.resolve(result);
  };
  return { supabase: { from, rpc } };
});

import { anticipoService } from './anticipoService';

const has = (table: string, method: string, ...args: unknown[]) =>
  calls.some((c) => c.table === table && c.method === method && JSON.stringify(c.args) === JSON.stringify(args));

describe('anticipoService', () => {
  beforeEach(() => {
    calls.length = 0;
    result = { data: [], error: null };
  });

  it('adds the available balance of a reservation', async () => {
    result = { data: [{ saldo: 200000 }, { saldo: 100000 }], error: null };
    expect(await anticipoService.getSaldoReserva(4)).toBe(300000);
    expect(has('anticipos', 'eq', 'fk_reserva', 4)).toBe(true);
    expect(has('anticipos', 'eq', 'estado', 'REGISTRADO')).toBe(true);
    expect(has('anticipos', 'gt', 'saldo', 0)).toBe(true);
  });

  it('adds the available balance of a client', async () => {
    result = { data: [{ saldo: 5000 }], error: null };
    expect(await anticipoService.getSaldoCliente(8)).toBe(5000);
    expect(has('anticipos', 'eq', 'fk_cliente', 8)).toBe(true);
  });

  it('resolves the reservation of a folio', async () => {
    result = { data: { fk_reserva: 12 }, error: null };
    expect(await anticipoService.getReservaDeFolio(3)).toBe(12);
    expect(has('folios', 'eq', 'id_folio', 3)).toBe(true);
  });

  it('calls each RPC with its parameters', async () => {
    result = { data: { id: 1 }, error: null };
    await anticipoService.registrarAnticipo({ fk_reserva: 1, monto: 1000, fk_modo_pago: 2, fk_turno: 3 });
    expect(has('registrar_anticipo', 'rpc', {
      p_reserva: 1, p_monto: 1000, p_modo_pago: 2, p_turno: 3, p_observacion: null,
    })).toBe(true);
    await anticipoService.anularAnticipo(7, 'error de carga');
    expect(has('anular_anticipo', 'rpc', { p_id: 7, p_motivo: 'error de carga' })).toBe(true);
    await anticipoService.devolverAnticipo({ id: 7, monto: 500, fk_modo_pago: 2, fk_turno: 3, motivo: 'm' });
    expect(has('devolver_anticipo', 'rpc', {
      p_id: 7, p_monto: 500, p_modo_pago: 2, p_turno: 3, p_motivo: 'm',
    })).toBe(true);
    await anticipoService.cancelarReservaConAnticipos({ fk_reserva: 1, accion: 'RETENER', motivo: 'no show' });
    expect(has('cancelar_reserva_con_anticipos', 'rpc', {
      p_reserva: 1, p_accion: 'RETENER', p_modo_pago: null, p_turno: null, p_motivo: 'no show',
    })).toBe(true);
  });

  it('surfaces the database message', async () => {
    result = { data: null, error: { message: 'La reserva está cancelada: no admite anticipos.' } };
    await expect(
      anticipoService.registrarAnticipo({ fk_reserva: 1, monto: 1, fk_modo_pago: 1, fk_turno: 1 }),
    ).rejects.toThrow('La reserva está cancelada: no admite anticipos.');
    await expect(anticipoService.getSaldoReserva(1)).rejects.toThrow('no admite anticipos');
  });

  it('reads the receipts and folios of a reservation', async () => {
    await anticipoService.getRecibos(4);
    await anticipoService.getFoliosDeReserva(4);
    expect(has('anticipos', 'eq', 'fk_reserva', 4)).toBe(true);
    expect(has('folios', 'eq', 'fk_reserva', 4)).toBe(true);
  });

  it('reads a folio list in one grouped query', async () => {
    result = { data: [{ id_folio: 1, facturas: [], reserva: { anticipos: [] } }], error: null };
    expect(await anticipoService.getResumenFolios([1, 2, 1])).toEqual({ 1: { disponible: 0, facturado: false } });
    expect(calls.filter((c) => c.method === 'select')).toHaveLength(1);
    expect(has('folios', 'in', 'id_folio', [1, 2])).toBe(true);
  });

  it('does not query for an empty folio list', async () => {
    expect(await anticipoService.getResumenFolios([])).toEqual({});
    expect(calls).toHaveLength(0);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

// Records every chained call made on the query builder and resolves with the
// rows configured per table.
const calls: { table: string; method: string; args: unknown[] }[] = [];
let rowsByTable: Record<string, unknown[]> = {};

vi.mock('./supabaseClient', () => {
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    const chain = (method: string) => (...args: unknown[]) => {
      calls.push({ table, method, args });
      return builder;
    };
    for (const m of ['select', 'neq', 'eq', 'gte', 'lt', 'lte', 'in', 'order']) builder[m] = chain(m);
    builder.then = (resolve: (v: unknown) => void) =>
      resolve({ data: rowsByTable[table] ?? [], error: null });
    return builder;
  };
  return { supabase: { from } };
});

import { reporteService } from './reporteService';

describe('reporteService cash-only income', () => {
  beforeEach(() => {
    calls.length = 0;
    rowsByTable = {};
  });

  it('getIngresos only counts cash (contado) invoices and still excludes ANULADA', async () => {
    rowsByTable.facturas = [
      { total_general: 100000, fk_modo_pago: 1, modo_pago: { descripcion: 'Efectivo' } },
    ];
    const r = await reporteService.getIngresos('2026-03-01', '2026-03-31');

    const facturaCalls = calls.filter(c => c.table === 'facturas');
    expect(facturaCalls).toContainEqual({ table: 'facturas', method: 'eq', args: ['condicion_venta', 1] });
    expect(facturaCalls).toContainEqual({ table: 'facturas', method: 'neq', args: ['estado', 'ANULADA'] });
    expect(r.total).toBe(100000);
  });

  it('getIngresos groups credit-free rows by payment method', async () => {
    rowsByTable.facturas = [
      { total_general: 50000, fk_modo_pago: 1, modo_pago: { descripcion: 'Efectivo' } },
      { total_general: 30000, fk_modo_pago: null, modo_pago: null },
    ];
    const r = await reporteService.getIngresos('2026-03-01', '2026-03-31');
    expect(r.porMetodo.map(m => m.metodo)).toEqual(['Efectivo', 'Sin especificar']);
  });

  it('getTurnos only sums cash invoices per shift', async () => {
    rowsByTable.apertura_cierre_caja = [
      {
        id_turno: 7, apertura: '2026-03-10T10:00:00Z', cierre: null,
        monto_inicial: 0, monto_final: 0, usuario: { nombre: 'Ana' }, caja: null,
      },
    ];
    rowsByTable.facturas = [{ fk_turno: 7, total_general: 20000 }];
    await reporteService.getTurnos('2026-03-01', '2026-03-31');

    const facturaCalls = calls.filter(c => c.table === 'facturas');
    expect(facturaCalls).toContainEqual({ table: 'facturas', method: 'eq', args: ['condicion_venta', 1] });
    expect(facturaCalls).toContainEqual({ table: 'facturas', method: 'neq', args: ['estado', 'ANULADA'] });
  });
});

describe('reporteService advance payments', () => {
  beforeEach(() => {
    calls.length = 0;
    rowsByTable = {};
  });

  const efectivo = { descripcion: 'Efectivo' };
  const tarjeta = { descripcion: 'Tarjeta' };
  const turno = {
    id_turno: 7, apertura: '2026-03-10T10:00:00Z', cierre: null,
    monto_inicial: 0, monto_final: 0, usuario: { nombre: 'Ana' }, caja: null,
  };

  it('getIngresos counts invoices net of applied advances plus receipts minus refunds', async () => {
    rowsByTable.facturas = [
      { total_general: 1050000, anticipo_aplicado: 300000, fk_modo_pago: 1, modo_pago: efectivo },
    ];
    rowsByTable.anticipos = [{ monto: '300000', fk_modo_pago: 2, modo_pago: tarjeta }];
    rowsByTable.anticipo_movimientos = [{ monto: 50000, fk_modo_pago: 1, modo_pago: efectivo }];

    const r = await reporteService.getIngresos('2026-03-01', '2026-03-31');

    expect(r.total).toBe(1000000);
    expect(r.cantidadFacturas).toBe(1);
    expect(r.porMetodo).toEqual([
      { metodo: 'Efectivo', total: 700000, cantidad: 1 },
      { metodo: 'Tarjeta', total: 300000, cantidad: 0 },
    ]);
  });

  it('getIngresos filters advances by their own date, skips annulled ones and only takes refunds', async () => {
    await reporteService.getIngresos('2026-03-01', '2026-03-31');

    for (const table of ['anticipos', 'anticipo_movimientos']) {
      const own = calls.filter(c => c.table === table);
      // `fecha` is a date column: plain local days, no UTC conversion.
      expect(own).toContainEqual({ table, method: 'gte', args: ['fecha', '2026-03-01'] });
      expect(own).toContainEqual({ table, method: 'lte', args: ['fecha', '2026-03-31'] });
      expect(own).toContainEqual({ table, method: 'neq', args: ['estado', 'ANULADO'] });
    }
    expect(calls).toContainEqual({ table: 'anticipo_movimientos', method: 'eq', args: ['tipo', 'DEVOLUCION'] });
  });

  it('getTurnos nets applied advances and reports advances by each row own shift', async () => {
    rowsByTable.apertura_cierre_caja = [turno, { ...turno, id_turno: 8 }];
    rowsByTable.facturas = [{ fk_turno: 7, total_general: 1050000, anticipo_aplicado: 300000 }];
    rowsByTable.anticipos = [{ fk_turno: 7, monto: 300000 }];
    rowsByTable.anticipo_movimientos = [{ fk_turno: 8, monto: '50000' }];

    const r = await reporteService.getTurnos('2026-03-01', '2026-03-31');

    expect(r.map(t => [t.id_turno, t.facturado, t.cantidadFacturas, t.anticiposNeto])).toEqual([
      [7, 750000, 1, 300000],
      [8, 0, 0, -50000],
    ]);
    for (const table of ['anticipos', 'anticipo_movimientos']) {
      expect(calls).toContainEqual({ table, method: 'in', args: ['fk_turno', [7, 8]] });
      expect(calls).toContainEqual({ table, method: 'neq', args: ['estado', 'ANULADO'] });
    }
    expect(calls).toContainEqual({ table: 'anticipo_movimientos', method: 'eq', args: ['tipo', 'DEVOLUCION'] });
  });
});

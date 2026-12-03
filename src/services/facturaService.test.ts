import { beforeEach, describe, expect, it, vi } from 'vitest';

// Records the inserts made per table and resolves every other call with the
// canned reference data the service needs to build an invoice.
const inserts: { table: string; payload: Record<string, unknown> }[] = [];
const selects: { table: string; columns: string }[] = [];
const log: string[] = [];
let disponible = 0;

vi.mock('./anticipoService', () => ({
  anticipoService: {
    getSaldoDeFolio: (idFolio: number) => {
      log.push(`saldo:${idFolio}`);
      return Promise.resolve(disponible);
    },
  },
}));
vi.mock('./folioService', () => ({
  folioService: { closeFolio: () => Promise.resolve({}) },
}));

vi.mock('./supabaseClient', () => {
  const refRows: Record<string, unknown[]> = {
    establecimientos: [{ id_establecimiento: 1, estado_establecimiento: 'Activo' }],
    monedas: [{ id_monedas: 1, divisa: 'PYG' }],
    tipo_factura: [{ id_tipo_factura: 1, descripcion: 'Ticket interno' }],
  };
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    builder.select = (columns: string) => {
      selects.push({ table, columns });
      return builder;
    };
    builder.insert = (payload: Record<string, unknown>) => {
      inserts.push({ table, payload });
      return builder;
    };
    for (const m of ['order', 'eq', 'limit']) builder[m] = () => builder;
    builder.single = () =>
      Promise.resolve({
        data: { id_factura: 99, ...inserts[inserts.length - 1]?.payload },
        error: null,
      });
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    builder.then = (resolve: (v: unknown) => void) =>
      resolve({ data: refRows[table] ?? [], error: null });
    return builder;
  };
  const rpc = (fn: string) => {
    log.push(fn);
    return Promise.resolve({ data: 7, error: null });
  };
  return { supabase: { from, rpc } };
});

import { facturaService } from './facturaService';

const lineas = [
  { fk_concepto: 1, descripcion: 'Habitacion', cantidad: 1, precioUnitario: 110000, ivaRate: 10 },
];

function facturaInsertada() {
  return inserts.find((i) => i.table === 'facturas')!.payload;
}

describe('facturaService.crearFactura', () => {
  beforeEach(() => {
    inserts.length = 0;
    selects.length = 0;
  });

  it('keeps the contado payload unchanged when no condition is given', async () => {
    await facturaService.crearFactura({
      fk_cliente: 3,
      fk_modo_pago: 1,
      fk_turno: 5,
      esEfectivo: true,
      efectivo: 150000,
      lineas,
    });
    const p = facturaInsertada();
    expect(p.condicion_venta).toBe(1);
    expect(p.fk_modo_pago).toBe(1);
    expect(p.efectivo).toBe(150000);
    expect(p.vuelto).toBe(40000);
    expect(p).not.toHaveProperty('fecha_vencimiento');
  });

  it('sends a credit invoice without payment method, cash or change', async () => {
    await facturaService.crearFactura({
      fk_cliente: 3,
      fk_modo_pago: null,
      fk_turno: 5,
      esEfectivo: false,
      condicion_venta: 2,
      fecha_vencimiento: '2026-04-10',
      lineas,
    });
    const p = facturaInsertada();
    expect(p.condicion_venta).toBe(2);
    expect(p.fk_modo_pago).toBeNull();
    expect(p.efectivo).toBe(0);
    expect(p.vuelto).toBe(0);
    expect(p.fecha_vencimiento).toBe('2026-04-10');
    expect(p.total_general).toBe(110000);
  });

  it('omits the due date of a credit invoice when none is given', async () => {
    await facturaService.crearFactura({
      fk_cliente: 3,
      fk_modo_pago: 1,
      fk_turno: 5,
      esEfectivo: true,
      condicion_venta: 2,
      lineas,
    });
    const p = facturaInsertada();
    // Credit never carries a payment method even if the caller passed one.
    expect(p.fk_modo_pago).toBeNull();
    expect(p.fecha_vencimiento).toBeNull();
  });

  it('never sends a due date for a contado invoice', async () => {
    await facturaService.crearFactura({
      fk_cliente: 3,
      fk_modo_pago: 1,
      fk_turno: 5,
      esEfectivo: false,
      fecha_vencimiento: '2026-04-10',
      lineas,
    });
    expect(facturaInsertada()).not.toHaveProperty('fecha_vencimiento');
  });
});

describe('facturaService.crearFactura with advances', () => {
  const folio = { fk_cliente: 3, fk_folio: 20, fk_modo_pago: 1, fk_turno: 5, lineas };

  beforeEach(() => {
    inserts.length = 0;
    log.length = 0;
    disponible = 0;
  });

  it('applies the advances and charges cash only for the balance', async () => {
    disponible = 30000;
    await facturaService.crearFactura({ ...folio, esEfectivo: true, efectivo: 100000, anticipoEsperado: 30000 });
    const p = facturaInsertada();
    expect(p.anticipo_aplicado).toBe(30000);
    expect(p.total_general).toBe(110000);
    expect(p.efectivo).toBe(100000);
    expect(p.vuelto).toBe(20000);
    expect(log).toEqual(['saldo:20', 'next_nro_secuencial']);
  });

  it('records the balance as the amount of a non-cash payment', async () => {
    disponible = 30000;
    await facturaService.crearFactura({ ...folio, esEfectivo: false });
    expect(facturaInsertada().efectivo).toBe(80000);
  });

  it('applies at most the total, with no cash and keeping the payment method', async () => {
    disponible = 500000;
    await facturaService.crearFactura({ ...folio, esEfectivo: false, anticipoEsperado: 110000 });
    const p = facturaInsertada();
    expect(p.anticipo_aplicado).toBe(110000);
    expect(p.efectivo).toBe(0);
    expect(p.vuelto).toBe(0);
    expect(p.condicion_venta).toBe(1);
    expect(p.fk_modo_pago).toBe(1);
  });

  it('applies the advances to a credit invoice', async () => {
    disponible = 30000;
    await facturaService.crearFactura({ ...folio, esEfectivo: false, condicion_venta: 2 });
    expect(facturaInsertada().anticipo_aplicado).toBe(30000);
  });

  it('fails before reserving a number when the advances changed', async () => {
    disponible = 10000;
    await expect(
      facturaService.crearFactura({ ...folio, esEfectivo: false, anticipoEsperado: 30000 }),
    ).rejects.toThrow('Los anticipos cambiaron; actualice e intente de nuevo.');
    expect(log).toEqual(['saldo:20']);
    expect(inserts).toHaveLength(0);
  });

  it('does not read advances for a direct invoice', async () => {
    disponible = 30000;
    await facturaService.crearFactura({ ...folio, fk_folio: null, esEfectivo: false });
    expect(facturaInsertada()).not.toHaveProperty('anticipo_aplicado');
    expect(log).toEqual(['next_nro_secuencial']);
  });
});

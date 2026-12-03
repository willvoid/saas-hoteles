import { describe, expect, it } from 'vitest';
import {
  calcularAplicacion,
  calcularResumen,
  enLotes,
  esErrorAnticiposCambiaron,
  estadoRecibo,
  netoRecibido,
  puedeAnularRecibo,
  resumirFolios,
  saldoDeFolio,
  sumarSaldos,
  totalCargos,
  validarAnticipoForm,
  modoPagoPorDefecto,
  puedeDevolverRecibo,
  validarCancelacionForm,
  validarDevolucionForm,
  MENSAJE_ANTICIPOS_CAMBIARON,
} from './anticipos';

describe('calcularAplicacion', () => {
  it('applies the whole available amount when it is below the total', () => {
    expect(calcularAplicacion(1050000, 300000)).toEqual({ aplicado: 300000, aCobrar: 750000, cubierto: false });
  });

  it('applies only the total when the advances exceed it', () => {
    expect(calcularAplicacion(100000, 150000)).toEqual({ aplicado: 100000, aCobrar: 0, cubierto: true });
  });

  it('applies nothing without advances, even for a zero total', () => {
    expect(calcularAplicacion(100000, 0)).toEqual({ aplicado: 0, aCobrar: 100000, cubierto: false });
    expect(calcularAplicacion(0, 0)).toEqual({ aplicado: 0, aCobrar: 0, cubierto: false });
  });

  it('never applies a negative amount', () => {
    expect(calcularAplicacion(100000, -5).aplicado).toBe(0);
  });
});

describe('sumarSaldos', () => {
  it('adds the balances, accepting numeric strings and no rows', () => {
    expect(sumarSaldos([{ saldo: 100000 }, { saldo: '50000' as unknown as number }])).toBe(150000);
    expect(sumarSaldos([])).toBe(0);
  });
});

describe('esErrorAnticiposCambiaron', () => {
  it('recognises the stale amount message only', () => {
    expect(esErrorAnticiposCambiaron({ message: MENSAJE_ANTICIPOS_CAMBIARON })).toBe(true);
    expect(esErrorAnticiposCambiaron(new Error('otro'))).toBe(false);
    expect(esErrorAnticiposCambiaron(null)).toBe(false);
  });
});

const recibo = (monto: number, saldo: number, extra: Record<string, unknown> = {}) => ({
  monto,
  saldo,
  estado: 'REGISTRADO',
  movimientos: [],
  ...extra,
});

describe('totalCargos', () => {
  it('adds quantity by unit price of the charges the invoice would take', () => {
    expect(
      totalCargos([
        { cantidad: 2, monto_unitario: 500000, estado: 'ACTIVO' },
        { cantidad: '1' as unknown as number, monto_unitario: 50000, estado: 'ACTIVO' },
        { cantidad: 1, monto_unitario: 999, estado: 'INACTIVO' },
        { cantidad: 1, monto_unitario: 999, estado: null },
      ]),
    ).toBe(1050000);
    expect(totalCargos([])).toBe(0);
  });
});

describe('netoRecibido', () => {
  it('subtracts refunds and retentions, keeping what was applied', () => {
    const movimientos = [
      { tipo: 'APLICACION', monto: 100, estado: 'REGISTRADO' },
      { tipo: 'DEVOLUCION', monto: 50, estado: 'REGISTRADO' },
      { tipo: 'RETENCION', monto: 30, estado: 'REGISTRADO' },
      { tipo: 'DEVOLUCION', monto: 10, estado: 'ANULADO' },
    ];
    expect(netoRecibido(recibo(300, 120, { movimientos }))).toBe(220);
    expect(netoRecibido(recibo(300, 0, { estado: 'ANULADO' }))).toBe(0);
  });
});

describe('calcularResumen', () => {
  const folio = (monto: number, facturas: { estado: string }[] = []) => ({
    cargos_folio: [{ cantidad: 1, monto_unitario: monto, estado: 'ACTIVO' }],
    facturas,
  });

  it('uses the folio charges as total', () => {
    expect(calcularResumen([folio(700), folio(300)], [recibo(400, 400)], 5000)).toEqual({
      total: 1000, pagado: 400, saldo: 600, aFavor: 0, esEstimado: false, facturado: false,
    });
  });

  it('uses the reservation estimate while there is no folio', () => {
    expect(calcularResumen([], [], 900)).toEqual({
      total: 900, pagado: 0, saldo: 900, aFavor: 0, esEstimado: true, facturado: false,
    });
  });

  it('reports the excess instead of a negative balance', () => {
    expect(calcularResumen([folio(100)], [recibo(150, 150)], 0)).toMatchObject({ saldo: 0, aFavor: 50 });
  });

  it('flags a reservation with an issued invoice', () => {
    expect(calcularResumen([folio(100, [{ estado: 'EMITIDA' }])], [], 0).facturado).toBe(true);
    expect(calcularResumen([folio(100, [{ estado: 'ANULADA' }])], [], 0).facturado).toBe(false);
  });
});

describe('estadoRecibo', () => {
  it('labels each situation of a receipt', () => {
    expect(estadoRecibo(recibo(100, 100))).toBe('Disponible');
    expect(estadoRecibo(recibo(100, 40))).toBe('Parcialmente usado');
    expect(estadoRecibo(recibo(100, 0))).toBe('Usado');
    expect(estadoRecibo(recibo(100, 0, { estado: 'ANULADO' }))).toBe('Anulado');
  });
});

describe('puedeAnularRecibo', () => {
  it('allows only admin or gerente on an untouched receipt', () => {
    expect(puedeAnularRecibo(recibo(100, 100), 'admin')).toBe(true);
    expect(puedeAnularRecibo(recibo(100, 100), 'gerente')).toBe(true);
    expect(puedeAnularRecibo(recibo(100, 100), 'recepcionista')).toBe(false);
    expect(puedeAnularRecibo(recibo(100, 40), 'admin')).toBe(false);
    expect(puedeAnularRecibo(recibo(100, 100, { estado: 'ANULADO' }), 'admin')).toBe(false);
  });
});

describe('validarAnticipoForm', () => {
  it('requires a positive amount and a payment method', () => {
    expect(validarAnticipoForm({ monto: '', fk_modo_pago: '' })).toEqual({
      monto: 'Ingresá un monto mayor a cero.',
      fk_modo_pago: 'Elegí un modo de pago.',
    });
    expect(validarAnticipoForm({ monto: '0', fk_modo_pago: 1 }).monto).toBeDefined();
    expect(validarAnticipoForm({ monto: '1000', fk_modo_pago: 1 })).toEqual({});
  });
});

describe('folio list balances', () => {
  it('groups the available balance and invoice state per folio', () => {
    const resumen = resumirFolios([
      {
        id_folio: 1,
        facturas: [],
        reserva: { anticipos: [{ saldo: 200, estado: 'REGISTRADO' }, { saldo: 100, estado: 'REGISTRADO' }] },
      },
      { id_folio: 2, facturas: [{ estado: 'EMITIDA' }], reserva: null },
    ]);
    expect(resumen).toEqual({
      1: { disponible: 300, facturado: false },
      2: { disponible: 0, facturado: true },
    });
  });

  it('never shows a negative balance', () => {
    expect(saldoDeFolio(1000, 300)).toBe(700);
    expect(saldoDeFolio(100, 300)).toBe(0);
    expect(saldoDeFolio(null, 0)).toBe(0);
  });

  it('splits ids into batches without duplicates', () => {
    expect(enLotes([1, 2, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(enLotes([], 2)).toEqual([]);
  });
});

describe('puedeDevolverRecibo', () => {
  it('allows only admin or gerente while the receipt has balance', () => {
    expect(puedeDevolverRecibo(recibo(100, 100), 'admin')).toBe(true);
    expect(puedeDevolverRecibo(recibo(100, 40), 'gerente')).toBe(true);
    expect(puedeDevolverRecibo(recibo(100, 40), 'recepcionista')).toBe(false);
    expect(puedeDevolverRecibo(recibo(100, 0), 'admin')).toBe(false);
    expect(puedeDevolverRecibo(recibo(100, 100, { estado: 'ANULADO' }), 'admin')).toBe(false);
  });
});

describe('validarDevolucionForm', () => {
  const valores = { monto: '500', fk_modo_pago: 1 as const, motivo: 'excedente' };

  it('requires amount, payment method and reason', () => {
    expect(validarDevolucionForm({ monto: '', fk_modo_pago: '', motivo: '  ' }, 1000)).toEqual({
      monto: 'Ingresá un monto mayor a cero.',
      fk_modo_pago: 'Elegí un modo de pago.',
      motivo: 'Indicá el motivo.',
    });
  });

  it('accepts up to the available balance and no more', () => {
    expect(validarDevolucionForm(valores, 500)).toEqual({});
    expect(validarDevolucionForm(valores, 499).monto).toBe('El monto supera el saldo disponible del recibo.');
  });
});

describe('validarCancelacionForm', () => {
  it('requires an action and a reason', () => {
    expect(validarCancelacionForm({ accion: '', fk_modo_pago: '', motivo: '' })).toEqual({
      accion: 'Elegí qué hacer con los pagos.',
      motivo: 'Indicá el motivo.',
    });
  });

  it('requires a payment method only to refund', () => {
    expect(validarCancelacionForm({ accion: 'RETENER', fk_modo_pago: '', motivo: 'no show' })).toEqual({});
    expect(validarCancelacionForm({ accion: 'DEVOLVER', fk_modo_pago: '', motivo: 'viaje' })).toEqual({
      fk_modo_pago: 'Elegí un modo de pago.',
    });
  });
});

describe('modoPagoPorDefecto', () => {
  const modos = [{ id_modo_pago: 1, descripcion: 'Tarjeta' }, { id_modo_pago: 2, descripcion: 'Efectivo' }];

  it('offers cash, then the first method, then nothing', () => {
    expect(modoPagoPorDefecto(modos)).toBe(2);
    expect(modoPagoPorDefecto(modos.slice(0, 1))).toBe(1);
    expect(modoPagoPorDefecto([])).toBe('');
  });
});

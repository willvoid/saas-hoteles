import { describe, expect, it } from 'vitest';
import { calcularAplicacion, esErrorAnticiposCambiaron, sumarSaldos, MENSAJE_ANTICIPOS_CAMBIARON } from './anticipos';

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

import { describe, expect, it } from 'vitest';
import { MENSAJE_SUSCRIPCION_VENCIDA, esErrorSuscripcionVencida } from './subscriptionError';

describe('esErrorSuscripcionVencida', () => {
  it('detects the restrictive *_vigente_insert policy violation', () => {
    expect(
      esErrorSuscripcionVencida({
        code: '42501',
        message: 'new row violates row-level security policy "reservas_vigente_insert" for table "reservas"',
      }),
    ).toBe(true);
  });

  it('detects the *_vigente_update policy violation', () => {
    expect(
      esErrorSuscripcionVencida({
        code: '42501',
        message: 'new row violates row-level security policy "folios_vigente_update" for table "folios"',
      }),
    ).toBe(true);
  });

  it('detects the exception raised by definer functions', () => {
    expect(esErrorSuscripcionVencida({ code: '42501', message: 'La suscripcion del hotel no esta vigente.' })).toBe(true);
  });

  it('ignores other RLS violations', () => {
    expect(
      esErrorSuscripcionVencida({
        code: '42501',
        message: 'new row violates row-level security policy "reservas_insert" for table "reservas"',
      }),
    ).toBe(false);
  });

  it('ignores other error codes and empty input', () => {
    expect(esErrorSuscripcionVencida({ code: '23505', message: 'reservas_vigente_insert' })).toBe(false);
    expect(esErrorSuscripcionVencida(null)).toBe(false);
    expect(esErrorSuscripcionVencida({})).toBe(false);
  });

  it('exposes a neutral Spanish message', () => {
    expect(MENSAJE_SUSCRIPCION_VENCIDA).toMatch(/suscripción/);
    expect(MENSAJE_SUSCRIPCION_VENCIDA).not.toMatch(/tenés|podés|contactá|renová/i);
  });
});

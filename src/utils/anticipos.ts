// Pure rules for advance payments. The database recomputes the applied amount
// and rejects a stale one; these helpers mirror its rule for the UI.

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

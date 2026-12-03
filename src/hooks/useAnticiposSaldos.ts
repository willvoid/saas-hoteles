import { useEffect, useState } from 'react';
import { anticipoService } from '../services/anticipoService';
import { mensajeDeError } from '../utils/facturaCredito';
import type { SaldoFolioInfo } from '../utils/anticipos';

interface Estado {
  clave: string;
  saldos: Record<number, SaldoFolioInfo>;
  error: string | null;
}

/**
 * Advance balances of a folio list. A folio missing from `saldos` is still
 * loading or failed: never show it as unpaid.
 */
export function useAnticiposSaldos(ids: number[]) {
  const clave = ids.join(',');
  const [estado, setEstado] = useState<Estado | null>(null);

  useEffect(() => {
    if (!clave) return;
    let cancelled = false;
    anticipoService
      .getResumenFolios(clave.split(',').map(Number))
      .then((saldos) => {
        if (!cancelled) setEstado({ clave, saldos, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setEstado({ clave, saldos: {}, error: mensajeDeError(err, 'No se pudieron cargar los anticipos.') });
      });
    return () => {
      cancelled = true;
    };
  }, [clave]);

  const actual = estado?.clave === clave ? estado : null;
  return { saldos: actual?.saldos ?? {}, error: actual?.error ?? null };
}

import { useCallback, useEffect, useState } from 'react';
import { anticipoService } from '../services/anticipoService';
import { mensajeDeError } from '../utils/facturaCredito';

interface Estado {
  intento: number;
  id: number;
  saldo: number | null;
  error: string | null;
}

/**
 * Unused advances of a reservation. `saldo` stays null while loading or after a
 * failed read: unknown must never be treated as zero.
 */
export function useAnticiposSaldoReserva(fk_reserva: number) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [intento, setIntento] = useState(0);

  const reintentar = useCallback(() => setIntento((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    anticipoService
      .getSaldoReserva(fk_reserva)
      .then((saldo) => {
        if (!cancelled) setEstado({ intento, id: fk_reserva, saldo, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const error = mensajeDeError(err, 'No se pudieron verificar los pagos anticipados.');
        setEstado({ intento, id: fk_reserva, saldo: null, error });
      });
    return () => {
      cancelled = true;
    };
  }, [fk_reserva, intento]);

  const actual = estado?.id === fk_reserva && estado.intento === intento ? estado : null;

  return { saldo: actual?.saldo ?? null, error: actual?.error ?? null, reintentar };
}

import { useCallback, useEffect, useState } from 'react';
import { anticipoService } from '../services/anticipoService';
import { mensajeDeError } from '../utils/facturaCredito';
import type { FolioDeReserva, ReciboConDetalle } from '../types/anticipo';

interface Datos {
  id: number;
  recibos: ReciboConDetalle[];
  folios: FolioDeReserva[];
  error: string | null;
}

/**
 * Receipts and folios of a reservation. Results are tagged with the reservation
 * they belong to, and `version` reloads them when the folio changes.
 */
export function useAnticipos(fk_reserva: number, version?: string | number) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [recarga, setRecarga] = useState(0);

  const recargar = useCallback(() => setRecarga((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([anticipoService.getRecibos(fk_reserva), anticipoService.getFoliosDeReserva(fk_reserva)])
      .then(([recibos, folios]) => {
        if (!cancelled) setDatos({ id: fk_reserva, recibos, folios, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const error = mensajeDeError(err, 'No se pudieron cargar los anticipos.');
        setDatos({ id: fk_reserva, recibos: [], folios: [], error });
      });
    return () => {
      cancelled = true;
    };
  }, [fk_reserva, version, recarga]);

  const actual = datos?.id === fk_reserva ? datos : null;

  return {
    recibos: actual?.recibos ?? [],
    folios: actual?.folios ?? [],
    cargando: !actual,
    error: actual?.error ?? null,
    recargar,
  };
}

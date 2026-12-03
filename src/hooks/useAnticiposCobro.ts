import { useEffect, useState } from 'react';
import { cajaService } from '../services/cajaService';
import { facturaService } from '../services/facturaService';
import { mensajeDeError } from '../utils/facturaCredito';

interface ModoPago {
  id_modo_pago: number;
  descripcion: string | null;
}

interface DatosCobro {
  cargando: boolean;
  error: string | null;
  /** The user's own open shift, or null when there is none. */
  idTurno: number | null;
  modosPago: ModoPago[];
}

/** What is needed to take money: own open shift and payment methods. */
export function useAnticiposCobro(idUsuario: number): DatosCobro {
  const [datos, setDatos] = useState<DatosCobro>({ cargando: true, error: null, idTurno: null, modosPago: [] });

  useEffect(() => {
    let cancelled = false;
    Promise.all([cajaService.getTurnoActivo(idUsuario), facturaService.getReferencias()])
      .then(([turno, refs]) => {
        if (cancelled) return;
        setDatos({
          cargando: false,
          error: null,
          idTurno: turno?.id_turno ?? null,
          modosPago: refs.modosPago.map((m): ModoPago => ({
            id_modo_pago: Number(m.id_modo_pago),
            descripcion: m.descripcion ?? null,
          })),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const error = mensajeDeError(err, 'No se pudo cargar el turno de caja.');
        setDatos({ cargando: false, error, idTurno: null, modosPago: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [idUsuario]);

  return datos;
}

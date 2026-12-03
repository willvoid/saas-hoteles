import { useCallback, useEffect, useState } from 'react';
import { anticipoService } from '../services/anticipoService';
import { mensajeDeError } from '../utils/facturaCredito';

interface AnticiposFacturaState {
  /** Available advances of the folio's reservation; 0 without a folio. */
  disponible: number;
  cargando: boolean;
  error: string | null;
  /** Unused advances of the client picked for a direct sale (warning only). */
  pendienteCliente: number;
  recargar: () => void;
}

/**
 * Advances relevant to the invoice form: the balance of the folio being billed,
 * or the client's unused advances on a direct sale. Results are tagged with the
 * id they belong to, so a previous folio or client never shows through.
 */
export function useAnticiposFactura(
  folio: number | null,
  clienteDirecto: number | null,
): AnticiposFacturaState {
  const [delFolio, setDelFolio] = useState<{ id: number; saldo: number; error: string | null } | null>(null);
  const [delCliente, setDelCliente] = useState<{ id: number; saldo: number } | null>(null);
  const [recarga, setRecarga] = useState(0);

  const recargar = useCallback(() => setRecarga((n) => n + 1), []);

  useEffect(() => {
    if (!folio) return;
    let cancelled = false;
    anticipoService
      .getSaldoDeFolio(folio)
      .then((saldo) => {
        if (!cancelled) setDelFolio({ id: folio, saldo, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDelFolio({ id: folio, saldo: 0, error: mensajeDeError(err, 'No se pudieron cargar los anticipos.') });
        }
      });
    return () => {
      cancelled = true;
      // Clearing or reloading the folio drops the previous balance.
      setDelFolio(null);
    };
  }, [folio, recarga]);

  useEffect(() => {
    if (!clienteDirecto) return;
    let cancelled = false;
    anticipoService
      .getSaldoCliente(clienteDirecto)
      .then((saldo) => {
        if (!cancelled) setDelCliente({ id: clienteDirecto, saldo });
      })
      .catch(() => {
        // Only an informative warning: a failed read must not block the sale.
        if (!cancelled) setDelCliente(null);
      });
    return () => {
      cancelled = true;
    };
  }, [clienteDirecto]);

  const actual = folio && delFolio?.id === folio ? delFolio : null;

  return {
    disponible: actual?.saldo ?? 0,
    cargando: !!folio && !actual,
    error: actual?.error ?? null,
    pendienteCliente: clienteDirecto && delCliente?.id === clienteDirecto ? delCliente.saldo : 0,
    recargar,
  };
}

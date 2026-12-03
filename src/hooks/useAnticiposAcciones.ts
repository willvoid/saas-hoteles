import { useRef, useState } from 'react';
import { anticipoService } from '../services/anticipoService';
import { validarAnticipoForm } from '../utils/anticipos';
import type { AnticipoFormValores } from '../utils/anticipos';
import { mensajeDeError } from '../utils/facturaCredito';
import { parseMonto } from '../utils/finanzasForm';
import type { Anticipo } from '../types/anticipo';

/** One request at a time: state updates are async, so a ref guards re-entry. */
function useEnvioUnico() {
  const enCurso = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enviar = async (accion: () => Promise<void>, fallback: string) => {
    if (enCurso.current) return;
    enCurso.current = true;
    setSaving(true);
    setError(null);
    try {
      await accion();
    } catch (err: unknown) {
      // Database refusals (invoiced, closed shift or month) shown verbatim.
      setError(mensajeDeError(err, fallback));
    } finally {
      enCurso.current = false;
      setSaving(false);
    }
  };

  return { enCurso, saving, error, setError, enviar };
}

export function useRegistrarAnticipo(idReserva: number, onSaved: (anticipo: Anticipo) => void) {
  const { enCurso, saving, error, enviar } = useEnvioUnico();
  const [errores, setErrores] = useState<ReturnType<typeof validarAnticipoForm>>({});

  const registrar = async (valores: AnticipoFormValores, idTurno: number, observacion: string) => {
    if (enCurso.current) return;
    const encontrados = validarAnticipoForm(valores);
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    await enviar(async () => {
      onSaved(
        await anticipoService.registrarAnticipo({
          fk_reserva: idReserva,
          monto: parseMonto(valores.monto),
          fk_modo_pago: Number(valores.fk_modo_pago),
          fk_turno: idTurno,
          observacion: observacion.trim() || null,
        }),
      );
    }, 'No se pudo registrar el pago.');
  };

  return { registrar, errores, error, saving, ocupado: () => enCurso.current };
}

export function useAnularAnticipo(onAnulado: () => void) {
  const { enCurso, saving, error, setError, enviar } = useEnvioUnico();

  const anular = async (id: number, motivo: string) => {
    if (!motivo.trim()) {
      setError('Indique el motivo de la anulación.');
      return;
    }
    await enviar(async () => {
      await anticipoService.anularAnticipo(id, motivo.trim());
      onAnulado();
    }, 'No se pudo anular el recibo.');
  };

  return { anular, error, saving, limpiarError: () => setError(null), ocupado: () => enCurso.current };
}

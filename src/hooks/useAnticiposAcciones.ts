import { useRef, useState } from 'react';
import { anticipoService } from '../services/anticipoService';
import { validarAnticipoForm, validarCancelacionForm, validarDevolucionForm } from '../utils/anticipos';
import type { AnticipoFormValores, CancelacionFormValores, DevolucionFormValores } from '../utils/anticipos';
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

export function useDevolverAnticipo(idAnticipo: number, saldo: number, onDevuelto: () => void) {
  const { enCurso, saving, error, enviar } = useEnvioUnico();
  const [errores, setErrores] = useState<ReturnType<typeof validarDevolucionForm>>({});

  const devolver = async (valores: DevolucionFormValores, idTurno: number) => {
    if (enCurso.current) return;
    const encontrados = validarDevolucionForm(valores, saldo);
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    await enviar(async () => {
      await anticipoService.devolverAnticipo({
        id: idAnticipo,
        monto: parseMonto(valores.monto),
        fk_modo_pago: Number(valores.fk_modo_pago),
        fk_turno: idTurno,
        motivo: valores.motivo.trim(),
      });
      onDevuelto();
    }, 'No se pudo registrar la devolución.');
  };

  return { devolver, errores, error, saving, ocupado: () => enCurso.current };
}

export function useCancelarConAnticipos(idReserva: number, onCancelada: () => void) {
  const { enCurso, saving, error, enviar } = useEnvioUnico();
  const [errores, setErrores] = useState<ReturnType<typeof validarCancelacionForm>>({});

  const cancelar = async (valores: CancelacionFormValores, idTurno: number | null) => {
    if (enCurso.current) return;
    const encontrados = validarCancelacionForm(valores);
    setErrores(encontrados);
    const { accion } = valores;
    if (!accion || Object.keys(encontrados).length > 0) return;
    const devuelve = accion === 'DEVOLVER';
    if (devuelve && idTurno === null) return;
    await enviar(async () => {
      await anticipoService.cancelarReservaConAnticipos({
        fk_reserva: idReserva,
        accion,
        motivo: valores.motivo.trim(),
        fk_modo_pago: devuelve ? Number(valores.fk_modo_pago) : null,
        fk_turno: devuelve ? idTurno : null,
      });
      onCancelada();
    }, 'No se pudo cancelar la reserva.');
  };

  return { cancelar, errores, error, saving, ocupado: () => enCurso.current };
}

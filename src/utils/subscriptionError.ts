// Detects the "subscription expired" write block enforced by the database.
//
// Migration 0014 adds restrictive `<table>_vigente_{insert,update,delete}`
// policies backed by fn_suscripcion_vigente(), and some definer functions
// raise 'La suscripcion del hotel no esta vigente.' with the same errcode.
// Both surface as SQLSTATE 42501, which is shared with ordinary permission
// errors, so the policy name or message is what tells them apart.

export const MENSAJE_SUSCRIPCION_VENCIDA =
  'La suscripción del hotel está vencida, por lo que no es posible guardar cambios. ' +
  'Puede seguir consultando la información. Para renovar el plan, comuníquese con el administrador.';

const POLITICA_VIGENTE = /_vigente_(insert|update|delete)\b/;
const EXCEPCION_VIGENTE = /suscripci[oó]n del hotel no est[aá] vigente/i;

export function esErrorSuscripcionVencida(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (error?.code !== '42501') return false;
  const mensaje = error.message ?? '';
  return POLITICA_VIGENTE.test(mensaje) || EXCEPCION_VIGENTE.test(mensaje);
}

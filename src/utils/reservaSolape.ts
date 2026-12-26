// SQLSTATE raised by the double booking guard of the database (migration 0034).
const SQLSTATE_SOLAPE = '23P01';

export const MENSAJE_HABITACION_OCUPADA =
  'La habitación ya está reservada en esas fechas. Elige otra habitación u otras fechas.';

/** Turns the double booking rejection into a readable error; any other error is
 *  returned untouched. */
export function traducirErrorReserva<E>(error: E): E | Error {
  const { code } = (error ?? {}) as { code?: unknown };
  return code === SQLSTATE_SOLAPE ? new Error(MENSAJE_HABITACION_OCUPADA) : error;
}

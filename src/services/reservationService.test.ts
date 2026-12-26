import { beforeEach, describe, expect, it, vi } from 'vitest';

let result: { data: unknown; error: { code: string; message: string } | null } = { data: null, error: null };

vi.mock('./supabaseClient', () => {
  const from = () => {
    const builder: Record<string, unknown> = {};
    for (const m of ['insert', 'update', 'select', 'eq', 'single']) builder[m] = () => builder;
    builder.then = (resolve: (v: unknown) => void) => resolve(result);
    return builder;
  };
  return { supabase: { from } };
});

import { ReservationService } from './reservationService';
import { MENSAJE_HABITACION_OCUPADA } from '../utils/reservaSolape';

const detalle = {
  fk_reserva: 1, fk_habitacion: 2, fk_tarifa: 3, cantidad_adultos: 1, cantidad_ninos: 0,
  precio_unitario: 1000, subtotal: 1000,
};

// Every staff write that the database guard (0034) can reject.
const writes: [string, () => Promise<unknown>][] = [
  ['adding a room', () => ReservationService.createDetalleReserva(detalle)],
  ['changing a room', () => ReservationService.updateDetalleReserva(9, { fk_habitacion: 4 })],
  ['editing the dates', () => ReservationService.updateReservation(1, { fecha_salida: '2026-03-05' })],
  ['changing the estado', () => ReservationService.changeEstado(1, 'Pendiente', 'Confirmada')],
];

describe.each(writes)('ReservationService when %s', (_name, write) => {
  beforeEach(() => {
    result = { data: null, error: null };
  });

  it('explains a double booking', async () => {
    result = { data: null, error: { code: '23P01', message: 'La habitación ya está reservada en esas fechas.' } };
    await expect(write()).rejects.toThrow(MENSAJE_HABITACION_OCUPADA);
  });

  it('keeps any other database error as it is', async () => {
    result = { data: null, error: { code: '42501', message: 'permission denied' } };
    await expect(write()).rejects.toMatchObject({ code: '42501', message: 'permission denied' });
  });
});

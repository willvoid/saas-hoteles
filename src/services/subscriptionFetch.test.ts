import { describe, expect, it, vi } from 'vitest';
import { MENSAJE_SUSCRIPCION_VENCIDA } from '../utils/subscriptionError';
import { crearFetchConSuscripcion } from './subscriptionFetch';

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const rlsBody = {
  code: '42501',
  details: null,
  hint: null,
  message: 'new row violates row-level security policy "reservas_vigente_insert" for table "reservas"',
};

describe('crearFetchConSuscripcion', () => {
  it('rewrites the message of an expired-subscription error and keeps status and code', async () => {
    const base = vi.fn().mockResolvedValue(jsonResponse(rlsBody, 403));
    const res = await crearFetchConSuscripcion(base)('https://x.supabase.co/rest/v1/reservas');

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('42501');
    expect(body.message).toBe(MENSAJE_SUSCRIPCION_VENCIDA);
  });

  it('passes other errors through untouched', async () => {
    const original = jsonResponse({ code: '23505', message: 'duplicate key' }, 409);
    const base = vi.fn().mockResolvedValue(original);
    const res = await crearFetchConSuscripcion(base)('https://x.supabase.co/rest/v1/reservas');

    expect(res).toBe(original);
    expect((await res.json()).message).toBe('duplicate key');
  });

  it('passes successful responses through untouched', async () => {
    const original = jsonResponse([{ id: 1 }], 200);
    const base = vi.fn().mockResolvedValue(original);
    const res = await crearFetchConSuscripcion(base)('https://x.supabase.co/rest/v1/reservas');

    expect(res).toBe(original);
  });

  it('passes non-JSON error bodies through untouched', async () => {
    const original = new Response('Bad gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } });
    const base = vi.fn().mockResolvedValue(original);
    const res = await crearFetchConSuscripcion(base)('https://x.supabase.co/rest/v1/reservas');

    expect(res).toBe(original);
    expect(await res.text()).toBe('Bad gateway');
  });
});

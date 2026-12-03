import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: { message: string } | null };

// Each query consumes the next queued result, in call order.
let results: Result[] = [];

vi.mock('./supabaseClient', () => {
  const from = () => {
    const builder: Record<string, unknown> = {};
    for (const m of ['select', 'update', 'eq', 'single', 'maybeSingle']) {
      builder[m] = () => builder;
    }
    builder.then = (resolve: (v: unknown) => void) => resolve(results.shift());
    return builder;
  };
  return { supabase: { from } };
});

import { folioService } from './folioService';

describe('folioService.closeFolio', () => {
  beforeEach(() => {
    results = [];
  });

  it('returns the folio it closed', async () => {
    results = [{ data: { id_folio: 7, estado: 'cerrado' }, error: null }];
    await expect(folioService.closeFolio(7)).resolves.toMatchObject({ id_folio: 7 });
  });

  it('succeeds when the folio was already closed and the update matches no row', async () => {
    results = [
      { data: null, error: null },
      { data: { id_folio: 7, estado: 'cerrado' }, error: null },
    ];
    await expect(folioService.closeFolio(7)).resolves.toMatchObject({ estado: 'cerrado' });
  });

  it('fails when no row was updated and the folio is still open', async () => {
    results = [
      { data: null, error: null },
      { data: { id_folio: 7, estado: 'abierto' }, error: null },
    ];
    await expect(folioService.closeFolio(7)).rejects.toThrow('No se pudo cerrar el folio.');
  });

  it('propagates the database error', async () => {
    results = [{ data: null, error: { message: 'boom' } }];
    await expect(folioService.closeFolio(7)).rejects.toMatchObject({ message: 'boom' });
  });
});

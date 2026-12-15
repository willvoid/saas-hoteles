import { MENSAJE_SUSCRIPCION_VENCIDA, esErrorSuscripcionVencida } from '../utils/subscriptionError';

// Wraps the fetch used by the Supabase client so an expired-subscription error
// reaches every service with a user-facing message instead of the raw RLS text.
// Status, headers and the error code are kept, so callers that branch on
// `error.code` keep working; any other response is returned as is.
export function crearFetchConSuscripcion(base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const res = await base(input, init);
    if (res.ok || !res.headers.get('content-type')?.includes('json')) return res;

    let body: unknown;
    try {
      body = await res.clone().json();
    } catch {
      return res;
    }

    const error = body as { code?: string | null; message?: string | null } | null;
    if (!error || typeof error !== 'object' || !esErrorSuscripcionVencida(error)) return res;

    return new Response(JSON.stringify({ ...error, message: MENSAJE_SUSCRIPCION_VENCIDA }), {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}

// Builds a wa.me link from a raw phone value. Returns null when there is no
// usable number, so callers can hide the WhatsApp button instead of rendering
// a broken link.
export function buildWhatsAppUrl(rawNumber: string | undefined, message?: string): string | null {
  const digits = (rawNumber ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

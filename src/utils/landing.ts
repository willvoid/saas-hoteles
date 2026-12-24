// Builds a wa.me link from a raw phone value. Returns null when there is no
// usable number, so callers can hide the WhatsApp button instead of rendering
// a broken link.
export function buildWhatsAppUrl(rawNumber: string | undefined, message?: string): string | null {
  const digits = (rawNumber ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

interface FolioInput {
  nights: number;
  rate: number;
  charges: { amount: number }[];
}

// Total of the sample folio shown on the landing: lodging plus charges.
export function folioTotal({ nights, rate, charges }: FolioInput): number {
  return charges.reduce((sum, charge) => sum + charge.amount, nights * rate);
}

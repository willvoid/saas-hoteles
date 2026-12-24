import { describe, it, expect } from 'vitest';
import { buildWhatsAppUrl, folioTotal } from './landing';

describe('buildWhatsAppUrl', () => {
  it('returns null when the number is missing or blank', () => {
    expect(buildWhatsAppUrl(undefined)).toBeNull();
    expect(buildWhatsAppUrl('')).toBeNull();
    expect(buildWhatsAppUrl('   ')).toBeNull();
  });

  it('returns null when the value has no digits', () => {
    expect(buildWhatsAppUrl('abc')).toBeNull();
  });

  it('keeps only digits', () => {
    expect(buildWhatsAppUrl('+595 981-123 456')).toBe('https://wa.me/595981123456');
  });

  it('adds an encoded prefilled message when given', () => {
    expect(buildWhatsAppUrl('595981123456', 'Hola, quiero info')).toBe(
      'https://wa.me/595981123456?text=Hola%2C%20quiero%20info',
    );
  });
});

describe('folioTotal', () => {
  it('adds the nights and every charge', () => {
    expect(folioTotal({ nights: 3, rate: 280000, charges: [{ amount: 45000 }, { amount: 30000 }] })).toBe(915000);
  });

  it('is only the lodging when there are no charges', () => {
    expect(folioTotal({ nights: 2, rate: 350000, charges: [] })).toBe(700000);
  });
});

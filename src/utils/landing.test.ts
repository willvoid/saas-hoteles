import { describe, it, expect } from 'vitest';
import { buildWhatsAppUrl } from './landing';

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

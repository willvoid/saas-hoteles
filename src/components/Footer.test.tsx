import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Footer from './Footer';

const render = (hotelName?: string | null) => renderToStaticMarkup(createElement(Footer, { hotelName }));

describe('Footer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the current hotel name and the developer credit', () => {
    const html = render('Posada del Lago');
    expect(html).toContain('Posada del Lago');
    expect(html).toContain('Desarrollado por AI WS WA');
  });

  it('omits the name when it is not available', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2031-06-15T12:00:00'));
    for (const hotelName of [undefined, null, '   ']) {
      expect(render(hotelName)).toContain('© Copyright 2031. Todos los Derechos Reservados');
    }
  });
});

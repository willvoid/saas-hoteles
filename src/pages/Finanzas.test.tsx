import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// There is no DOM here: the PDF buttons hand their handlers to the test instead.
const { downloads, buttons } = vi.hoisted(() => ({
  downloads: [] as { hotelName?: string | null; fileName: string }[],
  buttons: [] as (() => void)[],
}));

// The document is built by the util and saved by the report.
vi.mock('../utils/reporteFinanzasPdf', () => ({
  buildReporteFinanzasPdf: ({ hotelName }: { hotelName?: string | null }) => ({
    save: (fileName: string) => downloads.push({ hotelName, fileName }),
  }),
  reporteFinanzasPdfFilename: (titulo: string, sufijo: string) => `${titulo}_${sufijo}.pdf`,
}));
vi.mock('../components/finanzas/BotonPdf', () => ({
  BotonPdf: ({ onClick }: { onClick: () => void }) => {
    buttons.push(onClick);
    return null;
  },
}));
vi.mock('../hooks/useReporteFinanzas', () => ({
  useReporteFinanzas: () => ({ data: [], loading: false, error: null }),
}));
vi.mock('../services/reporteFinanzasService', () => ({ reporteFinanzasService: {} }));

import ReporteAging from './finanzas/ReporteAging';
import ReporteFlujoFondos from './finanzas/ReporteFlujoFondos';
import ReporteLibroIva from './finanzas/ReporteLibroIva';
import ReporteResultado from './finanzas/ReporteResultado';

// Report, its extra props and how many PDF buttons it offers.
const reports: [string, ComponentType<never>, Record<string, unknown>, number][] = [
  ['income vs expenses', ReporteResultado, {}, 1],
  ['receivables', ReporteAging, { tipo: 'cxc' }, 1],
  ['payables', ReporteAging, { tipo: 'cxp' }, 1],
  ['fund flow and movements', ReporteFlujoFondos, {}, 2],
  ['VAT book', ReporteLibroIva, {}, 1],
];

describe.each(reports)('finance report: %s', (_name, Report, props, pdfs) => {
  beforeEach(() => {
    downloads.length = 0;
    buttons.length = 0;
  });

  it('saves every PDF with the current hotel name', () => {
    renderToStaticMarkup(
      createElement(Report as ComponentType<Record<string, unknown>>, { ...props, hotelName: 'Posada del Lago' }),
    );
    buttons.forEach((click) => click());
    expect(downloads.map((d) => d.hotelName)).toEqual(Array(pdfs).fill('Posada del Lago'));
    downloads.forEach((d) => expect(d.fileName).toMatch(/.+_.+\.pdf$/));
  });
});

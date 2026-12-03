import { describe, expect, it } from 'vitest';
import { buildReporteIngresosPdf } from './reporteIngresosPdf';
import { buildReporteTurnosPdf } from './reporteTurnosPdf';

const periodo = { desde: '2026-03-01', hasta: '2026-03-31', presetLabel: 'Marzo' };

describe('report PDFs with advance payments', () => {
  it('states that the income total includes advances', () => {
    const doc = buildReporteIngresosPdf({
      ...periodo,
      data: { total: 0, cantidadFacturas: 0, porMetodo: [] },
    });
    expect(doc.output()).toContain('Incluye anticipos cobrados menos devoluciones');
  });

  it('shows the net advances of each shift', () => {
    const doc = buildReporteTurnosPdf({
      ...periodo,
      data: [{
        id_turno: 7, usuario: 'Ana', caja: 'Caja 1', apertura: '2026-03-10T10:00:00Z', cierre: null,
        monto_inicial: 0, monto_final: null, facturado: 750000, cantidadFacturas: 1, anticiposNeto: 123456,
      }],
    });
    const out = doc.output();
    expect(out).toContain('Anticipos');
    expect(out).toContain('123.456');
  });
});

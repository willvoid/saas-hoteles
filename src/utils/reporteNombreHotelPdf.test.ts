import { describe, expect, it } from 'vitest';
import { buildReporteFinanzasPdf } from './reporteFinanzasPdf';
import { buildReporteIngresosPdf } from './reporteIngresosPdf';
import { buildReporteTurnosPdf } from './reporteTurnosPdf';

const periodo = { desde: '2026-03-01', hasta: '2026-03-31', presetLabel: 'Marzo' };

const builders = {
  ingresos: (hotelName?: string | null) =>
    buildReporteIngresosPdf({ ...periodo, hotelName, data: { total: 0, cantidadFacturas: 0, porMetodo: [] } }),
  turnos: (hotelName?: string | null) => buildReporteTurnosPdf({ ...periodo, hotelName, data: [] }),
  finanzas: (hotelName?: string | null) =>
    buildReporteFinanzasPdf({
      hotelName,
      periodo: '2026-03-01 a 2026-03-31',
      tabla: { titulo: 'Flujo de fondos', resumen: [], head: ['Fondo'], body: [['Caja']] },
    }),
};

describe.each(Object.entries(builders))('hotel name in the %s report PDF', (_report, build) => {
  it('prints the name of the current hotel', () => {
    expect(build('Posada del Lago').output()).toContain('Posada del Lago');
  });

  it.each([undefined, null, '   '])('omits the heading when the name is %j', (hotelName) => {
    const out = build(hotelName).output();
    expect(out).not.toContain('San Mart');
    expect(out).not.toContain('(null)');
    expect(out).not.toContain('(undefined)');
  });
});

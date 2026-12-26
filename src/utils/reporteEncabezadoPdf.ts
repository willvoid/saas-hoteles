import type { jsPDF } from 'jspdf';

/** Prints the hotel name as the report heading. Without a name the heading is
 *  left empty: a report must never show a name that is not the tenant's. */
export function dibujarNombreHotel(doc: jsPDF, hotelName: string | null | undefined): void {
  const nombre = hotelName?.trim();
  if (!nombre) return;

  doc.setFontSize(18);
  doc.text(nombre, 14, 18);
}

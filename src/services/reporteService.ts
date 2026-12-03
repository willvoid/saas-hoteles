import { supabase } from './supabaseClient';
import { CONDICION_VENTA_CONTADO } from '../types/factura';

export interface IngresoPorMetodo {
  metodo: string;
  total: number;
  cantidad: number;
}

export interface ReporteIngresos {
  total: number;
  cantidadFacturas: number;
  porMetodo: IngresoPorMetodo[];
}

export interface TurnoReporte {
  id_turno: number;
  usuario: string;
  caja: string;
  apertura: string;
  /** null si el turno sigue abierto. */
  cierre: string | null;
  monto_inicial: number;
  /** null si el turno sigue abierto: la columna es NOT NULL y guarda un 0
   *  placeholder hasta el arqueo, que no es un monto real de cierre. */
  monto_final: number | null;
  /** Total facturado durante el turno, excluyendo anuladas y neto de los
   *  anticipos aplicados (ese dinero entró con el recibo). */
  facturado: number;
  cantidadFacturas: number;
  /** Anticipos cobrados en el turno menos devoluciones hechas en el turno. */
  anticiposNeto: number;
}

const SIN_ESPECIFICAR = 'Sin especificar';

interface FacturaIngresoRow {
  total_general: number | string | null;
  anticipo_aplicado: number | string | null;
  fk_modo_pago: number | null;
  modo_pago: { descripcion: string } | null;
}

interface FacturaTurnoRow {
  fk_turno: number | null;
  total_general: number | string | null;
  anticipo_aplicado: number | string | null;
}

/** Fila de `anticipos` o de `anticipo_movimientos` usada en los reportes. */
interface AnticipoMontoRow {
  monto: number | string | null;
  modo_pago: { descripcion: string } | null;
}

interface AnticipoTurnoRow {
  fk_turno: number | null;
  monto: number | string | null;
}

interface TurnoRow {
  id_turno: number;
  apertura: string;
  cierre: string | null;
  monto_inicial: number | string;
  monto_final: number | string;
  usuario: { nombre: string } | { nombre: string }[] | null;
  caja: CajaEmbed | CajaEmbed[] | null;
}

interface CajaEmbed {
  nro_caja: number | null;
  descripcion_caja: string | null;
}

/** PostgREST devuelve el embed como objeto o como array de un elemento según
 *  la cardinalidad que infiera. Misma varianza que maneja el resto del
 *  proyecto (ver reservaBlockingState.ts, cleanStatusService.ts). */
function unwrapEmbed<T>(value: T | T[] | null): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

/** 'YYYY-MM-DD' + 1 día, para poder usar un filtro medio-abierto ([desde, hasta]). */
function addOneDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

// `fecha_emision` se guarda como instante UTC. `desde`/`hasta` llegan como
// 'YYYY-MM-DD' en hora local del navegador (Paraguay), así que un string
// pelado tipo '2026-07-29' Postgres lo interpreta como medianoche UTC, no
// medianoche Paraguay (UTC-4) — corriendo el rango varias horas. Por eso acá
// se arma la medianoche LOCAL con `Date` y se convierte a ISO/UTC recién al
// final, dejando que `toISOString()` aplique el offset correcto.
function localMidnightToUtcIso(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
}

/** Lo que una factura cobró de nuevo: los anticipos aplicados ya se contaron. */
function netoFactura(f: { total_general: number | string | null; anticipo_aplicado: number | string | null }): number {
  return (Number(f.total_general) || 0) - (Number(f.anticipo_aplicado) || 0);
}

export const reporteService = {
  // Dinero cobrado entre [desde, hasta] (ambos inclusive), totalizado y
  // agrupado por método de pago:
  //   - facturas contado no anuladas, netas de los anticipos aplicados (las de
  //     crédito no son efectivo cobrado);
  //   - más los recibos de anticipo no anulados, menos las devoluciones, cada
  //     uno por su propia `fecha` y método. La aplicación y la retención no
  //     mueven dinero.
  // `cantidad` cuenta solo facturas.
  //
  // `fecha_emision` puede ser `date` o `timestamp` según la columna real;
  // por eso el filtro es .gte(desde) + .lt(díaSiguienteDeHasta) en vez de
  // .lte(hasta) — así cubre igual un timestamp del final del día `hasta`.
  async getIngresos(desde: string, hasta: string): Promise<ReporteIngresos> {
    const { data, error } = await supabase
      .from('facturas')
      .select('total_general, anticipo_aplicado, fk_modo_pago, modo_pago:modo_pago(descripcion)')
      .neq('estado', 'ANULADA')
      // Credit invoices are not cash received; collections are reported by
      // the finance module.
      .eq('condicion_venta', CONDICION_VENTA_CONTADO)
      .gte('fecha_emision', localMidnightToUtcIso(desde))
      .lt('fecha_emision', localMidnightToUtcIso(addOneDay(hasta)));

    if (error) throw error;

    // `fecha` es una columna `date`: los días locales se comparan tal cual.
    const { data: recibos, error: recibosError } = await supabase
      .from('anticipos')
      .select('monto, modo_pago:modo_pago(descripcion)')
      .neq('estado', 'ANULADO')
      .gte('fecha', desde)
      .lte('fecha', hasta);
    if (recibosError) throw recibosError;

    const { data: devoluciones, error: devolucionesError } = await supabase
      .from('anticipo_movimientos')
      .select('monto, modo_pago:modo_pago(descripcion)')
      .eq('tipo', 'DEVOLUCION')
      .neq('estado', 'ANULADO')
      .gte('fecha', desde)
      .lte('fecha', hasta);
    if (devolucionesError) throw devolucionesError;

    const facturas = (data ?? []) as unknown as FacturaIngresoRow[];
    const porMetodoMap = new Map<string, { total: number; cantidad: number }>();
    let total = 0;

    const sumar = (modoPago: { descripcion: string } | null, monto: number, cantidad: number) => {
      const metodo = modoPago?.descripcion || SIN_ESPECIFICAR;

      total += monto;
      const acc = porMetodoMap.get(metodo) ?? { total: 0, cantidad: 0 };
      acc.total += monto;
      acc.cantidad += cantidad;
      porMetodoMap.set(metodo, acc);
    };

    for (const f of facturas) sumar(f.modo_pago, netoFactura(f), 1);
    for (const r of (recibos ?? []) as unknown as AnticipoMontoRow[]) {
      sumar(r.modo_pago, Number(r.monto) || 0, 0);
    }
    for (const d of (devoluciones ?? []) as unknown as AnticipoMontoRow[]) {
      sumar(d.modo_pago, -(Number(d.monto) || 0), 0);
    }

    const porMetodo = Array.from(porMetodoMap.entries())
      .map(([metodo, { total, cantidad }]) => ({ metodo, total, cantidad }))
      .sort((a, b) => b.total - a.total);

    return { total, cantidadFacturas: facturas.length, porMetodo };
  },

  // Turnos de caja abiertos dentro de [desde, hasta], con quién los abrió, en
  // qué caja, los montos declarados, cuánto se facturó durante cada uno y los
  // anticipos netos que movió.
  //
  // Hasta ahora estos datos no se podían ver en ninguna pantalla: una vez
  // cerrado el turno, la fila quedaba en la tabla pero invisible desde la UI
  // (`cajaService` sólo expone `getTurnoActivo`, el turno abierto de UN
  // usuario). Es el único registro de quién manejó cada caja y con cuánto.
  //
  // El rango filtra por `apertura` — mismo criterio de zona horaria que
  // `getIngresos`: la columna es `timestamp with time zone`, así que un
  // 'YYYY-MM-DD' pelado correría el rango varias horas.
  async getTurnos(desde: string, hasta: string): Promise<TurnoReporte[]> {
    const { data, error } = await supabase
      .from('apertura_cierre_caja')
      // `usuario!apertura_cierre_caja_fk_usuario_fkey` desambigua el embed:
      // desde que existe `fk_usuario_cierre` (también FK a `usuario`),
      // PostgREST tiene dos caminos posibles hacia `usuario` y rechaza
      // adivinar. Este apunta puntualmente a quién ABRIÓ el turno.
      .select('id_turno, apertura, cierre, monto_inicial, monto_final, usuario!apertura_cierre_caja_fk_usuario_fkey(nombre), caja(nro_caja, descripcion_caja)')
      .gte('apertura', localMidnightToUtcIso(desde))
      .lt('apertura', localMidnightToUtcIso(addOneDay(hasta)))
      .order('apertura', { ascending: false });

    if (error) throw error;

    const turnos = (data ?? []) as unknown as TurnoRow[];
    if (turnos.length === 0) return [];

    // Lo facturado por turno se resuelve en una sola query para todos los
    // turnos del rango y se agrupa en memoria, en vez de una consulta por fila.
    const idsTurno = turnos.map((t) => t.id_turno);
    const { data: facturas, error: facturasError } = await supabase
      .from('facturas')
      .select('fk_turno, total_general, anticipo_aplicado')
      .neq('estado', 'ANULADA')
      .eq('condicion_venta', CONDICION_VENTA_CONTADO)
      .in('fk_turno', idsTurno);

    if (facturasError) throw facturasError;

    const { data: recibos, error: recibosError } = await supabase
      .from('anticipos')
      .select('fk_turno, monto')
      .neq('estado', 'ANULADO')
      .in('fk_turno', idsTurno);
    if (recibosError) throw recibosError;

    // La devolución cuenta en el turno que la pagó, no en el que cobró el recibo.
    const { data: devoluciones, error: devolucionesError } = await supabase
      .from('anticipo_movimientos')
      .select('fk_turno, monto')
      .eq('tipo', 'DEVOLUCION')
      .neq('estado', 'ANULADO')
      .in('fk_turno', idsTurno);
    if (devolucionesError) throw devolucionesError;

    const anticiposPorTurno = new Map<number, number>();
    const sumarAnticipos = (rows: unknown, signo: 1 | -1) => {
      for (const row of (rows ?? []) as AnticipoTurnoRow[]) {
        if (row.fk_turno == null) continue;
        const previo = anticiposPorTurno.get(row.fk_turno) ?? 0;
        anticiposPorTurno.set(row.fk_turno, previo + signo * (Number(row.monto) || 0));
      }
    };
    sumarAnticipos(recibos, 1);
    sumarAnticipos(devoluciones, -1);

    const porTurno = new Map<number, { total: number; cantidad: number }>();
    for (const f of (facturas ?? []) as FacturaTurnoRow[]) {
      if (f.fk_turno == null) continue;
      const acc = porTurno.get(f.fk_turno) ?? { total: 0, cantidad: 0 };
      acc.total += netoFactura(f);
      acc.cantidad += 1;
      porTurno.set(f.fk_turno, acc);
    }

    return turnos.map((t) => {
      const usuario = unwrapEmbed(t.usuario);
      const caja = unwrapEmbed(t.caja);
      const facturado = porTurno.get(t.id_turno) ?? { total: 0, cantidad: 0 };
      const abierto = t.cierre == null;

      return {
        id_turno: t.id_turno,
        usuario: usuario?.nombre ?? SIN_ESPECIFICAR,
        caja: caja?.descripcion_caja || `Caja #${caja?.nro_caja ?? '?'}`,
        apertura: t.apertura,
        cierre: t.cierre,
        monto_inicial: Number(t.monto_inicial) || 0,
        // Un turno abierto tiene 0 como placeholder (la columna es NOT NULL),
        // que no es un cierre real: se expone como null para que la UI lo
        // muestre vacío en vez de "Gs. 0" y parezca una caja vaciada.
        monto_final: abierto ? null : Number(t.monto_final) || 0,
        facturado: facturado.total,
        cantidadFacturas: facturado.cantidad,
        anticiposNeto: anticiposPorTurno.get(t.id_turno) ?? 0,
      };
    });
  },
};

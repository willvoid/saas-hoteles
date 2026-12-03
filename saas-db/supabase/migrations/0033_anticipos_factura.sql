-- ═══════════════════════════════════════════════════════════════════════════
-- 0033 · Advance payments: invoices, refunds and cancellation
-- ═══════════════════════════════════════════════════════════════════════════
-- Builds on 0032:
--
--   * facturas.anticipo_aplicado. An EMITIDA invoice of a folio must apply
--     least(available advances of the reservation, total_general); the client
--     sends that amount and the insert is refused when it is stale.
--   * The advances are consumed oldest first inside the invoice insert, and
--     given back when the invoice is annulled.
--   * Entry of the invoice: D ANTICIPOS_CLIENTES (applied) + D fund or CXC
--     (the rest).
--   * devolver_anticipo                D ANTICIPOS_CLIENTES, C fund
--     cancelar_reserva_con_anticipos   refunds or retains (C OTROS_INGRESOS)
--                                      every balance and cancels
--   * A reservation with available advances cannot be set to Cancelada.
--
-- A receipt taken while the hotel had no chart of accounts never credited
-- ANTICIPOS_CLIENTES. When it is later applied, refunded or retained, the debit
-- goes to the fund of the receipt instead, which records the money then.
--
-- Lock order everywhere: reservation -> advances (by id) -> ledger.
-- Idempotent. New functions are born without EXECUTE (0012).
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── facturas.anticipo_aplicado ──────────────────────────────────────────────
alter table public.facturas
  add column if not exists anticipo_aplicado numeric not null default 0;

alter table public.facturas
  drop constraint if exists facturas_anticipo_aplicado_check;
alter table public.facturas
  add constraint facturas_anticipo_aplicado_check
    check (anticipo_aplicado = 0
           or (anticipo_aplicado > 0 and anticipo_aplicado <= total_general)) not valid;
-- Every existing row has 0, so the validation cannot fail.
alter table public.facturas validate constraint facturas_anticipo_aplicado_check;

comment on column public.facturas.anticipo_aplicado is
  'Part of total_general paid with advances of the reservation. Sent by the client and verified by trigger; immutable.';

-- ─── Internal helpers ────────────────────────────────────────────────────────
-- Account debited when money of a receipt is consumed: ANTICIPOS_CLIENTES when
-- the receipt was posted, otherwise the fund that received it.
create or replace function public.fn_anticipo_cuenta_debito(p_tenant bigint, p_anticipo bigint)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a public.anticipos%rowtype;
begin
  if exists (
    select 1 from public.asientos s
    where s.tenant_id = p_tenant and s.origen_tipo = 'anticipo'
      and s.fk_origen = p_anticipo and s.estado = 'CONTABILIZADO'
  ) then
    return public.fn_cuenta_por_clave(p_tenant, 'ANTICIPOS_CLIENTES');
  end if;

  select * into v_a
  from public.anticipos a
  where a.tenant_id = p_tenant and a.id = p_anticipo;

  return public.fn_cuenta_fondo_factura(p_tenant, v_a.fk_turno, v_a.fk_modo_pago);
end;
$$;

-- Takes money out of a receipt (DEVOLUCION or RETENCION): balance, movement and
-- entry. The caller has validated everything and holds the locks. The origin of
-- the entry is the movement: a receipt may be refunded several times.
create or replace function public.fn_anticipo_salida(
  p_tenant   bigint,
  p_anticipo bigint,
  p_tipo     text,
  p_monto    numeric,
  p_turno    bigint,
  p_modo     bigint,
  p_motivo   text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a       public.anticipos%rowtype;
  v_mov     bigint;
  v_estab   bigint;
  v_credito jsonb;
  v_hoy     date := public.hoy_py();
begin
  update public.anticipos
  set saldo = saldo - p_monto
  where tenant_id = p_tenant and id = p_anticipo
  returning * into v_a;

  insert into public.anticipo_movimientos
    (tenant_id, fecha, fk_anticipo, tipo, monto, fk_turno, fk_modo_pago, motivo, fk_usuario)
  values
    (p_tenant, v_hoy, p_anticipo, p_tipo, p_monto, p_turno, p_modo, trim(p_motivo),
     public.current_usuario_id())
  returning id into v_mov;

  -- A hotel without any account has no ledger yet (same rule as invoices).
  if not exists (select 1 from public.cuentas_contables c where c.tenant_id = p_tenant) then
    return;
  end if;

  if p_tipo = 'DEVOLUCION' then
    v_credito := jsonb_build_object(
      'fk_cuenta', public.fn_cuenta_fondo_factura(p_tenant, p_turno, p_modo), 'haber', p_monto);
    select c.fk_establecimientos into v_estab
    from public.apertura_cierre_caja t
    join public.caja c on c.tenant_id = t.tenant_id and c.id_caja = t.fk_caja
    where t.tenant_id = p_tenant and t.id_turno = p_turno;
  else
    v_credito := jsonb_build_object('clave', 'OTROS_INGRESOS', 'haber', p_monto);
  end if;

  perform public.fn_contabilizar(
    p_tenant, v_hoy, coalesce(v_estab, v_a.fk_establecimientos),
    case when p_tipo = 'DEVOLUCION' then 'Devolución' else 'Retención' end
      || ' de anticipo recibo ' || v_a.nro_recibo,
    case when p_tipo = 'DEVOLUCION' then 'anticipo_devolucion' else 'anticipo_retencion' end,
    v_mov,
    jsonb_build_array(
      jsonb_build_object(
        'fk_cuenta', public.fn_anticipo_cuenta_debito(p_tenant, p_anticipo), 'debe', p_monto),
      v_credito));
end;
$$;

revoke execute on function public.fn_anticipo_cuenta_debito(bigint, bigint) from public, anon, authenticated;
revoke execute on function public.fn_anticipo_salida(bigint, bigint, text, numeric, bigint, bigint, text) from public, anon, authenticated;

-- ─── facturas: rules before the write ────────────────────────────────────────
-- Same function as 0019 plus the advance amount: it is recomputed under the
-- reservation and receipt locks and must match what the client sent.
create or replace function public.tg_fn_factura_antes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reserva    bigint;
  v_disponible numeric := 0;
  v_aplicar    numeric := 0;
  r            record;
begin
  if tg_op = 'INSERT' then
    if new.fk_folio is not null and new.estado = 'EMITIDA' then
      select fo.fk_reserva into v_reserva
      from public.folios fo
      where fo.tenant_id = new.tenant_id and fo.id_folio = new.fk_folio;

      if v_reserva is not null then
        perform 1 from public.reservas x
        where x.tenant_id = new.tenant_id and x.id_reserva = v_reserva
        for no key update;

        for r in
          select a.saldo from public.anticipos a
          where a.tenant_id = new.tenant_id and a.fk_reserva = v_reserva
            and a.estado = 'REGISTRADO' and a.saldo > 0
          order by a.id
          for update
        loop
          v_disponible := v_disponible + r.saldo;
        end loop;

        v_aplicar := greatest(least(v_disponible, trunc(new.total_general)), 0);
      end if;
    end if;

    if new.anticipo_aplicado is distinct from v_aplicar then
      raise exception 'Los anticipos cambiaron; actualice e intente de nuevo.' using errcode = '55000';
    end if;

    if new.condicion_venta = 2 then
      if not public.fn_modulo_habilitado(new.tenant_id, 'contabilidad') then
        raise exception 'La venta a crédito requiere el módulo de contabilidad, que no está incluido en el plan de este hotel.'
          using errcode = '42501';
      end if;
      new.saldo_pendiente := case when new.estado = 'EMITIDA' then new.total_general - v_aplicar else 0 end;
    else
      new.saldo_pendiente := 0;
    end if;
  elsif new.estado = 'ANULADA' and old.estado is distinct from 'ANULADA' then
    if exists (
      select 1 from public.cobros c
      where c.tenant_id = new.tenant_id and c.fk_factura = new.id_factura and c.estado = 'REGISTRADO'
    ) then
      raise exception 'No se puede anular la factura: tiene cobros registrados. Anule primero los cobros.'
        using errcode = '55000';
    end if;
    new.saldo_pendiente := 0;
  end if;

  return new;
end;
$$;

-- ─── facturas: apply and give back the advances ──────────────────────────────
-- AFTER trigger. Triggers of the same event fire in name order, so
-- facturas_anticipos runs before facturas_contabilizar, which reads the
-- movements written here.
create or replace function public.tg_fn_factura_anticipos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resto   numeric;
  v_parte   numeric;
  v_usuario bigint;
  r         record;
begin
  if tg_op = 'INSERT' then
    if new.anticipo_aplicado <= 0 then
      return null;
    end if;

    -- A write without a client session is attributed to the shift's user.
    v_usuario := coalesce(
      public.current_usuario_id(),
      (select t.fk_usuario from public.apertura_cierre_caja t
        where t.tenant_id = new.tenant_id and t.id_turno = new.fk_turno));
    v_resto := new.anticipo_aplicado;

    for r in
      select a.id, a.saldo
      from public.folios fo
      join public.anticipos a on a.tenant_id = fo.tenant_id and a.fk_reserva = fo.fk_reserva
      where fo.tenant_id = new.tenant_id and fo.id_folio = new.fk_folio
        and a.estado = 'REGISTRADO' and a.saldo > 0
      order by a.id
    loop
      exit when v_resto <= 0;
      v_parte := least(r.saldo, v_resto);

      update public.anticipos
      set saldo = saldo - v_parte
      where tenant_id = new.tenant_id and id = r.id;

      insert into public.anticipo_movimientos
        (tenant_id, fk_anticipo, tipo, monto, fk_factura, fk_usuario)
      values
        (new.tenant_id, r.id, 'APLICACION', v_parte, new.id_factura, v_usuario);

      v_resto := v_resto - v_parte;
    end loop;

    if v_resto <> 0 then
      raise exception 'Los anticipos cambiaron; actualice e intente de nuevo.' using errcode = '55000';
    end if;
  elsif new.estado = 'ANULADA' and old.estado is distinct from 'ANULADA' then
    perform 1 from public.reservas x
    where x.tenant_id = new.tenant_id
      and x.id_reserva in (
        select a.fk_reserva
        from public.anticipo_movimientos m
        join public.anticipos a on a.tenant_id = m.tenant_id and a.id = m.fk_anticipo
        where m.tenant_id = new.tenant_id and m.fk_factura = new.id_factura)
    order by x.id_reserva
    for no key update;

    for r in
      select m.id, m.fk_anticipo, m.monto
      from public.anticipo_movimientos m
      where m.tenant_id = new.tenant_id and m.fk_factura = new.id_factura
        and m.tipo = 'APLICACION' and m.estado = 'REGISTRADO'
      order by m.fk_anticipo
    loop
      update public.anticipos
      set saldo = saldo + r.monto
      where tenant_id = new.tenant_id and id = r.fk_anticipo;

      update public.anticipo_movimientos
      set estado = 'ANULADO'
      where tenant_id = new.tenant_id and id = r.id;
    end loop;
  end if;

  return null;
end;
$$;

drop trigger if exists facturas_anticipos on public.facturas;
create trigger facturas_anticipos
  after insert or update of estado on public.facturas
  for each row execute function public.tg_fn_factura_anticipos();

-- ─── facturas: guard ─────────────────────────────────────────────────────────
-- Same function as 0019 plus: anticipo_aplicado and fk_folio of an EMITIDA
-- invoice are immutable, and an annulled invoice stays annulled (its advances
-- and its entry were already reversed).
create or replace function public.tg_fn_factura_guarda()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.estado = 'ANULADA' and new.estado is distinct from 'ANULADA' then
    raise exception 'Una factura anulada no se puede volver a emitir: emita una nueva.'
      using errcode = '55000';
  end if;

  if old.estado = 'EMITIDA' then
    if (old.total_gravado_10, old.total_gravado_5, old.total_exenta, old.total_iva, old.total_general,
        old.descuento_global, old.fecha_emision, old.fk_establecimientos,
        old.condicion_venta, old.fk_modo_pago, old.fk_turno)
       is distinct from
       (new.total_gravado_10, new.total_gravado_5, new.total_exenta, new.total_iva, new.total_general,
        new.descuento_global, new.fecha_emision, new.fk_establecimientos,
        new.condicion_venta, new.fk_modo_pago, new.fk_turno) then
      raise exception 'Los importes, la condición de venta, el modo de pago y el turno de una factura emitida no se pueden modificar: anúlela y emita una nueva.'
        using errcode = '55000';
    end if;

    if (old.anticipo_aplicado, old.fk_folio) is distinct from (new.anticipo_aplicado, new.fk_folio) then
      raise exception 'El anticipo aplicado y el folio de una factura emitida no se pueden modificar: anúlela y emita una nueva.'
        using errcode = '55000';
    end if;

    if new.saldo_pendiente is distinct from old.saldo_pendiente
       and not (new.estado = 'ANULADA' and new.saldo_pendiente = 0)
       and pg_trigger_depth() <= 1 then
      raise exception 'El saldo pendiente de la factura solo cambia al registrar o anular cobros.'
        using errcode = '55000';
    end if;
  end if;
  return new;
end;
$$;

-- ─── facturas: posting ───────────────────────────────────────────────────────
-- Same function as 0018 (see its header for the VAT split and the discount
-- rules) except for the debit side: the applied advances, then the fund (cash)
-- or CXC_CLIENTES (credit) for the rest. Zero lines are skipped and no fund is
-- looked up when the advances cover the total.
create or replace function public.tg_fn_factura_contabilizar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_iva5    numeric;
  v_iva10   numeric;
  v_v10     numeric;
  v_v5      numeric;
  v_ve      numeric;
  v_diff    numeric;
  v_resto   numeric;
  v_lineas  jsonb := '[]'::jsonb;
  v_hoy     date := (now() at time zone 'America/Asuncion')::date;
  r         record;
begin
  if tg_op = 'UPDATE' then
    if new.estado = 'ANULADA' and old.estado is distinct from 'ANULADA'
       and exists (
         select 1 from public.asientos a
         where a.tenant_id = new.tenant_id and a.origen_tipo = 'factura'
           and a.fk_origen = new.id_factura and a.estado = 'CONTABILIZADO'
       ) then
      perform public.fn_contabilizar_reverso(new.tenant_id, 'factura', new.id_factura, v_hoy);
    end if;
    return null;
  end if;

  if new.estado <> 'EMITIDA' or new.total_general <= 0 then
    return null;
  end if;
  if not exists (select 1 from public.cuentas_contables c where c.tenant_id = new.tenant_id) then
    return null;
  end if;

  v_iva5  := least(round(new.total_gravado_5 / 21), new.total_iva);
  v_iva10 := new.total_iva - v_iva5;
  v_v10   := new.total_gravado_10 - v_iva10;
  v_v5    := new.total_gravado_5 - v_iva5;
  v_ve    := new.total_exenta;

  v_diff := new.total_general - (v_v10 + v_v5 + v_ve + new.total_iva);
  if v_diff <> 0 then
    if v_v10 >= v_v5 and v_v10 >= v_ve then
      v_v10 := v_v10 + v_diff;
    elsif v_v5 >= v_ve then
      v_v5 := v_v5 + v_diff;
    else
      v_ve := v_ve + v_diff;
    end if;
  end if;

  if v_v10 < 0 or v_v5 < 0 or v_ve < 0 then
    raise exception 'Los totales de la factura no son consistentes: el IVA o el descuento superan el monto de las ventas.'
      using errcode = '23514';
  end if;

  if new.anticipo_aplicado > 0 then
    for r in
      select x.cuenta, sum(x.monto) as monto
      from (
        select public.fn_anticipo_cuenta_debito(new.tenant_id, m.fk_anticipo) as cuenta, m.monto
        from public.anticipo_movimientos m
        where m.tenant_id = new.tenant_id and m.fk_factura = new.id_factura
          and m.tipo = 'APLICACION' and m.estado = 'REGISTRADO'
      ) x
      group by x.cuenta
      order by x.cuenta
    loop
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('fk_cuenta', r.cuenta, 'debe', r.monto));
    end loop;
  end if;

  v_resto := new.total_general - new.anticipo_aplicado;
  if v_resto > 0 then
    if new.condicion_venta = 2 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('clave', 'CXC_CLIENTES', 'debe', v_resto));
    else
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
        'fk_cuenta', public.fn_cuenta_fondo_factura(new.tenant_id, new.fk_turno, new.fk_modo_pago),
        'debe', v_resto));
    end if;
  end if;

  if v_v10 > 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('clave', 'VENTAS_10', 'haber', v_v10));
  end if;
  if v_v5 > 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('clave', 'VENTAS_5', 'haber', v_v5));
  end if;
  if v_ve > 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('clave', 'VENTAS_EXENTAS', 'haber', v_ve));
  end if;
  if new.total_iva > 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('clave', 'IVA_DEBITO', 'haber', new.total_iva));
  end if;

  perform public.fn_contabilizar(
    new.tenant_id,
    (new.fecha_emision at time zone 'America/Asuncion')::date,
    new.fk_establecimientos,
    'Factura ' || new.nro_secuencial || case when new.condicion_venta = 2 then ' (crédito)' else ' (contado)' end,
    'factura',
    new.id_factura,
    v_lineas);

  return null;
end;
$$;

revoke execute on function public.tg_fn_factura_antes()        from public, anon, authenticated;
revoke execute on function public.tg_fn_factura_anticipos()    from public, anon, authenticated;
revoke execute on function public.tg_fn_factura_guarda()       from public, anon, authenticated;
revoke execute on function public.tg_fn_factura_contabilizar() from public, anon, authenticated;

-- ─── reservas: no cancellation while money is available ──────────────────────
-- Definer: the role updating the reservation may not be able to read anticipos.
-- The row being updated is already locked, which serialises with
-- registrar_anticipo.
create or replace function public.tg_fn_reserva_cancelacion_anticipos()
returns trigger
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if lower(trim(new.estado)) = 'cancelada'
     and lower(trim(old.estado)) is distinct from 'cancelada'
     and exists (
       select 1 from public.anticipos a
       where a.tenant_id = old.tenant_id and a.fk_reserva = old.id_reserva and a.saldo > 0
     ) then
    raise exception 'La reserva tiene anticipos sin usar: devuélvalos o reténgalos para cancelarla.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke execute on function public.tg_fn_reserva_cancelacion_anticipos() from public, anon, authenticated;

drop trigger if exists reservas_cancelacion_anticipos on public.reservas;
create trigger reservas_cancelacion_anticipos
  before update of estado on public.reservas
  for each row execute function public.tg_fn_reserva_cancelacion_anticipos();

-- ─── devolver_anticipo ───────────────────────────────────────────────────────
-- Gives back all or part of the available balance from the caller's own open
-- shift. Not reversible.
create or replace function public.devolver_anticipo(
  p_id        bigint,
  p_monto     numeric,
  p_modo_pago bigint,
  p_turno     bigint,
  p_motivo    text
)
returns public.anticipos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant   bigint := public.fn_anticipo_validar_llamador();
  v_anticipo public.anticipos%rowtype;
  v_reserva  bigint;
begin
  if not public.current_es_admin_o_gerente() then
    raise exception 'Solo un administrador o gerente puede devolver un anticipo.' using errcode = '42501';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto de la devolución debe ser mayor que cero.' using errcode = '23514';
  end if;
  if p_monto <> trunc(p_monto) then
    raise exception 'El monto de la devolución debe ser un número entero de guaraníes.' using errcode = '23514';
  end if;
  if p_modo_pago is null then
    raise exception 'Indique el modo de pago de la devolución.' using errcode = '23514';
  end if;
  if coalesce(length(trim(p_motivo)), 0) = 0 then
    raise exception 'Indique el motivo de la devolución.' using errcode = '23514';
  end if;
  perform public.fn_exigir_periodo_abierto(v_tenant, public.hoy_py());

  select a.fk_reserva into v_reserva
  from public.anticipos a
  where a.tenant_id = v_tenant and a.id = p_id;
  if not found then
    raise exception 'El recibo de anticipo no existe en este hotel.' using errcode = 'P0002';
  end if;

  perform 1 from public.reservas r
  where r.tenant_id = v_tenant and r.id_reserva = v_reserva
  for no key update;

  select * into v_anticipo
  from public.anticipos a
  where a.tenant_id = v_tenant and a.id = p_id
  for update;

  if v_anticipo.estado = 'ANULADO' then
    raise exception 'El recibo ya está anulado.' using errcode = '55000';
  end if;
  if p_monto > v_anticipo.saldo then
    raise exception 'El monto a devolver supera el saldo disponible del recibo (%).', v_anticipo.saldo
      using errcode = '23514';
  end if;

  -- FOR SHARE: the shift cannot be closed until this transaction ends.
  perform 1 from public.apertura_cierre_caja t
  where t.tenant_id = v_tenant and t.id_turno = p_turno
    and t.fk_usuario = public.current_usuario_id() and t.cierre is null
  for share;
  if not found then
    raise exception 'Necesita un turno de caja propio y abierto para devolver el anticipo.' using errcode = '55000';
  end if;

  perform public.fn_anticipo_salida(v_tenant, p_id, 'DEVOLUCION', p_monto, p_turno, p_modo_pago, p_motivo);

  select * into v_anticipo
  from public.anticipos a
  where a.tenant_id = v_tenant and a.id = p_id;
  return v_anticipo;
end;
$$;

comment on function public.devolver_anticipo(bigint, numeric, bigint, bigint, text) is
  'Refunds part or all of the available balance of a receipt from the caller''s open shift and posts it. Admin or gerente.';

-- ─── cancelar_reserva_con_anticipos ──────────────────────────────────────────
-- Refunds (DEVOLVER) or keeps (RETENER) every available balance and cancels the
-- reservation in one transaction. p_modo_pago and p_turno are only used, and
-- required, by DEVOLVER.
create or replace function public.cancelar_reserva_con_anticipos(
  p_reserva   bigint,
  p_accion    text,
  p_modo_pago bigint,
  p_turno     bigint,
  p_motivo    text
)
returns public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant  bigint := public.fn_anticipo_validar_llamador();
  v_reserva public.reservas%rowtype;
  v_devolver boolean;
  r         record;
begin
  if not public.current_es_admin_o_gerente() then
    raise exception 'Solo un administrador o gerente puede cancelar una reserva con anticipos.' using errcode = '42501';
  end if;
  if p_accion is null or p_accion not in ('DEVOLVER', 'RETENER') then
    raise exception 'La acción sobre los anticipos debe ser DEVOLVER o RETENER.' using errcode = '23514';
  end if;
  v_devolver := p_accion = 'DEVOLVER';
  if coalesce(length(trim(p_motivo)), 0) = 0 then
    raise exception 'Indique el motivo de la cancelación.' using errcode = '23514';
  end if;
  if v_devolver and p_modo_pago is null then
    raise exception 'Indique el modo de pago de la devolución.' using errcode = '23514';
  end if;
  perform public.fn_exigir_periodo_abierto(v_tenant, public.hoy_py());

  select * into v_reserva
  from public.reservas x
  where x.tenant_id = v_tenant and x.id_reserva = p_reserva
  for no key update;
  if not found then
    raise exception 'La reserva no existe en este hotel.' using errcode = 'P0002';
  end if;
  if lower(trim(v_reserva.estado)) not in ('pendiente', 'confirmada') then
    raise exception 'Solo se puede cancelar una reserva Pendiente o Confirmada (estado actual: %).', v_reserva.estado
      using errcode = '55000';
  end if;

  if v_devolver then
    perform 1 from public.apertura_cierre_caja t
    where t.tenant_id = v_tenant and t.id_turno = p_turno
      and t.fk_usuario = public.current_usuario_id() and t.cierre is null
    for share;
    if not found then
      raise exception 'Necesita un turno de caja propio y abierto para devolver el anticipo.' using errcode = '55000';
    end if;
  end if;

  for r in
    select a.id, a.saldo from public.anticipos a
    where a.tenant_id = v_tenant and a.fk_reserva = p_reserva
      and a.estado = 'REGISTRADO' and a.saldo > 0
    order by a.id
    for update
  loop
    perform public.fn_anticipo_salida(
      v_tenant, r.id,
      case when v_devolver then 'DEVOLUCION' else 'RETENCION' end,
      r.saldo,
      case when v_devolver then p_turno end,
      case when v_devolver then p_modo_pago end,
      p_motivo);
  end loop;

  update public.reservas
  set estado = 'Cancelada'
  where tenant_id = v_tenant and id_reserva = p_reserva
  returning * into v_reserva;

  return v_reserva;
end;
$$;

comment on function public.cancelar_reserva_con_anticipos(bigint, text, bigint, bigint, text) is
  'Cancels a Pendiente or Confirmada reservation, refunding or retaining every advance balance. Admin or gerente.';

revoke execute on function public.devolver_anticipo(bigint, numeric, bigint, bigint, text) from public, anon, authenticated;
revoke execute on function public.cancelar_reserva_con_anticipos(bigint, text, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.devolver_anticipo(bigint, numeric, bigint, bigint, text) to authenticated;
grant execute on function public.cancelar_reserva_con_anticipos(bigint, text, bigint, bigint, text) to authenticated;

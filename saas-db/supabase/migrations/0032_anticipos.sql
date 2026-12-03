-- ═══════════════════════════════════════════════════════════════════════════
-- 0032 · Advance payments (anticipos)
-- ═══════════════════════════════════════════════════════════════════════════
-- A guest may pay part of the stay before the final invoice. Each payment is an
-- internal receipt linked to the RESERVATION:
--
--   * anticipos / anticipo_movimientos. The client only reads them; every write
--     goes through the SECURITY DEFINER RPCs.
--   * Account ANTICIPOS_CLIENTES (liability) in the chart template and in every
--     hotel that already has a chart.
--   * Ledger origins anticipo, anticipo_anulacion, anticipo_devolucion and
--     anticipo_retencion.
--   * registrar_anticipo   D fund of the shift / payment method, C ANTICIPOS_CLIENTES
--     anular_anticipo      reversal of that entry (anticipo_anulacion)
--
-- Applying advances to invoices, refunds, retentions and cancellation arrive in
-- the next migration. Hotels without a chart of accounts post nothing.
--
-- Amounts are whole guaranies. Idempotent: running the file again changes nothing.
-- New functions are born without EXECUTE (0012); only the two RPCs are granted.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── anticipos ───────────────────────────────────────────────────────────────
create table if not exists public.anticipos (
  id                    bigint generated always as identity primary key,
  tenant_id             bigint not null default public.current_tenant_id() references public.tenants (id),
  created_at            timestamptz not null default now(),
  fecha                 date not null default public.hoy_py(),
  nro_recibo            bigint not null check (nro_recibo > 0),
  observacion           text,
  fk_reserva            bigint not null,
  fk_cliente            bigint not null,
  fk_establecimientos   bigint not null,
  fk_turno              bigint not null,
  fk_modo_pago          bigint not null references public.modo_pago (id_modo_pago),
  fk_usuario            bigint not null,
  monto                 numeric not null,
  saldo                 numeric not null,
  estado                text not null default 'REGISTRADO' check (estado in ('REGISTRADO', 'ANULADO')),
  motivo_anulacion      text,
  fk_usuario_anulacion  bigint,
  anulado_at            timestamptz,
  constraint anticipos_tenant_id_key unique (tenant_id, id),
  constraint anticipos_tenant_nro_recibo_key unique (tenant_id, nro_recibo),
  constraint anticipos_monto_check check (monto > 0 and monto = trunc(monto)),
  constraint anticipos_saldo_check check (saldo >= 0 and saldo <= monto and saldo = trunc(saldo)),
  -- The annulment data exists exactly when the receipt is annulled, and an
  -- annulled receipt has nothing available.
  constraint anticipos_anulacion_check check (
    case when estado = 'ANULADO'
      then saldo = 0
           and coalesce(length(trim(motivo_anulacion)), 0) > 0
           and fk_usuario_anulacion is not null
           and anulado_at is not null
      else motivo_anulacion is null and fk_usuario_anulacion is null and anulado_at is null
    end),
  constraint anticipos_reserva_fkey
    foreign key (tenant_id, fk_reserva) references public.reservas (tenant_id, id_reserva),
  constraint anticipos_cliente_fkey
    foreign key (tenant_id, fk_cliente) references public.clientes (tenant_id, id_cliente),
  constraint anticipos_establecimiento_fkey
    foreign key (tenant_id, fk_establecimientos) references public.establecimientos (tenant_id, id_establecimiento),
  constraint anticipos_turno_fkey
    foreign key (tenant_id, fk_turno) references public.apertura_cierre_caja (tenant_id, id_turno),
  constraint anticipos_usuario_fkey
    foreign key (tenant_id, fk_usuario) references public.usuario (tenant_id, id_usuario),
  constraint anticipos_usuario_anulacion_fkey
    foreign key (tenant_id, fk_usuario_anulacion) references public.usuario (tenant_id, id_usuario)
);

create index if not exists anticipos_reserva_idx on public.anticipos (tenant_id, fk_reserva);
create index if not exists anticipos_fecha_idx on public.anticipos (tenant_id, fecha desc);
create index if not exists anticipos_turno_idx on public.anticipos (tenant_id, fk_turno);
create index if not exists anticipos_cliente_saldo_idx
  on public.anticipos (tenant_id, fk_cliente)
  where estado = 'REGISTRADO' and saldo > 0;

comment on table public.anticipos is
  'Advance payments of a reservation, one internal receipt per row. saldo is what is still available. Written only by the RPCs. Posted: D fund account, C ANTICIPOS_CLIENTES.';

-- ─── anticipo_movimientos ────────────────────────────────────────────────────
create table if not exists public.anticipo_movimientos (
  id            bigint generated always as identity primary key,
  tenant_id     bigint not null default public.current_tenant_id() references public.tenants (id),
  created_at    timestamptz not null default now(),
  fecha         date not null default public.hoy_py(),
  fk_anticipo   bigint not null,
  tipo          text not null check (tipo in ('APLICACION', 'DEVOLUCION', 'RETENCION')),
  monto         numeric not null,
  fk_factura    bigint,
  fk_turno      bigint,
  fk_modo_pago  bigint references public.modo_pago (id_modo_pago),
  motivo        text,
  fk_usuario    bigint not null,
  estado        text not null default 'REGISTRADO' check (estado in ('REGISTRADO', 'ANULADO')),
  constraint anticipo_movimientos_tenant_id_key unique (tenant_id, id),
  constraint anticipo_movimientos_anticipo_factura_key unique (fk_anticipo, fk_factura),
  constraint anticipo_movimientos_monto_check check (monto > 0 and monto = trunc(monto)),
  constraint anticipo_movimientos_factura_check check ((tipo = 'APLICACION') = (fk_factura is not null)),
  constraint anticipo_movimientos_devolucion_check check (
    tipo <> 'DEVOLUCION' or (fk_turno is not null and fk_modo_pago is not null)),
  constraint anticipo_movimientos_motivo_check check (
    tipo = 'APLICACION' or coalesce(length(trim(motivo)), 0) > 0),
  constraint anticipo_movimientos_anticipo_fkey
    foreign key (tenant_id, fk_anticipo) references public.anticipos (tenant_id, id),
  constraint anticipo_movimientos_factura_fkey
    foreign key (tenant_id, fk_factura) references public.facturas (tenant_id, id_factura),
  constraint anticipo_movimientos_turno_fkey
    foreign key (tenant_id, fk_turno) references public.apertura_cierre_caja (tenant_id, id_turno),
  constraint anticipo_movimientos_usuario_fkey
    foreign key (tenant_id, fk_usuario) references public.usuario (tenant_id, id_usuario)
);

create index if not exists anticipo_movimientos_anticipo_idx
  on public.anticipo_movimientos (tenant_id, fk_anticipo);
create index if not exists anticipo_movimientos_factura_idx
  on public.anticipo_movimientos (tenant_id, fk_factura)
  where fk_factura is not null;
create index if not exists anticipo_movimientos_turno_idx
  on public.anticipo_movimientos (tenant_id, fk_turno)
  where fk_turno is not null;

comment on table public.anticipo_movimientos is
  'Uses of an advance: applied to an invoice, refunded or retained. Written only by database functions.';

-- ─── Privileges and RLS ──────────────────────────────────────────────────────
-- Read-only for the client: no write privilege and no write policy, so the
-- RESTRICTIVE subscription policies of 0014 are not needed (the RPCs check it).
alter table public.anticipos enable row level security;
alter table public.anticipo_movimientos enable row level security;

revoke all on public.anticipos, public.anticipo_movimientos from public, anon, authenticated;
grant select on public.anticipos, public.anticipo_movimientos to authenticated;

drop policy if exists anticipos_select on public.anticipos;
create policy anticipos_select on public.anticipos
  for select to authenticated
  using (
    tenant_id = (select public.current_tenant_id())
    and (select public.current_usuario_activo())
    and (select public.current_puede_operar())
  );

drop policy if exists anticipo_movimientos_select on public.anticipo_movimientos;
create policy anticipo_movimientos_select on public.anticipo_movimientos
  for select to authenticated
  using (
    tenant_id = (select public.current_tenant_id())
    and (select public.current_usuario_activo())
    and (select public.current_puede_operar())
  );

-- ─── Account ANTICIPOS_CLIENTES ──────────────────────────────────────────────
-- Placed next to CXP_PROVEEDORES with the first free code under its parent.
-- Does nothing when the hotel already has it or has no CXP_PROVEEDORES (no
-- chart, or one that does not follow the template). New hotels get it from the
-- template through fn_copiar_plan_cuentas_plantilla.
create or replace function public.fn_asegurar_cuenta_anticipos(p_tenant bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prov   public.cuentas_contables%rowtype;
  v_base   text;
  v_codigo text;
  i        integer := 0;
begin
  if exists (select 1 from public.cuentas_contables c
             where c.tenant_id = p_tenant and c.clave = 'ANTICIPOS_CLIENTES') then
    return;
  end if;

  select * into v_prov
  from public.cuentas_contables c
  where c.tenant_id = p_tenant and c.clave = 'CXP_PROVEEDORES';
  if not found then
    if exists (select 1 from public.cuentas_contables c where c.tenant_id = p_tenant) then
      raise warning 'Hotel %: sin cuenta CXP_PROVEEDORES, no se creo ANTICIPOS_CLIENTES.', p_tenant;
    end if;
    return;
  end if;

  select c.codigo into v_base
  from public.cuentas_contables c
  where c.tenant_id = p_tenant and c.id = v_prov.fk_cuenta_padre;
  v_base := coalesce(v_base, regexp_replace(v_prov.codigo, '\.[^.]*$', ''), '2.1');

  loop
    i := i + 1;
    v_codigo := v_base || '.' || case when i < 10 then '0' else '' end || i;
    exit when not exists (select 1 from public.cuentas_contables c
                          where c.tenant_id = p_tenant and c.codigo = v_codigo);
  end loop;

  insert into public.cuentas_contables
    (tenant_id, nombre, codigo, fk_tipo_cuenta, imputable, fk_cuenta_padre, clave, activo)
  values
    (p_tenant, 'Anticipos de clientes', v_codigo, v_prov.fk_tipo_cuenta, true,
     v_prov.fk_cuenta_padre, 'ANTICIPOS_CLIENTES', true);
end;
$$;

comment on function public.fn_asegurar_cuenta_anticipos(bigint) is
  'Creates the ANTICIPOS_CLIENTES account of a hotel (or of the template) when missing. Internal (no EXECUTE for the client).';

revoke execute on function public.fn_asegurar_cuenta_anticipos(bigint) from public, anon, authenticated;

-- Template included: that is how new hotels receive the account.
do $$
declare
  r record;
begin
  for r in select t.id from public.tenants t order by t.id loop
    perform public.fn_asegurar_cuenta_anticipos(r.id);
  end loop;
end;
$$;

-- ─── Ledger origins ──────────────────────────────────────────────────────────
-- Same check as 0019 plus the four advance origins.
alter table public.asientos
  drop constraint if exists asientos_origen_tipo_check;
alter table public.asientos
  add constraint asientos_origen_tipo_check
    check (origen_tipo is null or origen_tipo in (
      'factura', 'factura_anulacion', 'cobro', 'cobro_anulacion',
      'gasto', 'gasto_anulacion', 'pago', 'pago_anulacion',
      'transferencia', 'transferencia_anulacion', 'saldo_inicial',
      'saldo_inicial_anulacion', 'manual',
      'anticipo', 'anticipo_anulacion', 'anticipo_devolucion', 'anticipo_retencion'
    )) not valid;

do $$
begin
  alter table public.asientos validate constraint asientos_origen_tipo_check;
exception
  when check_violation then
    raise warning 'Constraint asientos_origen_tipo_check has older rows that violate it; it only applies to new rows. Fix them and run VALIDATE CONSTRAINT.';
end;
$$;

-- Same function as 0016 with the advance origins added to c_origenes.
create or replace function public.fn_contabilizar(
  p_tenant      bigint,
  p_fecha       date,
  p_sucursal    bigint,
  p_desc        text,
  p_origen_tipo text,
  p_origen      bigint,
  p_lineas      jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  c_origenes constant text[] := array[
    'factura', 'factura_anulacion', 'cobro', 'cobro_anulacion',
    'gasto', 'gasto_anulacion', 'pago', 'pago_anulacion',
    'transferencia', 'transferencia_anulacion', 'saldo_inicial', 'manual',
    'anticipo', 'anticipo_anulacion', 'anticipo_devolucion', 'anticipo_retencion'];
  v_linea     jsonb;
  v_clave     text;
  v_fk        bigint;
  v_cuenta    bigint;
  v_imputable boolean;
  v_activo    boolean;
  v_debe      numeric;
  v_haber     numeric;
  v_tot_debe  numeric := 0;
  v_tot_haber numeric := 0;
  v_cuentas   bigint[] := '{}';
  v_debes     numeric[] := '{}';
  v_haberes   numeric[] := '{}';
  v_asiento   bigint;
  v_nro       bigint;
  i           integer;
begin
  if p_tenant is null or p_fecha is null or p_sucursal is null then
    raise exception 'Faltan el hotel, la fecha o el establecimiento del asiento.' using errcode = '23514';
  end if;
  if p_desc is null or length(trim(p_desc)) = 0 then
    raise exception 'El asiento necesita una descripcion.' using errcode = '23514';
  end if;
  if p_origen_tipo is not null and not (p_origen_tipo = any (c_origenes)) then
    raise exception 'El origen "%" no es un tipo de asiento valido.', p_origen_tipo using errcode = '23514';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) < 2 then
    raise exception 'El asiento necesita al menos dos lineas.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.establecimientos e
    where e.tenant_id = p_tenant and e.id_establecimiento = p_sucursal
  ) then
    raise exception 'El establecimiento % no pertenece a este hotel.', p_sucursal using errcode = '23503';
  end if;

  for v_linea in select value from jsonb_array_elements(p_lineas) loop
    if jsonb_typeof(v_linea) <> 'object' then
      raise exception 'Cada linea del asiento debe ser un objeto.' using errcode = '23514';
    end if;

    v_clave := nullif(trim(v_linea ->> 'clave'), '');
    v_fk    := nullif(v_linea ->> 'fk_cuenta', '')::bigint;
    if (v_clave is null) = (v_fk is null) then
      raise exception 'Cada linea debe indicar la cuenta con clave o fk_cuenta (solo una).' using errcode = '23514';
    end if;

    v_debe  := coalesce(nullif(v_linea ->> 'debe', '')::numeric, 0);
    v_haber := coalesce(nullif(v_linea ->> 'haber', '')::numeric, 0);
    if v_debe < 0 or v_haber < 0 or (v_debe > 0) = (v_haber > 0) then
      raise exception 'Cada linea debe tener un importe positivo en el debe o en el haber (no ambos ni ninguno).'
        using errcode = '23514';
    end if;

    if v_clave is not null then
      v_cuenta := public.fn_cuenta_por_clave(p_tenant, v_clave);
    else
      v_cuenta := v_fk;
    end if;

    select c.imputable, c.activo into v_imputable, v_activo
    from public.cuentas_contables c
    where c.tenant_id = p_tenant and c.id = v_cuenta;

    if not found then
      raise exception 'La cuenta contable % no pertenece a este hotel.', v_cuenta using errcode = '23503';
    end if;
    if not v_activo then
      raise exception 'La cuenta contable % esta inactiva y no puede recibir asientos.', v_cuenta
        using errcode = 'P0002';
    end if;
    if not v_imputable then
      raise exception 'La cuenta contable % no es imputable: solo las cuentas de detalle reciben asientos.', v_cuenta
        using errcode = '23514';
    end if;

    v_cuentas := v_cuentas || v_cuenta;
    v_debes   := v_debes   || v_debe;
    v_haberes := v_haberes || v_haber;
    v_tot_debe  := v_tot_debe  + v_debe;
    v_tot_haber := v_tot_haber + v_haber;
  end loop;

  if v_tot_debe <> v_tot_haber then
    raise exception 'El asiento no balancea: debe % y haber %.', v_tot_debe, v_tot_haber
      using errcode = '23514';
  end if;

  v_nro := public.fn_siguiente_nro_asiento(p_tenant);

  insert into public.asientos
    (tenant_id, fecha, descripcion, nro_asiento, fk_sucursal, estado, origen_tipo, fk_origen)
  values
    (p_tenant, (p_fecha + time '12:00') at time zone 'America/Asuncion', p_desc, v_nro,
     p_sucursal, 'CONTABILIZADO', p_origen_tipo, p_origen)
  returning id into v_asiento;

  for i in 1 .. array_length(v_cuentas, 1) loop
    insert into public.detalle_asientos (tenant_id, fk_cuenta_contables, fk_asientos, debe, haber)
    values (p_tenant, v_cuentas[i], v_asiento, v_debes[i], v_haberes[i]);
  end loop;

  return v_asiento;
end;
$$;

-- Same function as 0019 with 'anticipo' added to the reversible origins (its
-- reversal is 'anticipo_anulacion'). Refunds and retentions are not reversible.
create or replace function public.fn_contabilizar_reverso(
  p_tenant      bigint,
  p_origen_tipo text,
  p_origen      bigint,
  p_fecha       date
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orig  public.asientos%rowtype;
  v_rev   bigint;
  v_nro   bigint;
  v_fecha date := coalesce(p_fecha, (now() at time zone 'America/Asuncion')::date);
begin
  if p_origen_tipo is null
     or p_origen_tipo not in ('factura', 'cobro', 'gasto', 'pago', 'transferencia', 'saldo_inicial', 'anticipo') then
    raise exception 'El origen "%" no admite reverso.', coalesce(p_origen_tipo, 'null') using errcode = '23514';
  end if;

  -- Lock the original: two simultaneous annulments cannot duplicate the reversal.
  select a.* into v_orig
  from public.asientos a
  where a.tenant_id = p_tenant
    and a.origen_tipo = p_origen_tipo
    and a.fk_origen = p_origen
  order by a.id desc
  limit 1
  for update;

  if not found then
    raise exception 'No hay un asiento contabilizado para % %.', p_origen_tipo, p_origen
      using errcode = 'P0002';
  end if;
  if v_orig.estado = 'ANULADO' then
    raise exception 'El asiento de % % ya fue anulado.', p_origen_tipo, p_origen
      using errcode = '55000';
  end if;

  v_nro := public.fn_siguiente_nro_asiento(p_tenant);

  insert into public.asientos
    (tenant_id, fecha, descripcion, nro_asiento, fk_sucursal, estado, origen_tipo, fk_origen)
  values
    (p_tenant, (v_fecha + time '12:00') at time zone 'America/Asuncion',
     'Anulacion: ' || v_orig.descripcion, v_nro, v_orig.fk_sucursal,
     'CONTABILIZADO', p_origen_tipo || '_anulacion', p_origen)
  returning id into v_rev;

  insert into public.detalle_asientos (tenant_id, fk_cuenta_contables, fk_asientos, debe, haber)
  select d.tenant_id, d.fk_cuenta_contables, v_rev, d.haber, d.debe
  from public.detalle_asientos d
  where d.tenant_id = p_tenant and d.fk_asientos = v_orig.id;

  update public.asientos
  set estado = 'ANULADO'
  where tenant_id = p_tenant and id in (v_orig.id, v_rev);

  return v_rev;
end;
$$;

revoke execute on function public.fn_contabilizar(bigint, date, bigint, text, text, bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.fn_contabilizar_reverso(bigint, text, bigint, date) from public, anon, authenticated;

-- ─── Common checks of the RPCs ───────────────────────────────────────────────
-- Active user, operational role and valid subscription. Returns the hotel.
create or replace function public.fn_anticipo_validar_llamador()
returns bigint
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_tenant bigint := public.current_tenant_id();
begin
  if v_tenant is null or not public.current_usuario_activo() then
    raise exception 'Usuario sin acceso a ningún hotel.' using errcode = '42501';
  end if;
  if not public.current_puede_operar() then
    raise exception 'No tiene permiso para operar con anticipos.' using errcode = '42501';
  end if;
  if not public.fn_suscripcion_vigente(v_tenant) then
    raise exception 'La suscripción del hotel está vencida: solo se permite consultar.' using errcode = '42501';
  end if;
  return v_tenant;
end;
$$;

revoke execute on function public.fn_anticipo_validar_llamador() from public, anon, authenticated;

-- ─── registrar_anticipo ──────────────────────────────────────────────────────
-- Lock order: reservation -> shift -> receipt numbering -> entry numbering.
create or replace function public.registrar_anticipo(
  p_reserva      bigint,
  p_monto        numeric,
  p_modo_pago    bigint,
  p_turno        bigint,
  p_observacion  text default null
)
returns public.anticipos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant   bigint := public.fn_anticipo_validar_llamador();
  v_usuario  bigint := public.current_usuario_id();
  v_hoy      date := public.hoy_py();
  v_reserva  public.reservas%rowtype;
  v_estab    bigint;
  v_nro      bigint;
  v_anticipo public.anticipos%rowtype;
begin
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto del anticipo debe ser mayor que cero.' using errcode = '23514';
  end if;
  if p_monto <> trunc(p_monto) then
    raise exception 'El monto del anticipo debe ser un número entero de guaraníes.' using errcode = '23514';
  end if;
  if p_modo_pago is null then
    raise exception 'Indique el modo de pago del anticipo.' using errcode = '23514';
  end if;
  perform public.fn_exigir_periodo_abierto(v_tenant, v_hoy);

  -- Serialises with invoicing and cancellation of the same reservation.
  select * into v_reserva
  from public.reservas r
  where r.tenant_id = v_tenant and r.id_reserva = p_reserva
  for no key update;
  if not found then
    raise exception 'La reserva no existe en este hotel.' using errcode = 'P0002';
  end if;
  if lower(trim(v_reserva.estado)) = 'cancelada' then
    raise exception 'La reserva está cancelada: no admite anticipos.' using errcode = '55000';
  end if;
  if exists (
    select 1
    from public.folios fo
    join public.facturas f on f.tenant_id = fo.tenant_id and f.fk_folio = fo.id_folio
    where fo.tenant_id = v_tenant and fo.fk_reserva = p_reserva and f.estado = 'EMITIDA'
  ) then
    raise exception 'La reserva ya tiene una factura emitida: no admite anticipos.' using errcode = '55000';
  end if;

  -- FOR SHARE: the shift cannot be closed until this transaction ends.
  select c.fk_establecimientos into v_estab
  from public.apertura_cierre_caja a
  join public.caja c on c.tenant_id = a.tenant_id and c.id_caja = a.fk_caja
  where a.tenant_id = v_tenant and a.id_turno = p_turno
    and a.fk_usuario = v_usuario and a.cierre is null
  for share of a;
  if not found then
    raise exception 'Necesita un turno de caja propio y abierto para registrar el anticipo.' using errcode = '55000';
  end if;

  -- One receipt number at a time per hotel; released at commit or rollback.
  perform pg_advisory_xact_lock(hashtextextended('anticipos.nro_recibo:' || v_tenant, 0));
  select coalesce(max(a.nro_recibo), 0) + 1 into v_nro
  from public.anticipos a
  where a.tenant_id = v_tenant;

  insert into public.anticipos
    (tenant_id, fecha, nro_recibo, observacion, fk_reserva, fk_cliente, fk_establecimientos,
     fk_turno, fk_modo_pago, fk_usuario, monto, saldo)
  values
    (v_tenant, v_hoy, v_nro, nullif(trim(p_observacion), ''), p_reserva, v_reserva.fk_cliente, v_estab,
     p_turno, p_modo_pago, v_usuario, p_monto, p_monto)
  returning * into v_anticipo;

  -- A hotel without any account has no ledger yet (same rule as invoices).
  if exists (select 1 from public.cuentas_contables c where c.tenant_id = v_tenant) then
    perform public.fn_contabilizar(
      v_tenant, v_hoy, v_estab,
      'Anticipo recibo ' || v_nro || ' (reserva ' || v_reserva.codigo_reserva || ')',
      'anticipo', v_anticipo.id,
      jsonb_build_array(
        jsonb_build_object(
          'fk_cuenta', public.fn_cuenta_fondo_factura(v_tenant, p_turno, p_modo_pago), 'debe', p_monto),
        jsonb_build_object('clave', 'ANTICIPOS_CLIENTES', 'haber', p_monto)));
  end if;

  return v_anticipo;
end;
$$;

comment on function public.registrar_anticipo(bigint, numeric, bigint, bigint, text) is
  'Registers an advance of a reservation in the caller''s own open shift and posts it. Any operational role.';

-- ─── anular_anticipo ─────────────────────────────────────────────────────────
-- Only an untouched receipt whose receiving shift is still open: the money never
-- left that drawer. Otherwise it has to be refunded.
create or replace function public.anular_anticipo(p_id bigint, p_motivo text)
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
    raise exception 'Solo un administrador o gerente puede anular un anticipo.' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_motivo)), 0) = 0 then
    raise exception 'Indique el motivo de la anulación.' using errcode = '23514';
  end if;

  select a.fk_reserva into v_reserva
  from public.anticipos a
  where a.tenant_id = v_tenant and a.id = p_id;
  if not found then
    raise exception 'El recibo de anticipo no existe en este hotel.' using errcode = 'P0002';
  end if;

  -- Same lock order as the rest: reservation first, then the receipt.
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
  if v_anticipo.saldo <> v_anticipo.monto then
    raise exception 'No se puede anular: el anticipo ya fue usado total o parcialmente.' using errcode = '55000';
  end if;

  perform 1 from public.apertura_cierre_caja t
  where t.tenant_id = v_tenant and t.id_turno = v_anticipo.fk_turno and t.cierre is null
  for share;
  if not found then
    raise exception 'No se puede anular: el turno que recibió el anticipo ya está cerrado. Registre una devolución.'
      using errcode = '55000';
  end if;

  -- The receipt's month and today's (date of the reversal) must be open.
  perform public.fn_exigir_periodo_abierto(v_tenant, v_anticipo.fecha);
  perform public.fn_exigir_periodo_abierto(v_tenant, public.hoy_py());

  update public.anticipos
  set estado = 'ANULADO',
      saldo = 0,
      motivo_anulacion = trim(p_motivo),
      fk_usuario_anulacion = public.current_usuario_id(),
      anulado_at = now()
  where tenant_id = v_tenant and id = p_id
  returning * into v_anticipo;

  -- No live entry (hotel without chart): nothing to reverse.
  perform public.fn_reversar_documento(v_tenant, 'anticipo', p_id);

  return v_anticipo;
end;
$$;

comment on function public.anular_anticipo(bigint, text) is
  'Annuls an unused advance whose shift is still open and reverses its entry. Admin or gerente.';

revoke execute on function public.registrar_anticipo(bigint, numeric, bigint, bigint, text) from public, anon, authenticated;
revoke execute on function public.anular_anticipo(bigint, text) from public, anon, authenticated;
grant execute on function public.registrar_anticipo(bigint, numeric, bigint, bigint, text) to authenticated;
grant execute on function public.anular_anticipo(bigint, text) to authenticated;

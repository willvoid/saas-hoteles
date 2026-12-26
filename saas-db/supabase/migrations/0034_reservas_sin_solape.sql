-- ═══════════════════════════════════════════════════════════════════════════
-- 0034 · Sin doble reserva de habitacion
-- ═══════════════════════════════════════════════════════════════════════════
-- Dos reservas no pueden ocupar la misma habitacion en noches solapadas. Misma
-- regla que fn_registrar_reserva_landing (0009): [fecha_entrada, fecha_salida),
-- detalle 'activo' y reserva 'pendiente', 'confirmada' o 'check-in'. Los
-- bloqueos de mantenimiento (bloqueos_habitacion) no entran.
--
-- Solo se valida la ocupacion que se agrega (habitacion nueva, noches nuevas o
-- un estado que empieza a ocupar), asi que un solape anterior a esta migracion
-- no frena check-in, check-out ni ediciones que no suman noches.
--
-- Error: SQLSTATE 23P01 (exclusion_violation). El mensaje no incluye datos de
-- la otra reserva.
--
-- Las guardas son AFTER para que la RLS ya haya rechazado las filas ajenas: un
-- hotel no puede sondear la ocupacion de otro.
-- ═══════════════════════════════════════════════════════════════════════════

create index if not exists detalle_reservas_habitacion_idx
  on public.detalle_reservas (tenant_id, fk_habitacion);

-- Falla si otra reserva ocupa alguna de las habitaciones en alguno de los dos
-- rangos [desde, hasta). Un rango vacio o nulo no ocupa nada. Uso interno.
--
-- Locks, siempre en este orden:
--   1. el de reserva web de 0009, en modo compartido: el personal no se frena
--      entre si, pero no se cruza con una reserva web a medio registrar (que lo
--      toma exclusivo) ni se interbloquea con ella;
--   2. uno por habitacion, en orden ascendente.
-- VOLATILE: la consulta toma un snapshot nuevo despues de obtener los locks y
-- ve lo que confirmo quien los tenia.
create or replace function public.fn_validar_solape_reserva(
  p_tenant       bigint,
  p_reserva      bigint,
  p_habitaciones bigint[],
  p_desde        date,
  p_hasta        date,
  p_desde_2      date default null,
  p_hasta_2      date default null
)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_habitacion bigint;
begin
  perform pg_advisory_xact_lock_shared(
    hashtextextended('fn_registrar_reserva_landing:' || p_tenant::text, 0));

  for v_habitacion in select distinct h from unnest(p_habitaciones) as h order by h
  loop
    perform pg_advisory_xact_lock(
      hashtextextended('reservas_sin_solape:' || p_tenant::text || ':' || v_habitacion::text, 0));
  end loop;

  if exists (
    select 1
    from public.detalle_reservas d
    join public.reservas r
      on r.tenant_id = d.tenant_id and r.id_reserva = d.fk_reserva
    where d.tenant_id = p_tenant
      and d.fk_habitacion = any (p_habitaciones)
      and d.fk_reserva <> p_reserva
      and lower(trim(d.estado)) = 'activo'
      and lower(trim(r.estado)) in ('pendiente', 'confirmada', 'check-in')
      and ((p_desde < p_hasta and r.fecha_entrada < p_hasta and r.fecha_salida > p_desde)
        or (p_desde_2 < p_hasta_2 and r.fecha_entrada < p_hasta_2 and r.fecha_salida > p_desde_2))
  ) then
    raise exception 'La habitación ya está reservada en esas fechas.' using errcode = '23P01';
  end if;
end;
$$;

-- ─── detalle_reservas: a room starts being occupied ──────────────────────────
create or replace function public.tg_fn_detalle_reserva_solape()
returns trigger
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_estado text;
  v_desde  date;
  v_hasta  date;
begin
  if lower(trim(new.estado)) <> 'activo' then
    return null;
  end if;

  if tg_op = 'UPDATE'
     and lower(trim(old.estado)) = 'activo'
     and new.fk_habitacion = old.fk_habitacion
     and new.fk_reserva = old.fk_reserva then
    return null;
  end if;

  -- FOR SHARE: a concurrent change of the dates or estado either finishes first
  -- (and its result is read here) or waits and then sees this room.
  select r.estado, r.fecha_entrada, r.fecha_salida
  into v_estado, v_desde, v_hasta
  from public.reservas r
  where r.tenant_id = new.tenant_id
    and r.id_reserva = new.fk_reserva
  for share;

  if lower(trim(v_estado)) in ('pendiente', 'confirmada', 'check-in') then
    perform public.fn_validar_solape_reserva(
      new.tenant_id, new.fk_reserva, array[new.fk_habitacion], v_desde, v_hasta);
  end if;

  return null;
end;
$$;

-- ─── reservas: the stay grows, moves or starts occupying ─────────────────────
create or replace function public.tg_fn_reserva_solape()
returns trigger
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ocupaba      boolean := lower(trim(old.estado)) in ('pendiente', 'confirmada', 'check-in');
  v_habitaciones bigint[];
begin
  if lower(trim(new.estado)) not in ('pendiente', 'confirmada', 'check-in') then
    return null;
  end if;

  -- Same or shorter stay: nothing new is taken.
  if v_ocupaba
     and new.fecha_entrada >= old.fecha_entrada
     and new.fecha_salida <= old.fecha_salida then
    return null;
  end if;

  select array_agg(d.fk_habitacion)
  into v_habitaciones
  from public.detalle_reservas d
  where d.tenant_id = new.tenant_id
    and d.fk_reserva = new.id_reserva
    and lower(trim(d.estado)) = 'activo';

  if v_habitaciones is null then
    return null;
  end if;

  if v_ocupaba then
    -- Only the nights it did not hold: before the old arrival, after the old departure.
    perform public.fn_validar_solape_reserva(
      new.tenant_id, new.id_reserva, v_habitaciones,
      new.fecha_entrada, least(new.fecha_salida, old.fecha_entrada),
      greatest(new.fecha_entrada, old.fecha_salida), new.fecha_salida);
  else
    perform public.fn_validar_solape_reserva(
      new.tenant_id, new.id_reserva, v_habitaciones, new.fecha_entrada, new.fecha_salida);
  end if;

  return null;
end;
$$;

revoke execute on function public.fn_validar_solape_reserva(bigint, bigint, bigint[], date, date, date, date)
  from public, anon, authenticated;
revoke execute on function public.tg_fn_detalle_reserva_solape() from public, anon, authenticated;
revoke execute on function public.tg_fn_reserva_solape()         from public, anon, authenticated;

drop trigger if exists detalle_reservas_sin_solape on public.detalle_reservas;
create trigger detalle_reservas_sin_solape
  after insert or update of fk_habitacion, fk_reserva, estado on public.detalle_reservas
  for each row execute function public.tg_fn_detalle_reserva_solape();

drop trigger if exists reservas_sin_solape on public.reservas;
create trigger reservas_sin_solape
  after update of fecha_entrada, fecha_salida, estado on public.reservas
  for each row execute function public.tg_fn_reserva_solape();

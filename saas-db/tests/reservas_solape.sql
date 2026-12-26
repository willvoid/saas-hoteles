-- ═══════════════════════════════════════════════════════════════════════════
-- Double booking suite (0034+)
-- ═══════════════════════════════════════════════════════════════════════════
-- Runs in one transaction that is rolled back at the end: it leaves nothing behind.
-- Concurrency is not covered here: it needs two sessions.
--
-- Requirements: migrations 0001-0034 and supabase/seed.sql applied.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/reservas_solape.sql
-- ═══════════════════════════════════════════════════════════════════════════

begin;

create schema t;
grant usage on schema t to public;

create function t.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is not true then
    raise exception 'FALLO: %', p_msg;
  end if;
  raise notice 'ok  - %', p_msg;
end $$;

create function t.actuar(p_auth text, p_tenant bigint) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_auth, 'role', 'authenticated',
                      'app_metadata', json_build_object('tenant_id', p_tenant))::text, true);
  execute 'set local role authenticated';
end $$;

create function t.anonimo() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

create function t.volver() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

-- The statement must succeed.
create function t.pasa(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise exception 'FALLO: % - % (%)', p_msg, sqlerrm, sqlstate;
  end;
  raise notice 'ok  - %', p_msg;
end $$;

-- The statement must fail with the given SQLSTATE and message fragment ('' = any).
create function t.falla(p_sql text, p_estado text, p_fragmento text, p_msg text) returns void language plpgsql as $$
declare v_fallo boolean := false;
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_estado then
      raise exception 'FALLO: % - se esperaba % y llego % (%)', p_msg, p_estado, sqlstate, sqlerrm;
    end if;
    if position(lower(p_fragmento) in lower(sqlerrm)) = 0 then
      raise exception 'FALLO: % - el mensaje "%" no contiene "%"', p_msg, sqlerrm, p_fragmento;
    end if;
    v_fallo := true;
  end;
  if not v_fallo then
    raise exception 'FALLO: % - la sentencia no fallo', p_msg;
  end if;
  raise notice 'ok  - % (%)', p_msg, p_estado;
end $$;

create function t.ocupada(p_sql text, p_msg text) returns void language sql as $$
  select t.falla(p_sql, '23P01', 'ya está reservada', p_msg)
$$;

create function t.g(p_clave text) returns text language sql as $$
  select current_setting('test.' || p_clave)
$$;

create function t.s(p_clave text, p_valor text) returns void language plpgsql as $$
begin
  perform set_config('test.' || p_clave, p_valor, true);
end $$;

-- Day n counted from today in the hotel.
create function t.d(p_n int) returns date language sql as $$
  select public.hoy_py() + p_n
$$;

-- Reservation of hotel `a` or `b`, created as superuser and stored under `p_clave`.
create function t.reserva(p_clave text, p_desde int, p_hasta int,
                          p_estado text default 'Confirmada', p_hotel text default 'a')
returns void language plpgsql as $$
declare v_id bigint;
begin
  insert into public.reservas
    (tenant_id, codigo_reserva, fecha_entrada, fecha_salida, estado, fk_cliente, fk_usuario, origen)
  values
    (t.g(p_hotel)::bigint, '', t.d(p_desde), t.d(p_hasta), p_estado,
     t.g(p_hotel || '_cli')::bigint, t.g(p_hotel || '_admin_id')::bigint, 'Recepcion')
  returning id_reserva into v_id;
  perform t.s(p_clave, v_id::text);
end $$;

-- INSERT of a room into a reservation, as SQL text (run by the current role).
create function t.alta(p_reserva text, p_hab text, p_hotel text default 'a', p_estado text default 'Activo')
returns text language sql as $$
  select format(
    'insert into public.detalle_reservas
       (tenant_id, fk_reserva, fk_habitacion, fk_tarifa, precio_unitario, subtotal, estado)
     values (%s, %s, %s, %s, 100000, 100000, %L)',
    t.g(p_hotel), t.g(p_reserva), t.g(p_hab), t.g(p_hotel || '_tarifa'), p_estado)
$$;

create function t.detalle(p_reserva text) returns bigint language sql as $$
  select min(id_detalle) from public.detalle_reservas where fk_reserva = t.g(p_reserva)::bigint
$$;

create function t.cambiar_fechas(p_reserva text, p_desde int, p_hasta int) returns text language sql as $$
  select format('update public.reservas set fecha_entrada = %L, fecha_salida = %L where id_reserva = %s',
                t.d(p_desde), t.d(p_hasta), t.g(p_reserva))
$$;

create function t.cambiar_estado(p_reserva text, p_estado text) returns text language sql as $$
  select format('update public.reservas set estado = %L where id_reserva = %s', p_estado, t.g(p_reserva))
$$;

-- ─── Fixtures: hotel `a` (admin and reception, 4 rooms) and `b` (1 room) ─────
do $$
declare
  v_contrib bigint := (select min(id_tipo_contribuyente) from public.tipo_contribuyente);
  v_regimen bigint := (select min(id_regimen) from public.tipo_regimen);
  v_h text; v_i int := 0; v_u uuid; v_res jsonb; v_t bigint; v_cli bigint;
  v_edif bigint; v_piso bigint; v_tipo bigint; v_tarifa bigint; v_hab bigint; v_n int;
begin
  foreach v_h in array array['a', 'b'] loop
    v_i := v_i + 1;
    v_u := gen_random_uuid();
    insert into auth.users (id, email) values (v_u, 'solape-' || v_h || '@a.test');
    v_res := public.fn_provision_tenant(jsonb_build_object(
      'tenant', jsonb_build_object('nombre', 'Hotel solape ' || v_h, 'slug', 'solape-' || v_h),
      'admin', jsonb_build_object('auth_id', v_u, 'nombre', 'Admin', 'documento', 'S' || v_i, 'fk_tipo_doc', 1),
      'empresa', jsonb_build_object('ruc', '8500000' || v_i || '-1', 'razon_social', 'Hotel S',
                                    'fk_contribuyente', v_contrib, 'fk_regimen', v_regimen),
      'establecimiento', jsonb_build_object('direccion', 'Calle', 'fk_barrio', 1)));
    v_t := (v_res ->> 'tenant_id')::bigint;
    perform public.fn_activar_plan(v_t, 'pro', 'mensual', null, 'test-solape-' || v_h);
    perform t.s(v_h, v_t::text);
    perform t.s(v_h || '_admin', v_u::text);
    perform t.s(v_h || '_admin_id', (select id_usuario::text from public.usuario where tenant_id = v_t and auth_id = v_u));
    insert into public.clientes (tenant_id, razon_social, documento, celular, es_proveedor_del_estado)
      values (v_t, 'Huesped ' || v_h, 'CI-' || v_h, '0981', false) returning id_cliente into v_cli;
    perform t.s(v_h || '_cli', v_cli::text);

    insert into public.edificios (tenant_id, nombre, estado, fk_sucursal)
      values (v_t, 'Edificio', 'Activo', (v_res ->> 'id_establecimiento')::bigint) returning id into v_edif;
    insert into public.pisos (tenant_id, numero, estado, fk_edificio)
      values (v_t, 1, 'Activo', v_edif) returning id into v_piso;
    insert into public.tipo_habitacion (tenant_id, nombre, descripcion, capacidad)
      values (v_t, 'Doble', 'Habitacion doble', 2) returning id into v_tipo;
    perform t.s(v_h || '_tipo', v_tipo::text);
    insert into public.tarifas (tenant_id, nombre, precio_base, estado, fk_tipo_habitacion, fecha_inicio)
      values (v_t, 'Base', 100000, 'Activa', v_tipo, date '2020-01-01') returning id into v_tarifa;
    perform t.s(v_h || '_tarifa', v_tarifa::text);

    for v_n in 1 .. (case v_h when 'a' then 4 else 1 end) loop
      insert into public.habitaciones (tenant_id, numero_habitacion, fk_tipo_habitacion, fk_piso)
        values (v_t, 100 * v_i + v_n, v_tipo, v_piso) returning id into v_hab;
      perform t.s(v_h || '_h' || v_n, v_hab::text);
    end loop;
  end loop;

  v_u := gen_random_uuid();
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  values (v_u, 'solape-rec@a.test',
          jsonb_build_object('tenant_id', t.g('a')::bigint, 'fk_cargo',
            (select id_cargo from public.cargo where lower(cargo) = 'recepcionista' limit 1)),
          jsonb_build_object('nombre', 'Recepcion', 'documento', 'S-REC', 'fk_tipo_doc', 1));
  perform t.s('a_rec', v_u::text);
end $$;

-- ═══ Adding a room to a reservation (as reception, under RLS) ════════════════
do $$
begin
  perform t.reserva('r1', 10, 13);
  perform t.reserva('solapa', 12, 14);
  perform t.reserva('dentro', 11, 12, 'Pendiente');
  perform t.reserva('cubre', 9, 20, 'Check-in');
  perform t.reserva('sale_ese_dia', 8, 10);
  perform t.reserva('entra_ese_dia', 13, 15);
  perform t.reserva('cancelada', 10, 13, 'Cancelada');
  perform t.reserva('salio', 10, 13, 'Check-out');
  perform t.reserva('inactiva', 10, 13);
  perform t.reserva('rb', 10, 13, 'Confirmada', 'b');

  perform t.actuar(t.g('a_rec'), t.g('a')::bigint);
  perform t.pasa(t.alta('r1', 'a_h1'), 'la primera reserva toma la habitacion');
  perform t.ocupada(t.alta('solapa', 'a_h1'), 'se rechaza un solape parcial');
  perform t.ocupada(t.alta('dentro', 'a_h1'), 'se rechaza una estadia contenida (Pendiente)');
  perform t.ocupada(t.alta('cubre', 'a_h1'), 'se rechaza una estadia que la cubre (Check-in)');
  perform t.pasa(t.alta('sale_ese_dia', 'a_h1'), 'salida el dia en que entra la otra');
  perform t.pasa(t.alta('entra_ese_dia', 'a_h1'), 'entrada el dia en que sale la otra');
  perform t.pasa(t.alta('solapa', 'a_h2'), 'otra habitacion en las mismas fechas');
  perform t.pasa(t.alta('cancelada', 'a_h1'), 'una reserva cancelada no ocupa');
  perform t.pasa(t.alta('salio', 'a_h1'), 'una reserva en check-out no ocupa');
  perform t.pasa(t.alta('inactiva', 'a_h1', 'a', 'INACTIVO'), 'un detalle inactivo no ocupa');
  perform t.volver();

  perform t.actuar(t.g('b_admin'), t.g('b')::bigint);
  perform t.pasa(t.alta('rb', 'b_h1', 'b'), 'otro hotel no se ve afectado');
  perform t.volver();
end $$;

-- Free text with any casing and padding still blocks.
do $$
begin
  perform t.reserva('mayus', 30, 33, '  CONFIRMADA ');
  perform t.reserva('otra', 31, 32);
  perform t.pasa(t.alta('mayus', 'a_h1', 'a', 'ACTIVO'), 'reserva con estado en mayusculas');
  perform t.ocupada(t.alta('otra', 'a_h1'), 'el estado se compara sin mayusculas ni espacios');
end $$;

-- ═══ Changing a detail row ═══════════════════════════════════════════════════
do $$
begin
  perform t.actuar(t.g('a_rec'), t.g('a')::bigint);
  perform t.ocupada(format('update public.detalle_reservas set fk_habitacion = %s where id_detalle = %s',
    t.g('a_h1'), t.detalle('solapa')), 'no se puede mover a una habitacion ocupada');
  perform t.ocupada(format('update public.detalle_reservas set estado = ''Activo'' where id_detalle = %s',
    t.detalle('inactiva')), 'no se puede reactivar un detalle que solapa');
  perform t.pasa(format('update public.detalle_reservas set subtotal = 1, precio_unitario = 1 where id_detalle = %s',
    t.detalle('r1')), 'cambiar el precio no revalida');
  perform t.pasa(format('update public.detalle_reservas set fk_habitacion = %s where id_detalle = %s',
    t.g('a_h3'), t.detalle('solapa')), 'se puede mover a una habitacion libre');
  perform t.pasa(format('update public.detalle_reservas set fk_habitacion = %s where id_detalle = %s',
    t.g('a_h2'), t.detalle('solapa')), 'y volver');
  perform t.volver();

  perform t.reserva('ocupante', 40, 43);
  perform t.reserva('destino', 40, 43);
  perform t.reserva('origen', 50, 52);
  perform t.pasa(t.alta('ocupante', 'a_h2'), 'habitacion 2 ocupada en fechas 40-43');
  perform t.pasa(t.alta('origen', 'a_h2'), 'la misma habitacion, libre en fechas 50-52');
  perform t.ocupada(format('update public.detalle_reservas set fk_reserva = %s where id_detalle = %s',
    t.g('destino'), t.detalle('origen')), 'no se puede pasar el detalle a una reserva cuyas fechas chocan');
end $$;

-- ═══ Changing the reservation dates or estado ════════════════════════════════
do $$
begin
  perform t.actuar(t.g('a_rec'), t.g('a')::bigint);
  perform t.ocupada(t.cambiar_fechas('r1', 10, 14), 'no se puede extender la salida sobre otra reserva');
  perform t.ocupada(t.cambiar_fechas('r1', 9, 13), 'no se puede adelantar la entrada sobre otra reserva');
  perform t.ocupada(t.cambiar_fechas('r1', 30, 33), 'no se puede mudar la estadia a fechas tomadas');
  perform t.pasa(t.cambiar_fechas('r1', 11, 12), 'acortar la estadia');
  perform t.pasa(t.cambiar_fechas('r1', 10, 13), 'recuperar noches libres');
  perform t.pasa(t.cambiar_fechas('r1', 60, 63), 'mudar a fechas libres');
  perform t.pasa(t.cambiar_fechas('r1', 10, 13), 'volver a fechas libres');
  perform t.ocupada(t.cambiar_estado('cancelada', 'Confirmada'), 'reactivar una cancelada no puede solapar');
  perform t.ocupada(t.cambiar_estado('salio', 'Check-in'), 'reabrir un check-out no puede solapar');
  perform t.pasa(t.cambiar_estado('r1', 'Cancelada'), 'cancelar siempre se permite');
  perform t.pasa(t.cambiar_estado('cancelada', 'Confirmada'), 'ahora la otra puede reactivarse');
  perform t.ocupada(t.cambiar_estado('r1', 'Confirmada'), 'y la primera ya no');
  perform t.volver();
end $$;

-- ═══ Pre-existing overlapping data ═══════════════════════════════════════════
do $$
declare v_res jsonb;
begin
  perform t.reserva('v1', 0, 3);
  perform t.reserva('v2', 1, 4);
  perform t.reserva('tercera', 6, 8);

  -- Loaded with triggers off, as data written before 0034.
  set local session_replication_role = replica;
  execute t.alta('v1', 'a_h4');
  execute t.alta('v2', 'a_h4');
  set local session_replication_role = origin;
  execute t.alta('tercera', 'a_h4');

  perform t.actuar(t.g('a_rec'), t.g('a')::bigint);
  perform t.pasa(t.cambiar_estado('v2', 'Pendiente'), 'datos solapados: cambiar entre estados que ocupan');
  perform t.pasa(format('update public.reservas set observaciones = ''x'' where id_reserva = %s', t.g('v1')),
                 'datos solapados: editar otro campo');
  perform t.pasa(t.cambiar_fechas('v1', 0, 3), 'datos solapados: guardar las mismas fechas');
  perform t.pasa(t.cambiar_fechas('v2', 1, 3), 'datos solapados: acortar');
  perform t.pasa(t.cambiar_fechas('v2', 1, 5), 'datos solapados: extender sobre noches libres');
  perform t.ocupada(t.cambiar_fechas('v2', 1, 7), 'datos solapados: extender sobre una tercera reserva');
  perform t.pasa(format('update public.detalle_reservas set subtotal = 2 where id_detalle = %s', t.detalle('v2')),
                 'datos solapados: ajustar el subtotal');

  v_res := public.checkin_con_recargo(t.g('v1')::bigint, 0, 'prueba', true);
  perform t.ok(v_res ->> 'estado' = 'Check-in', 'datos solapados: check-in por RPC');
  v_res := public.checkout_con_recargo(t.g('v1')::bigint, 0, 'prueba', true);
  perform t.ok(v_res ->> 'estado' = 'Check-out', 'datos solapados: check-out por RPC');
  perform t.pasa(format('update public.detalle_reservas set estado = ''INACTIVO'' where id_detalle = %s', t.detalle('v2')),
                 'datos solapados: quitar la habitacion');
  perform t.volver();
end $$;

-- ═══ RLS, other tenants and privileges ═══════════════════════════════════════
do $$
declare v_fn record;
begin
  perform t.reserva('intrusa', 10, 13, 'Confirmada', 'b');
  perform t.actuar(t.g('a_rec'), t.g('a')::bigint);
  -- Hotel b's room is taken on those dates: the answer must be the RLS one,
  -- never the occupancy one.
  perform t.falla(t.alta('intrusa', 'b_h1', 'b'), '42501', 'row-level security',
                  'no se puede sondear la ocupacion de otro hotel');
  perform t.volver();

  for v_fn in
    select p.oid, p.proname, p.prosecdef, p.proconfig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like '%solape%'
  loop
    perform t.ok(not has_function_privilege('authenticated', v_fn.oid, 'execute')
                 and not has_function_privilege('anon', v_fn.oid, 'execute'),
                 v_fn.proname || ' no se puede llamar desde la API');
    perform t.ok(v_fn.prosecdef and v_fn.proconfig @> array['search_path=public'],
                 v_fn.proname || ' es definer con search_path fijo');
  end loop;
  perform t.ok((select count(*) from pg_trigger where tgname like '%solape%' and not tgisinternal) = 2,
               'hay una guarda en reservas y otra en detalle_reservas');
end $$;

-- ═══ Public booking keeps working with the guard ═════════════════════════════
do $$
declare v_res jsonb; v_payload jsonb; v_hab jsonb;
begin
  v_hab := jsonb_build_object('fk_tipo_habitacion', t.g('a_tipo')::bigint, 'cantidad_adultos', 1);
  v_payload := jsonb_build_object(
    'fecha_entrada', t.d(100), 'fecha_salida', t.d(102),
    'cliente', jsonb_build_object('documento', 'WEB-S', 'razon_social', 'Web', 'celular', '0981',
                                  'fk_tipo_documento', 1),
    'detalles', jsonb_build_array(v_hab, v_hab, v_hab, v_hab));

  perform t.anonimo();
  v_res := public.fn_registrar_reserva_landing('solape-a', v_payload);
  perform t.ok((v_res ->> 'success')::boolean, 'la landing reserva las cuatro habitaciones: ' || v_res::text);
  v_res := public.fn_registrar_reserva_landing('solape-a',
    v_payload || jsonb_build_object('detalles', jsonb_build_array(v_hab)));
  perform t.ok((v_res ->> 'error_message') like 'Sobrecupo%', 'la landing sigue avisando el sobrecupo');
  perform t.volver();
end $$;

rollback;

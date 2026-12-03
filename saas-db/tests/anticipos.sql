-- ═══════════════════════════════════════════════════════════════════════════
-- Advance payments suite (anticipos, 0032+)
-- ═══════════════════════════════════════════════════════════════════════════
-- Runs in one transaction that is rolled back at the end: it leaves nothing behind.
--
-- Requirements: migrations 0001-0033 and supabase/seed.sql applied.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/anticipos.sql
--
-- Later tasks append their sections right BEFORE the `FIN` marker at the end.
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

create function t.cuenta(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute p_sql into n;
  return n;
end $$;

create function t.g(p_clave text) returns text language sql as $$
  select current_setting('test.' || p_clave)
$$;

create function t.s(p_clave text, p_valor text) returns void language plpgsql as $$
begin
  perform set_config('test.' || p_clave, p_valor, true);
end $$;

-- Call of the register RPC as SQL text (executed by the role that runs t.falla).
create function t.registrar(p_reserva text, p_monto text, p_turno text, p_modo text default null)
returns text language sql as $$
  select format('select public.registrar_anticipo(%s, %s, %s, %s, null)',
                p_reserva, p_monto, coalesce(p_modo, t.g('efectivo')), p_turno)
$$;

create function t.anular(p_id text, p_motivo text) returns text language sql as $$
  select format('select public.anular_anticipo(%s, %L)', p_id, p_motivo)
$$;

-- Net movement (debe - haber) of an account key, or account id, in an origin.
create function t.mov(p_tipo text, p_origen bigint, p_clave text) returns numeric language sql as $$
  select coalesce(sum(d.debe - d.haber), 0)
  from public.asientos a
  join public.detalle_asientos d on d.tenant_id = a.tenant_id and d.fk_asientos = a.id
  join public.cuentas_contables c on c.tenant_id = d.tenant_id and c.id = d.fk_cuenta_contables
  where a.origen_tipo = p_tipo and a.fk_origen = p_origen and c.clave = p_clave
$$;

create function t.mov_cta(p_tipo text, p_origen bigint, p_cuenta bigint) returns numeric language sql as $$
  select coalesce(sum(d.debe - d.haber), 0)
  from public.asientos a
  join public.detalle_asientos d on d.tenant_id = a.tenant_id and d.fk_asientos = a.id
  where a.origen_tipo = p_tipo and a.fk_origen = p_origen and d.fk_cuenta_contables = p_cuenta
$$;

-- Reservation of a hotel, created as superuser.
create function t.reserva(p_hotel text, p_estado text default 'Confirmada') returns bigint language plpgsql as $$
declare v_id bigint;
begin
  insert into public.reservas
    (tenant_id, codigo_reserva, fecha_entrada, fecha_salida, estado, fk_cliente, fk_usuario, origen)
  values
    (t.g(p_hotel)::bigint, '', public.hoy_py(), public.hoy_py() + 2, p_estado, t.g(p_hotel || '_cli')::bigint,
     t.g(p_hotel || '_admin_id')::bigint, 'Recepcion')
  returning id_reserva into v_id;
  return v_id;
end $$;

-- Open shift of a user. p_nro = 1 uses the caja of the provisioning.
create function t.turno(p_hotel text, p_usuario bigint, p_nro int) returns bigint language plpgsql as $$
declare v_t bigint := t.g(p_hotel)::bigint; v_caja bigint; v_turno bigint;
begin
  if p_nro = 1 then
    select id_caja into v_caja from public.caja where tenant_id = v_t order by id_caja limit 1;
  else
    insert into public.caja (tenant_id, nro_caja, fk_establecimientos)
      values (v_t, p_nro, t.g(p_hotel || '_estab')::bigint) returning id_caja into v_caja;
  end if;
  insert into public.apertura_cierre_caja (tenant_id, monto_inicial, monto_final, fk_usuario, fk_caja)
    values (v_t, 0, 0, p_usuario, v_caja) returning id_turno into v_turno;
  return v_turno;
end $$;

-- ─── Fixtures: hotel `a` (pro, full staff), `b` (pro) and `c` (basico) ───────
do $$
declare
  v_contrib bigint := (select min(id_tipo_contribuyente) from public.tipo_contribuyente);
  v_regimen bigint := (select min(id_regimen) from public.tipo_regimen);
  v_h text; v_plan text; v_i int := 0; v_u uuid; v_res jsonb; v_t bigint; v_cargo text; v_cli bigint;
begin
  -- Hotel `a` needs four cajas for its shift fixtures; the pro plan allows three.
  update public.planes set max_cajas = null where codigo = 'pro';

  foreach v_h in array array['a', 'b', 'c'] loop
    v_i := v_i + 1;
    v_plan := case when v_h = 'c' then 'basico' else 'pro' end;
    v_u := gen_random_uuid();
    insert into auth.users (id, email) values (v_u, 'ant-' || v_h || '@a.test');
    v_res := public.fn_provision_tenant(jsonb_build_object(
      'tenant', jsonb_build_object('nombre', 'Hotel anticipo ' || v_h, 'slug', 'anticipo-' || v_h),
      'admin', jsonb_build_object('auth_id', v_u, 'nombre', 'Admin', 'documento', 'N' || v_i, 'fk_tipo_doc', 1),
      'empresa', jsonb_build_object('ruc', '8400000' || v_i || '-1', 'razon_social', 'Hotel N',
                                    'fk_contribuyente', v_contrib, 'fk_regimen', v_regimen),
      'establecimiento', jsonb_build_object('direccion', 'Calle', 'fk_barrio', 1)));
    v_t := (v_res ->> 'tenant_id')::bigint;
    perform public.fn_activar_plan(v_t, v_plan, 'mensual', null, 'test-ant-' || v_h);
    perform t.s(v_h, v_t::text);
    perform t.s(v_h || '_admin', v_u::text);
    perform t.s(v_h || '_estab', v_res ->> 'id_establecimiento');
    perform t.s(v_h || '_admin_id', (select id_usuario::text from public.usuario where tenant_id = v_t and auth_id = v_u));
    insert into public.clientes (tenant_id, razon_social, documento, celular, es_proveedor_del_estado)
      values (v_t, 'Huesped ' || v_h, 'CI-' || v_h, '0981', false) returning id_cliente into v_cli;
    perform t.s(v_h || '_cli', v_cli::text);
  end loop;

  -- Staff of hotel a.
  foreach v_cargo in array array['gerente', 'recepcionista', 'limpiador'] loop
    v_u := gen_random_uuid();
    insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
    values (v_u, 'ant-' || v_cargo || '@a.test',
            jsonb_build_object('tenant_id', t.g('a')::bigint, 'fk_cargo',
              (select id_cargo from public.cargo where lower(cargo) = v_cargo limit 1)),
            jsonb_build_object('nombre', v_cargo, 'documento', 'N-' || v_cargo, 'fk_tipo_doc', 1));
    perform t.s('a_' || v_cargo, v_u::text);
    perform t.s('a_' || v_cargo || '_id', (select id_usuario::text from public.usuario where auth_id = v_u));
  end loop;

  perform t.s('efectivo', (select id_modo_pago::text from public.modo_pago where descripcion = 'Efectivo'));
  perform t.s('tarjeta', (select id_modo_pago::text from public.modo_pago where descripcion = 'Tarjeta'));
  perform t.s('turno_rec', t.turno('a', t.g('a_recepcionista_id')::bigint, 1)::text);
  perform t.s('turno_ger', t.turno('a', t.g('a_gerente_id')::bigint, 2)::text);
  perform t.s('turno_admin', t.turno('a', t.g('a_admin_id')::bigint, 3)::text);
  perform t.s('turno_b', t.turno('b', t.g('b_admin_id')::bigint, 1)::text);
  perform t.s('turno_c', t.turno('c', t.g('c_admin_id')::bigint, 1)::text);
  perform t.s('r1', t.reserva('a')::text);
  perform t.s('rb', t.reserva('b')::text);
  perform t.s('rc', t.reserva('c')::text);
end $$;

-- ═══ T2 · 0032 tables, account, origins, register and annul ═════════════════

-- ─── Structure and privileges ────────────────────────────────────────────────
do $$
declare v_tab text; v_priv text;
begin
  foreach v_tab in array array['anticipos', 'anticipo_movimientos'] loop
    perform t.ok((select relrowsecurity from pg_class where oid = ('public.' || v_tab)::regclass), v_tab || ' tiene RLS');
    perform t.ok(has_table_privilege('authenticated', 'public.' || v_tab, 'select')
                 and not has_table_privilege('anon', 'public.' || v_tab, 'select'),
                 v_tab || ': authenticated lee y anon no');
    foreach v_priv in array array['insert', 'update', 'delete', 'truncate'] loop
      perform t.ok(not has_table_privilege('authenticated', 'public.' || v_tab, v_priv),
                   v_tab || ': authenticated no tiene ' || v_priv);
    end loop;
    perform t.ok((select count(*) = 1 and min(cmd) = 'SELECT' from pg_policies
                  where schemaname = 'public' and tablename = v_tab),
                 v_tab || ' solo tiene la policy de lectura');
  end loop;
  perform t.ok(has_function_privilege('authenticated', 'public.registrar_anticipo(bigint,numeric,bigint,bigint,text)', 'execute')
               and has_function_privilege('authenticated', 'public.anular_anticipo(bigint,text)', 'execute')
               and not has_function_privilege('anon', 'public.registrar_anticipo(bigint,numeric,bigint,bigint,text)', 'execute')
               and not has_function_privilege('anon', 'public.anular_anticipo(bigint,text)', 'execute'),
               'las RPC son solo para authenticated');
  perform t.ok(not has_function_privilege('authenticated', 'public.fn_contabilizar(bigint,date,bigint,text,text,bigint,jsonb)', 'execute')
               and not has_function_privilege('authenticated', 'public.fn_contabilizar_reverso(bigint,text,bigint,date)', 'execute')
               and not has_function_privilege('authenticated', 'public.fn_asegurar_cuenta_anticipos(bigint)', 'execute'),
               'las funciones internas siguen sin EXECUTE para el cliente');
end $$;

-- ─── Account ANTICIPOS_CLIENTES ──────────────────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint;
  v_cta public.cuentas_contables; v_prov public.cuentas_contables; v_total bigint;
begin
  perform t.ok(exists (select 1 from public.cuentas_contables c join public.tenants h on h.id = c.tenant_id
                       where h.slug = 'plantilla-base' and c.clave = 'ANTICIPOS_CLIENTES'),
               'la plantilla del plan de cuentas tiene ANTICIPOS_CLIENTES');
  select * into v_cta from public.cuentas_contables where tenant_id = v_a and clave = 'ANTICIPOS_CLIENTES';
  select * into v_prov from public.cuentas_contables where tenant_id = v_a and clave = 'CXP_PROVEEDORES';
  perform t.ok(v_cta.imputable and v_cta.activo and v_cta.codigo = '2.1.03'
               and v_cta.fk_cuenta_padre = v_prov.fk_cuenta_padre and v_cta.fk_tipo_cuenta = v_prov.fk_tipo_cuenta,
               'un hotel nuevo nace con la cuenta, de Pasivo, junto a Proveedores');

  -- Backfill: an occupied code is skipped and a second run changes nothing.
  delete from public.cuentas_contables where id = v_cta.id;
  insert into public.cuentas_contables (tenant_id, nombre, codigo, fk_tipo_cuenta, imputable, fk_cuenta_padre)
    values (v_a, 'Cuenta propia', '2.1.03', v_prov.fk_tipo_cuenta, true, v_prov.fk_cuenta_padre);
  perform public.fn_asegurar_cuenta_anticipos(v_a);
  perform t.ok((select codigo from public.cuentas_contables where tenant_id = v_a and clave = 'ANTICIPOS_CLIENTES') = '2.1.04',
               'el backfill usa el proximo codigo libre bajo el padre de Proveedores');
  v_total := t.cuenta('select count(*) from public.cuentas_contables');
  perform public.fn_asegurar_cuenta_anticipos(v_a);
  perform t.ok(t.cuenta('select count(*) from public.cuentas_contables') = v_total, 'el backfill es idempotente');

  -- Hotel c loses its whole chart: it must keep working without a ledger.
  delete from public.cuentas_fondos where tenant_id = t.g('c')::bigint;
  delete from public.categorias_finanzas where tenant_id = t.g('c')::bigint;
  delete from public.cuentas_contables where tenant_id = t.g('c')::bigint;
  perform public.fn_asegurar_cuenta_anticipos(t.g('c')::bigint);
  perform t.ok(t.cuenta(format('select count(*) from public.cuentas_contables where tenant_id = %s', t.g('c'))) = 0,
               'un hotel sin plan de cuentas no recibe la cuenta suelta');
end $$;

-- ─── Ledger origins ──────────────────────────────────────────────────────────
do $$
declare v_a bigint := t.g('a')::bigint; v_tipo text; v_i int := 0;
begin
  foreach v_tipo in array array['anticipo', 'anticipo_anulacion', 'anticipo_devolucion', 'anticipo_retencion'] loop
    v_i := v_i + 1;
    perform public.fn_contabilizar(v_a, public.hoy_py(), t.g('a_estab')::bigint, 'Prueba de origen', v_tipo,
      -v_i, '[{"clave":"ANTICIPOS_CLIENTES","debe":1},{"clave":"OTROS_INGRESOS","haber":1}]'::jsonb);
    perform t.ok(t.mov(v_tipo, -v_i, 'ANTICIPOS_CLIENTES') = 1, 'el diario acepta el origen ' || v_tipo);
  end loop;
  perform public.fn_contabilizar_reverso(v_a, 'anticipo', -1, public.hoy_py());
  perform t.ok(t.mov('anticipo_anulacion', -1, 'ANTICIPOS_CLIENTES') = -1, 'el origen anticipo admite reverso');
  perform t.falla(format('select public.fn_contabilizar_reverso(%s, ''anticipo_retencion'', -4, null)', v_a),
                  '23514', 'no admite reverso', 'las retenciones no se revierten');
end $$;

-- ─── Register: happy path, numbering and entries ─────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_r1 bigint := t.g('r1')::bigint;
  v_x public.anticipos; v_y public.anticipos; v_z public.anticipos;
  v_caja_cta bigint; v_banco bigint; v_banco_cta bigint;
begin
  select f.fk_cuenta_contable into v_caja_cta
  from public.apertura_cierre_caja x
  join public.cuentas_fondos f on f.tenant_id = x.tenant_id and f.fk_caja = x.fk_caja
  where x.id_turno = t.g('turno_rec')::bigint;

  perform t.actuar(t.g('a_recepcionista'), v_a);
  v_x := public.registrar_anticipo(v_r1, 300000, t.g('efectivo')::bigint, t.g('turno_rec')::bigint, '  Sena  ');
  perform t.volver();

  perform t.ok((v_x.tenant_id, v_x.nro_recibo, v_x.monto, v_x.saldo, v_x.estado)
               = (v_a, 1::bigint, 300000::numeric, 300000::numeric, 'REGISTRADO'::text),
               'recepcion registra el recibo 1 con saldo igual al monto');
  perform t.ok((v_x.fecha, v_x.fk_reserva, v_x.fk_cliente, v_x.fk_establecimientos, v_x.fk_turno,
                v_x.fk_modo_pago, v_x.fk_usuario, v_x.observacion)
               = (public.hoy_py(), v_r1, t.g('a_cli')::bigint, t.g('a_estab')::bigint, t.g('turno_rec')::bigint,
                  t.g('efectivo')::bigint, t.g('a_recepcionista_id')::bigint, 'Sena'::text),
               'fecha de Asuncion, cliente de la reserva, establecimiento de la caja y usuario del turno');
  perform t.ok(t.mov_cta('anticipo', v_x.id, v_caja_cta) = 300000
               and t.mov('anticipo', v_x.id, 'ANTICIPOS_CLIENTES') = -300000,
               'asiento: debe el fondo de la caja, haber ANTICIPOS_CLIENTES');

  -- Mapped payment method goes to its fund; admin and gerente also register.
  insert into public.cuentas_fondos (tenant_id, nombre, tipo) values (v_a, 'Banco', 'banco')
    returning id, fk_cuenta_contable into v_banco, v_banco_cta;
  insert into public.medios_pago_fondo (tenant_id, fk_modo_pago, fk_fondo) values (v_a, t.g('tarjeta')::bigint, v_banco);
  perform t.actuar(t.g('a_gerente'), v_a);
  v_y := public.registrar_anticipo(v_r1, 100000, t.g('tarjeta')::bigint, t.g('turno_ger')::bigint, null);
  perform t.volver();
  perform t.actuar(t.g('a_admin'), v_a);
  v_z := public.registrar_anticipo(v_r1, 50000, t.g('efectivo')::bigint, t.g('turno_admin')::bigint, '');
  perform t.volver();
  perform t.ok(v_y.nro_recibo = 2 and v_z.nro_recibo = 3 and v_z.observacion is null,
               'gerente y admin registran; la numeracion es secuencial');
  perform t.ok(t.mov_cta('anticipo', v_y.id, v_banco_cta) = 100000, 'el modo de pago mapeado va a su fondo');
  perform t.s('x', v_x.id::text);
  perform t.s('y', v_y.id::text);

  perform t.actuar(t.g('b_admin'), t.g('b')::bigint);
  v_z := public.registrar_anticipo(t.g('rb')::bigint, 10000, t.g('efectivo')::bigint, t.g('turno_b')::bigint, null);
  perform t.volver();
  perform t.ok(v_z.nro_recibo = 1, 'cada hotel tiene su propia numeracion');
  perform t.s('xb', v_z.id::text);
end $$;

-- ─── Hotel without chart ─────────────────────────────────────────────────────
do $$
declare v_x public.anticipos;
begin
  perform t.actuar(t.g('c_admin'), t.g('c')::bigint);
  v_x := public.registrar_anticipo(t.g('rc')::bigint, 20000, t.g('efectivo')::bigint, t.g('turno_c')::bigint, null);
  v_x := public.anular_anticipo(v_x.id, 'Error de carga');
  perform t.volver();
  perform t.ok(v_x.estado = 'ANULADO'
               and t.cuenta(format('select count(*) from public.asientos where tenant_id = %s', t.g('c'))) = 0,
               'un hotel sin plan de cuentas registra y anula sin asiento');
end $$;

-- ─── Register: rejections ────────────────────────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_r1 text := t.g('r1'); v_turno text := t.g('turno_rec');
  v_cancelada bigint := t.reserva('a', 'Cancelada');
  v_facturada bigint := t.reserva('a'); v_folio bigint; v_factura bigint;
  v_pendiente bigint := t.reserva('a', 'Pendiente');
  v_cerrado bigint;
begin
  insert into public.folios (tenant_id, fk_reserva, estado) values (v_a, v_facturada, 'cerrado')
    returning id_folio into v_folio;
  insert into public.facturas
    (tenant_id, fk_cliente, condicion_venta, total_gravado_10, total_gravado_5, total_exenta, total_iva,
     total_general, observacion, fk_monedas, fk_establecimientos, fk_modo_pago, fk_tipo_factura,
     nro_secuencial, fk_turno, efectivo, vuelto, fk_inmueble, fk_folio)
  values
    (v_a, t.g('a_cli')::bigint, 1, 11000, 0, 0, 1000, 11000, '', (select min(id_monedas) from public.monedas),
     t.g('a_estab')::bigint, t.g('efectivo')::bigint, (select min(id_tipo_factura) from public.tipo_factura),
     9001, v_turno::bigint, 11000, 0, 1, v_folio)
  returning id_factura into v_factura;

  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(t.registrar(v_r1, '0', v_turno), '23514', 'monto', 'monto cero');
  perform t.falla(t.registrar(v_r1, '-5', v_turno), '23514', 'monto', 'monto negativo');
  perform t.falla(t.registrar(v_r1, '10.5', v_turno), '23514', 'entero', 'monto con decimales');
  perform t.falla(t.registrar(v_r1, 'null', v_turno), '23514', 'monto', 'monto nulo');
  perform t.falla(t.registrar(v_r1, '100', v_turno, 'null'), '23514', 'modo de pago', 'sin modo de pago');
  perform t.falla(t.registrar(v_r1, '100', v_turno, '-1'), '23503', '', 'modo de pago inexistente');
  perform t.falla(t.registrar(v_r1, '100', t.g('turno_ger')), '55000', 'turno', 'turno de otro usuario');
  perform t.falla(t.registrar(v_r1, '100', t.g('turno_b')), '55000', 'turno', 'turno de otro hotel');
  perform t.falla(t.registrar(v_r1, '100', 'null'), '55000', 'turno', 'sin turno');
  perform t.falla(t.registrar(t.g('rb'), '100', v_turno), 'P0002', 'reserva', 'reserva de otro hotel');
  perform t.falla(t.registrar(v_cancelada::text, '100', v_turno), '55000', 'cancelada', 'reserva cancelada');
  perform t.falla(t.registrar(v_facturada::text, '100', v_turno), '55000', 'factura', 'reserva ya facturada');
  perform public.registrar_anticipo(v_pendiente, 100, t.g('efectivo')::bigint, v_turno::bigint, null);
  perform t.ok(true, 'una reserva pendiente (antes del check-in) acepta anticipos');
  perform t.volver();

  update public.facturas set estado = 'ANULADA' where id_factura = v_factura;
  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform public.registrar_anticipo(v_facturada, 100, t.g('efectivo')::bigint, v_turno::bigint, null);
  perform t.ok(true, 'con la factura anulada la reserva vuelve a aceptar anticipos');
  perform t.volver();

  perform t.actuar(t.g('a_limpiador'), v_a);
  perform t.falla(t.registrar(v_r1, '100', v_turno), '42501', 'permiso', 'el limpiador no registra');
  perform t.volver();

  update public.usuario set estado = 'Inactivo' where id_usuario = t.g('a_recepcionista_id')::bigint;
  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(t.registrar(v_r1, '100', v_turno), '42501', 'acceso', 'un usuario inactivo no registra');
  perform t.volver();
  update public.usuario set estado = 'Activo' where id_usuario = t.g('a_recepcionista_id')::bigint;

  -- A forged tenant claim resolves no identity.
  perform t.actuar(t.g('b_admin'), v_a);
  perform t.falla(t.registrar(v_r1, '100', v_turno), '42501', 'acceso', 'otro hotel no se hace pasar por este');
  perform t.volver();

  perform t.anonimo();
  perform t.falla(t.registrar(v_r1, '100', v_turno), '42501', '', 'anon no ejecuta registrar_anticipo');
  perform t.volver();

  -- Closed shift.
  v_cerrado := t.turno('a', t.g('a_recepcionista_id')::bigint, 4);
  update public.apertura_cierre_caja set cierre = now() where id_turno = v_cerrado;
  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(t.registrar(v_r1, '100', v_cerrado::text), '55000', 'turno', 'turno cerrado');
  perform t.volver();
end $$;

-- ─── Expired subscription and closed period ──────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_vigente date; v_antes bigint;
begin
  v_antes := t.cuenta('select count(*) from public.anticipos');

  select vigente_hasta into v_vigente from public.tenants where id = v_a;
  update public.tenants set vigente_hasta = public.hoy_py() - 1 where id = v_a;
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.registrar(t.g('r1'), '100', t.g('turno_admin')), '42501', 'suscrip', 'suscripcion vencida: no registra');
  perform t.falla(t.anular(t.g('x'), 'motivo'), '42501', 'suscrip', 'suscripcion vencida: no anula');
  perform t.volver();
  update public.tenants set vigente_hasta = v_vigente where id = v_a;

  insert into public.periodos_cerrados (tenant_id, anio, mes, cerrado_por)
  values (v_a, extract(year from public.hoy_py())::int, extract(month from public.hoy_py())::int,
          t.g('a_admin_id')::bigint);
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.registrar(t.g('r1'), '100', t.g('turno_admin')), '55000', 'cerrado', 'periodo cerrado: no registra');
  perform t.falla(t.anular(t.g('x'), 'motivo'), '55000', 'cerrado', 'periodo cerrado: no anula');
  perform t.volver();
  delete from public.periodos_cerrados where tenant_id = v_a;

  -- Only the receipt's month is closed: annulment is refused too.
  update public.anticipos set fecha = date '2020-01-15' where id = t.g('x')::bigint;
  insert into public.periodos_cerrados (tenant_id, anio, mes, cerrado_por)
    values (v_a, 2020, 1, t.g('a_admin_id')::bigint);
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.anular(t.g('x'), 'motivo'), '55000', '2020-01', 'no se anula un recibo de un mes cerrado');
  perform t.volver();
  delete from public.periodos_cerrados where tenant_id = v_a;
  update public.anticipos set fecha = public.hoy_py() where id = t.g('x')::bigint;

  perform t.ok(t.cuenta('select count(*) from public.anticipos') = v_antes, 'ningun intento rechazado dejo filas');
end $$;

-- ─── Annul ───────────────────────────────────────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_x bigint := t.g('x')::bigint; v_y bigint := t.g('y')::bigint;
  v_r public.anticipos;
begin
  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(t.anular(v_x::text, 'motivo'), '42501', 'gerente', 'recepcion no anula');
  perform t.volver();

  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.anular(v_x::text, '   '), '23514', 'motivo', 'el motivo es obligatorio');
  perform t.falla(t.anular(v_x::text, null), '23514', 'motivo', 'el motivo no puede ser nulo');
  perform t.falla(t.anular(t.g('xb'), 'motivo'), 'P0002', 'recibo', 'no se anula un recibo de otro hotel');
  perform t.volver();

  -- Partly used receipt.
  update public.anticipos set saldo = monto - 1 where id = v_x;
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.anular(v_x::text, 'motivo'), '55000', 'usado', 'un recibo usado no se anula');
  perform t.volver();
  update public.anticipos set saldo = monto where id = v_x;

  -- The gerente annuls a receipt received in another user's open shift.
  perform t.actuar(t.g('a_gerente'), v_a);
  v_r := public.anular_anticipo(v_x, '  Cobro duplicado ');
  perform t.falla(t.anular(v_x::text, 'otra vez'), '55000', 'anulado', 'no se anula dos veces');
  perform t.volver();
  perform t.ok((v_r.estado, v_r.saldo, v_r.motivo_anulacion, v_r.fk_usuario_anulacion)
               = ('ANULADO'::text, 0::numeric, 'Cobro duplicado'::text, t.g('a_gerente_id')::bigint)
               and v_r.anulado_at is not null,
               'la anulacion guarda motivo, usuario e instante y deja saldo 0');
  perform t.ok(t.mov('anticipo_anulacion', v_x, 'ANTICIPOS_CLIENTES') = 300000
               and (select count(*) from public.asientos
                    where tenant_id = v_a and fk_origen = v_x
                      and origen_tipo in ('anticipo', 'anticipo_anulacion') and estado = 'ANULADO') = 2,
               'la anulacion revierte el asiento (anticipo_anulacion)');

  -- Receiving shift already closed.
  update public.apertura_cierre_caja set cierre = now() where id_turno = t.g('turno_ger')::bigint;
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.anular(v_y::text, 'motivo'), '55000', 'turno', 'con el turno cerrado no se anula');
  -- Numbers of annulled receipts are not reused.
  v_r := public.registrar_anticipo(t.g('r1')::bigint, 1000, t.g('efectivo')::bigint, t.g('turno_admin')::bigint, null);
  perform t.volver();
  perform t.ok(v_r.nro_recibo = (select max(nro_recibo) from public.anticipos where tenant_id = v_a)
               and v_r.nro_recibo = t.cuenta(format('select count(*) from public.anticipos where tenant_id = %s', v_a)),
               'la numeracion sigue sin huecos ni repetidos');
end $$;

-- ─── Visibility and direct writes ────────────────────────────────────────────
do $$
declare v_a bigint := t.g('a')::bigint; v_tab text; v_sql text;
begin
  insert into public.anticipo_movimientos (tenant_id, fk_anticipo, tipo, monto, motivo, fk_usuario)
    values (v_a, t.g('y')::bigint, 'RETENCION', 1, 'Prueba', t.g('a_admin_id')::bigint);

  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.ok(t.cuenta('select count(*) from public.anticipos') > 0
               and t.cuenta('select count(*) from public.anticipo_movimientos') = 1,
               'recepcion lee recibos y movimientos de su hotel');
  perform t.volver();
  perform t.actuar(t.g('b_admin'), t.g('b')::bigint);
  perform t.ok(t.cuenta(format('select count(*) from public.anticipos where tenant_id <> %s', t.g('b'))) = 0
               and t.cuenta('select count(*) from public.anticipos') = 1
               and t.cuenta('select count(*) from public.anticipo_movimientos') = 0,
               'otro hotel no ve nada de este');
  perform t.volver();
  perform t.actuar(t.g('a_limpiador'), v_a);
  perform t.ok(t.cuenta('select count(*) from public.anticipos') = 0
               and t.cuenta('select count(*) from public.anticipo_movimientos') = 0,
               'el limpiador no lee anticipos');
  perform t.volver();

  perform t.actuar(t.g('a_admin'), v_a);
  foreach v_tab in array array['anticipos', 'anticipo_movimientos'] loop
    foreach v_sql in array array[
      'insert into public.%I default values', 'update public.%I set monto = 1', 'delete from public.%I'
    ] loop
      perform t.falla(format(v_sql, v_tab), '42501', '', 'escritura directa denegada: ' || format(v_sql, v_tab));
    end loop;
  end loop;
  perform t.volver();
end $$;

-- ─── Constraints (superuser) ─────────────────────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_y bigint := t.g('y')::bigint; v_u text := t.g('a_admin_id');
  v_mov text := 'insert into public.anticipo_movimientos (tenant_id, fk_anticipo, tipo, monto, motivo, fk_usuario) values (%s, %s, %L, %s, %L, %s)';
begin
  perform t.falla(format('update public.anticipos set saldo = monto + 1 where id = %s', v_y), '23514', '', 'saldo no supera el monto');
  perform t.falla(format('update public.anticipos set saldo = -1 where id = %s', v_y), '23514', '', 'saldo no es negativo');
  perform t.falla(format('update public.anticipos set estado = ''ANULADO'', saldo = 0 where id = %s', v_y),
                  '23514', '', 'anular exige motivo, usuario e instante');
  perform t.falla(format('update public.anticipos set nro_recibo = 1 where id = %s', v_y), '23505', '', 'nro_recibo unico por hotel');
  perform t.falla(format('update public.anticipos set fk_reserva = %s where id = %s', t.g('rb'), v_y),
                  '23503', '', 'la FK compuesta impide apuntar a otro hotel');
  perform t.falla(format(v_mov, v_a, v_y, 'APLICACION', 1, 'x', v_u), '23514', '', 'APLICACION exige factura');
  perform t.falla(format(v_mov, v_a, v_y, 'DEVOLUCION', 1, 'x', v_u), '23514', '', 'DEVOLUCION exige turno y modo de pago');
  perform t.falla(format(v_mov, v_a, v_y, 'RETENCION', 1, null, v_u), '23514', '', 'RETENCION exige motivo');
  perform t.falla(format(v_mov, v_a, v_y, 'RETENCION', 0, 'x', v_u), '23514', '', 'el monto del movimiento es positivo');
  perform t.falla(format(v_mov, v_a, t.g('xb'), 'RETENCION', 1, 'x', v_u), '23503', '', 'movimiento sobre recibo de otro hotel');
end $$;

-- ═══ T3 · 0033 invoices, refunds, guard and cancellation ════════════════════

create function t.folio(p_reserva bigint) returns bigint language plpgsql as $$
declare v_id bigint;
begin
  insert into public.folios (tenant_id, fk_reserva, estado)
  select tenant_id, id_reserva, 'cerrado' from public.reservas where id_reserva = p_reserva
  returning id_folio into v_id;
  return v_id;
end $$;

-- Invoice header the way the app inserts it (run by the current role).
create function t.factura(
  p_hotel text, p_folio bigint, p_total numeric, p_aplicado numeric,
  p_turno text default 'turno_rec', p_cond int default 1, p_estado text default 'EMITIDA'
) returns bigint language plpgsql as $$
declare v_id bigint; v_t bigint := t.g(p_hotel)::bigint; v_iva numeric := round(p_total / 11);
begin
  insert into public.facturas
    (tenant_id, fk_cliente, condicion_venta, total_gravado_10, total_gravado_5, total_exenta, total_iva,
     total_general, observacion, fk_monedas, fk_establecimientos, fk_modo_pago, fk_tipo_factura,
     nro_secuencial, fk_turno, efectivo, vuelto, fk_inmueble, fk_folio, estado, anticipo_aplicado)
  values
    (v_t, t.g(p_hotel || '_cli')::bigint, p_cond, p_total, 0, 0, v_iva, p_total, '',
     (select min(id_monedas) from public.monedas), t.g(p_hotel || '_estab')::bigint, t.g('efectivo')::bigint,
     (select min(id_tipo_factura) from public.tipo_factura),
     (select coalesce(max(nro_secuencial), 0) + 1 from public.facturas where tenant_id = v_t),
     t.g(p_turno)::bigint, greatest(p_total - p_aplicado, 0), 0, 1, p_folio, p_estado, p_aplicado)
  returning id_factura into v_id;
  return v_id;
end $$;

-- Advance registered by hotel a's receptionist (or by another hotel's admin).
create function t.sena(p_reserva bigint, p_monto numeric, p_modo text default 'efectivo', p_hotel text default 'a')
returns bigint language plpgsql as $$
declare v_x public.anticipos;
begin
  perform t.actuar(t.g(case p_hotel when 'a' then 'a_recepcionista' else p_hotel || '_admin' end), t.g(p_hotel)::bigint);
  v_x := public.registrar_anticipo(p_reserva, p_monto, t.g(p_modo)::bigint,
           t.g(case p_hotel when 'a' then 'turno_rec' else 'turno_' || p_hotel end)::bigint, null);
  perform t.volver();
  return v_x.id;
end $$;

create function t.saldo(p_id bigint) returns numeric language sql as $$
  select saldo from public.anticipos where id = p_id
$$;

create function t.devolver(p_id text, p_monto text, p_turno text, p_motivo text default 'Sobrante')
returns text language sql as $$
  select format('select public.devolver_anticipo(%s, %s, %s, %s, %L)', p_id, p_monto, t.g('efectivo'), p_turno, p_motivo)
$$;

create function t.cancelar(p_reserva text, p_accion text, p_turno text default 'null', p_modo text default 'null',
                           p_motivo text default 'Cancela el huesped')
returns text language sql as $$
  select format('select public.cancelar_reserva_con_anticipos(%s, %L, %s, %s, %L)',
                p_reserva, p_accion, p_modo, p_turno, p_motivo)
$$;

-- Entries of a hotel that do not balance (the deferred constraint never fires
-- here because the suite is rolled back).
create function t.descuadrados(p_hotel text) returns bigint language sql as $$
  select count(*) from (
    select d.fk_asientos from public.detalle_asientos d
    where d.tenant_id = t.g(p_hotel)::bigint
    group by d.fk_asientos having sum(d.debe) <> sum(d.haber)) x
$$;

create function t.lineas(p_tipo text, p_origen bigint) returns bigint language sql as $$
  select count(*) from public.asientos a
  join public.detalle_asientos d on d.tenant_id = a.tenant_id and d.fk_asientos = a.id
  where a.origen_tipo = p_tipo and a.fk_origen = p_origen
$$;

do $$
begin
  perform t.s('caja_cta', (select f.fk_cuenta_contable::text
    from public.apertura_cierre_caja x
    join public.cuentas_fondos f on f.tenant_id = x.tenant_id and f.fk_caja = x.fk_caja
    where x.id_turno = t.g('turno_rec')::bigint));
  perform t.s('banco_cta', (select f.fk_cuenta_contable::text
    from public.medios_pago_fondo m
    join public.cuentas_fondos f on f.tenant_id = m.tenant_id and f.id = m.fk_fondo
    where m.tenant_id = t.g('a')::bigint and m.fk_modo_pago = t.g('tarjeta')::bigint));
end $$;

-- ─── Privileges ──────────────────────────────────────────────────────────────
do $$
declare v_f text;
begin
  foreach v_f in array array[
    'public.devolver_anticipo(bigint,numeric,bigint,bigint,text)',
    'public.cancelar_reserva_con_anticipos(bigint,text,bigint,bigint,text)'] loop
    perform t.ok(has_function_privilege('authenticated', v_f, 'execute')
                 and not has_function_privilege('anon', v_f, 'execute')
                 and (select prosecdef from pg_proc where oid = v_f::regprocedure),
                 v_f || ': definer, solo authenticated');
  end loop;
  foreach v_f in array array[
    'public.tg_fn_factura_antes()', 'public.tg_fn_factura_guarda()', 'public.tg_fn_factura_contabilizar()',
    'public.tg_fn_factura_anticipos()', 'public.tg_fn_reserva_cancelacion_anticipos()',
    'public.fn_anticipo_cuenta_debito(bigint,bigint)',
    'public.fn_anticipo_salida(bigint,bigint,text,numeric,bigint,bigint,text)'] loop
    perform t.ok(not has_function_privilege('authenticated', v_f, 'execute')
                 and not has_function_privilege('anon', v_f, 'execute'),
                 v_f || ' es interna');
  end loop;
end $$;

-- ─── Cash invoice, stale amount, annul and re-invoice ────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_r bigint := t.reserva('a'); v_folio bigint;
  v_x bigint; v_y bigint; v_f bigint; v_f2 bigint; v_n bigint;
begin
  v_folio := t.folio(v_r);
  v_x := t.sena(v_r, 300000);
  v_y := t.sena(v_r, 100000, 'tarjeta');
  v_n := t.cuenta('select count(*) from public.facturas');

  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(format('select t.factura(''a'', %s, 1100000, 0)', v_folio), '55000',
                  'Los anticipos cambiaron; actualice e intente de nuevo.', 'factura que ignora los anticipos');
  perform t.falla(format('select t.factura(''a'', %s, 1100000, 399999)', v_folio), '55000', 'cambiaron', 'monto desactualizado');
  perform t.falla(format('select t.factura(''a'', %s, 1100000, 400001)', v_folio), '55000', 'cambiaron', 'monto mayor al disponible');
  perform t.falla('select t.factura(''a'', null, 1100000, 1)', '55000', 'cambiaron', 'factura directa no aplica anticipos');
  perform t.falla(format('select t.factura(''a'', %s, 1100000, 400000, ''turno_rec'', 1, ''ANULADA'')', v_folio),
                  '55000', 'cambiaron', 'una factura que nace anulada no aplica anticipos');
  v_f := t.factura('a', null, 1100, 0);
  perform t.volver();
  perform t.ok(t.cuenta('select count(*) from public.facturas') = v_n + 1 and t.saldo(v_x) = 300000,
               'la factura directa se emite sin tocar anticipos');

  perform t.actuar(t.g('a_recepcionista'), v_a);
  v_f := t.factura('a', v_folio, 1100000, 400000);
  perform t.volver();
  perform t.ok((select (anticipo_aplicado, saldo_pendiente) = (400000, 0) from public.facturas where id_factura = v_f)
               and t.saldo(v_x) = 0 and t.saldo(v_y) = 0
               and (select count(*) = 2 and sum(monto) = 400000 and min(fk_usuario) = t.g('a_recepcionista_id')::bigint
                    from public.anticipo_movimientos where fk_factura = v_f and tipo = 'APLICACION' and estado = 'REGISTRADO'),
               'contado: aplica los dos recibos y consume sus saldos');
  perform t.ok(t.mov('factura', v_f, 'ANTICIPOS_CLIENTES') = 400000
               and t.mov_cta('factura', v_f, t.g('caja_cta')::bigint) = 700000
               and t.mov('factura', v_f, 'VENTAS_10') = -1000000
               and t.mov('factura', v_f, 'IVA_DEBITO') = -100000,
               'contado: debe anticipos y el fondo por la diferencia, haber ventas e IVA por el total');

  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(format('select t.factura(''a'', %s, 1100000, 400000)', v_folio), '55000', 'cambiaron',
                  'un doble envio no usa el anticipo dos veces');
  perform t.falla(t.registrar(v_r::text, '10', t.g('turno_rec')), '55000', 'factura', 'facturada no admite anticipos');
  perform t.volver();

  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(format('update public.facturas set anticipo_aplicado = 0 where id_factura = %s', v_f),
                  '55000', 'anticipo', 'el anticipo aplicado es inmutable');
  perform t.falla(format('update public.facturas set fk_folio = null where id_factura = %s', v_f),
                  '55000', 'folio', 'el folio de una factura emitida es inmutable');
  perform t.falla(t.anular(v_x::text, 'motivo'), '55000', 'usado', 'un recibo aplicado no se anula');
  update public.facturas set estado = 'ANULADA' where id_factura = v_f;
  perform t.falla(format('update public.facturas set estado = ''EMITIDA'' where id_factura = %s', v_f),
                  '55000', 'anulada', 'una factura anulada no vuelve a emitirse');
  perform t.volver();
  perform t.ok(t.saldo(v_x) = 300000 and t.saldo(v_y) = 100000
               and (select count(*) = 2 and bool_and(estado = 'ANULADO')
                    from public.anticipo_movimientos where fk_factura = v_f),
               'anular la factura devuelve el saldo y marca los movimientos');
  perform t.ok(t.mov('factura_anulacion', v_f, 'ANTICIPOS_CLIENTES') = -400000
               and t.mov_cta('factura_anulacion', v_f, t.g('caja_cta')::bigint) = -700000,
               'anular la factura revierte el asiento');

  perform t.actuar(t.g('a_recepcionista'), v_a);
  v_f2 := t.factura('a', v_folio, 1100000, 400000);
  perform t.volver();
  perform t.ok(t.saldo(v_x) = 0 and t.saldo(v_y) = 0
               and t.cuenta(format('select count(*) from public.anticipo_movimientos where fk_anticipo = %s', v_x)) = 2,
               'se refactura: nueva aplicacion y el historial queda');

  perform t.actuar(t.g('a_admin'), v_a);
  update public.facturas set estado = 'ANULADA' where id_factura = v_f2;
  perform public.anular_anticipo(v_x, 'Error');
  perform t.volver();
  perform t.ok(t.saldo(v_x) = 0
               and t.cuenta(format('select count(*) from public.anticipo_movimientos where fk_anticipo = %s and estado = ''ANULADO''', v_x)) = 2
               and t.mov('anticipo_anulacion', v_x, 'ANTICIPOS_CLIENTES') = 300000,
               'tras anular la factura el recibo se puede anular');
end $$;

-- ─── Excess, FIFO, A = total and refund of the rest ──────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_r bigint := t.reserva('a'); v_folio bigint;
  v_x bigint; v_y bigint; v_f bigint; v_res public.anticipos; v_mov bigint;
begin
  v_folio := t.folio(v_r);
  v_x := t.sena(v_r, 300000);
  v_y := t.sena(v_r, 200000);
  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(format('select t.factura(''a'', %s, 440000, 500000)', v_folio), '55000', 'cambiaron',
                  'no se aplica mas que el total');
  v_f := t.factura('a', v_folio, 440000, 440000);
  perform t.volver();
  perform t.ok(t.saldo(v_x) = 0 and t.saldo(v_y) = 60000, 'excedente: consume primero el mas antiguo');
  perform t.ok(t.mov('factura', v_f, 'ANTICIPOS_CLIENTES') = 440000
               and t.mov_cta('factura', v_f, t.g('caja_cta')::bigint) = 0
               and t.lineas('factura', v_f) = 3,
               'A = total: sin linea de fondo');

  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(t.devolver(v_y::text, '1000', t.g('turno_rec')), '42501', 'gerente', 'recepcion no devuelve');
  perform t.volver();
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.devolver(v_y::text, '0', t.g('turno_admin')), '23514', 'monto', 'devolucion cero');
  perform t.falla(t.devolver(v_y::text, '10.5', t.g('turno_admin')), '23514', 'entero', 'devolucion con decimales');
  perform t.falla(t.devolver(v_y::text, '60001', t.g('turno_admin')), '23514', 'saldo', 'devolucion mayor al saldo');
  perform t.falla(t.devolver(v_y::text, '100', t.g('turno_admin'), ' '), '23514', 'motivo', 'devolucion sin motivo');
  perform t.falla(t.devolver(v_y::text, '100', t.g('turno_rec')), '55000', 'turno', 'devolucion con turno ajeno');
  perform t.falla(t.devolver(v_y::text, '100', 'null'), '55000', 'turno', 'devolucion sin turno');
  perform t.falla(t.devolver(t.g('xb'), '100', t.g('turno_admin')), 'P0002', 'recibo', 'devolucion de otro hotel');
  perform t.falla(format('select public.devolver_anticipo(%s, 100, null, %s, ''x'')', v_y, t.g('turno_admin')),
                  '23514', 'modo de pago', 'devolucion sin modo de pago');

  v_res := public.devolver_anticipo(v_y, 20000, t.g('tarjeta')::bigint, t.g('turno_admin')::bigint, ' Sobrante ');
  perform t.volver();
  select id into v_mov from public.anticipo_movimientos where fk_anticipo = v_y and tipo = 'DEVOLUCION';
  perform t.ok(v_res.saldo = 40000 and t.saldo(v_y) = 40000
               and (select (monto, fk_turno, fk_modo_pago, motivo, fk_usuario, estado)
                           = (20000::numeric, t.g('turno_admin')::bigint, t.g('tarjeta')::bigint, 'Sobrante'::text,
                              t.g('a_admin_id')::bigint, 'REGISTRADO'::text)
                    from public.anticipo_movimientos where id = v_mov),
               'devolucion parcial: baja el saldo y deja movimiento');
  perform t.ok(t.mov('anticipo_devolucion', v_mov, 'ANTICIPOS_CLIENTES') = 20000
               and t.mov_cta('anticipo_devolucion', v_mov, t.g('banco_cta')::bigint) = -20000,
               'asiento de devolucion: debe anticipos, haber el fondo');

  perform t.actuar(t.g('a_admin'), v_a);
  update public.facturas set estado = 'ANULADA' where id_factura = v_f;
  perform t.volver();
  perform t.ok(t.saldo(v_x) = 300000 and t.saldo(v_y) = 180000, 'la anulacion no repone lo devuelto');
end $$;

-- ─── Credit invoice and cobros ───────────────────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_r bigint := t.reserva('a'); v_r2 bigint := t.reserva('a');
  v_folio bigint; v_folio2 bigint; v_x bigint; v_f bigint; v_f2 bigint; v_cobro bigint; v_fondo bigint;
  v_sql text := 'insert into public.cobros (tenant_id, fk_factura, fk_cuenta_fondo, monto) values (%s, %s, %s, %s)';
begin
  v_folio := t.folio(v_r);
  v_folio2 := t.folio(v_r2);
  v_x := t.sena(v_r, 100000);
  perform t.sena(v_r2, 55000);
  select id into v_fondo from public.cuentas_fondos where tenant_id = v_a and nombre = 'Banco';

  perform t.actuar(t.g('a_admin'), v_a);
  v_f := t.factura('a', v_folio, 440000, 100000, 'turno_admin', 2);
  v_f2 := t.factura('a', v_folio2, 55000, 55000, 'turno_admin', 2);
  perform t.volver();
  perform t.ok((select saldo_pendiente from public.facturas where id_factura = v_f) = 340000
               and t.mov('factura', v_f, 'CXC_CLIENTES') = 340000
               and t.mov('factura', v_f, 'ANTICIPOS_CLIENTES') = 100000,
               'credito: saldo pendiente y CXC por el total menos el anticipo');
  perform t.ok((select saldo_pendiente from public.facturas where id_factura = v_f2) = 0
               and t.mov('factura', v_f2, 'CXC_CLIENTES') = 0 and t.lineas('factura', v_f2) = 3,
               'credito cubierto por completo: sin CXC ni saldo');

  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(format(v_sql, v_a, v_f, v_fondo, 340001), '23514', 'saldo pendiente', 'no se cobra lo ya anticipado');
  execute format(v_sql, v_a, v_f, v_fondo, 340000) || ' returning id' into v_cobro;
  perform t.falla(format('update public.facturas set estado = ''ANULADA'' where id_factura = %s', v_f),
                  '55000', 'cobros', 'con cobros no se anula');
  perform t.volver();
  perform t.ok((select saldo_pendiente from public.facturas where id_factura = v_f) = 0 and t.saldo(v_x) = 0,
               'el cobro salda la parte no anticipada');
  perform t.actuar(t.g('a_admin'), v_a);
  update public.cobros set estado = 'ANULADO' where id = v_cobro;
  perform t.ok((select saldo_pendiente from public.facturas where id_factura = v_f) = 340000,
               'anular el cobro repone el saldo');
  update public.facturas set estado = 'ANULADA' where id_factura = v_f;
  perform t.volver();
  perform t.ok((select saldo_pendiente from public.facturas where id_factura = v_f) = 0 and t.saldo(v_x) = 100000,
               'anular la factura a credito repone el anticipo');
end $$;

-- ─── Guard and cancellation ──────────────────────────────────────────────────
do $$
declare
  v_a bigint := t.g('a')::bigint; v_r1 bigint := t.reserva('a'); v_r2 bigint := t.reserva('a', 'Pendiente');
  v_in bigint := t.reserva('a'); v_vacia bigint := t.reserva('a');
  v_x bigint; v_y bigint; v_z bigint; v_w bigint; v_res public.reservas; v_mov bigint; v_vigente date;
begin
  v_x := t.sena(v_r1, 100000);
  v_y := t.sena(v_r1, 50000, 'tarjeta');
  v_z := t.sena(v_r2, 70000);
  v_w := t.sena(v_in, 1000);
  update public.reservas set estado = 'Check-in' where id_reserva = v_in;

  perform t.actuar(t.g('a_recepcionista'), v_a);
  perform t.falla(format('update public.reservas set estado = ''Cancelada'' where id_reserva = %s', v_r1),
                  '55000', 'anticipos', 'no se cancela con anticipos disponibles');
  perform t.falla(t.cancelar(v_r1::text, 'RETENER'), '42501', 'gerente', 'recepcion no cancela con anticipos');
  perform t.volver();
  perform t.falla(format('update public.reservas set estado = '' cancelada '' where id_reserva = %s', v_r1),
                  '55000', 'anticipos', 'la guarda no depende del rol ni de las mayusculas');

  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.cancelar(v_r1::text, 'OTRA'), '23514', 'DEVOLVER', 'accion desconocida');
  perform t.falla(t.cancelar(v_r1::text, 'RETENER', 'null', 'null', ''), '23514', 'motivo', 'cancelar exige motivo');
  perform t.falla(t.cancelar(v_r1::text, 'DEVOLVER', 'null', t.g('efectivo')), '55000', 'turno', 'devolver exige turno');
  perform t.falla(t.cancelar(v_r1::text, 'DEVOLVER', t.g('turno_rec'), t.g('efectivo')), '55000', 'turno', 'devolver exige turno propio');
  perform t.falla(t.cancelar(v_r1::text, 'DEVOLVER', t.g('turno_admin')), '23514', 'modo de pago', 'devolver exige modo de pago');
  perform t.falla(t.cancelar(v_in::text, 'RETENER'), '55000', 'Pendiente o Confirmada', 'en Check-in no se cancela');
  perform t.falla(t.cancelar(t.g('rb'), 'RETENER'), 'P0002', 'reserva', 'reserva de otro hotel');
  perform t.volver();

  insert into public.periodos_cerrados (tenant_id, anio, mes, cerrado_por)
  values (v_a, extract(year from public.hoy_py())::int, extract(month from public.hoy_py())::int, t.g('a_admin_id')::bigint);
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.cancelar(v_r1::text, 'RETENER'), '55000', 'cerrado', 'periodo cerrado: no cancela');
  perform t.falla(t.devolver(v_x::text, '100', t.g('turno_admin')), '55000', 'cerrado', 'periodo cerrado: no devuelve');
  perform t.volver();
  delete from public.periodos_cerrados where tenant_id = v_a;

  select vigente_hasta into v_vigente from public.tenants where id = v_a;
  update public.tenants set vigente_hasta = public.hoy_py() - 1 where id = v_a;
  perform t.actuar(t.g('a_admin'), v_a);
  perform t.falla(t.cancelar(v_r1::text, 'RETENER'), '42501', 'suscrip', 'suscripcion vencida: no cancela');
  perform t.falla(t.devolver(v_x::text, '100', t.g('turno_admin')), '42501', 'suscrip', 'suscripcion vencida: no devuelve');
  perform t.volver();
  update public.tenants set vigente_hasta = v_vigente where id = v_a;
  perform t.ok(t.saldo(v_x) = 100000 and (select estado from public.reservas where id_reserva = v_r1) = 'Confirmada',
               'los rechazos no consumen saldo ni cambian el estado');

  perform t.actuar(t.g('a_admin'), v_a);
  v_res := public.cancelar_reserva_con_anticipos(v_r1, 'DEVOLVER', t.g('efectivo')::bigint, t.g('turno_admin')::bigint, 'Viaje suspendido');
  perform t.falla(t.cancelar(v_r1::text, 'RETENER'), '55000', 'Pendiente o Confirmada', 'no se cancela dos veces');
  perform t.volver();
  perform t.ok(v_res.estado = 'Cancelada' and t.saldo(v_x) = 0 and t.saldo(v_y) = 0
               and (select count(*) = 2 and sum(m.monto) = 150000 from public.anticipo_movimientos m
                    where m.fk_anticipo in (v_x, v_y) and m.tipo = 'DEVOLUCION'),
               'cancelar devolviendo: consume cada saldo y cancela');
  select id into v_mov from public.anticipo_movimientos where fk_anticipo = v_y;
  perform t.ok(t.mov('anticipo_devolucion', v_mov, 'ANTICIPOS_CLIENTES') = 50000
               and t.lineas('anticipo_devolucion', v_mov) = 2,
               'cancelar devolviendo: un asiento por recibo');

  perform t.actuar(t.g('a_gerente'), v_a);
  v_res := public.cancelar_reserva_con_anticipos(v_r2, 'RETENER', null, null, 'No se presento');
  perform t.volver();
  select id into v_mov from public.anticipo_movimientos where fk_anticipo = v_z;
  perform t.ok(v_res.estado = 'Cancelada' and t.saldo(v_z) = 0
               and (select tipo = 'RETENCION' and monto = 70000 and fk_turno is null and fk_modo_pago is null
                    from public.anticipo_movimientos where id = v_mov),
               'cancelar reteniendo: sin turno ni modo de pago');
  perform t.ok(t.mov('anticipo_retencion', v_mov, 'ANTICIPOS_CLIENTES') = 70000
               and t.mov('anticipo_retencion', v_mov, 'OTROS_INGRESOS') = -70000,
               'asiento de retencion: debe anticipos, haber otros ingresos');

  perform t.actuar(t.g('a_admin'), v_a);
  v_res := public.cancelar_reserva_con_anticipos(v_vacia, 'RETENER', null, null, 'Sin anticipos');
  perform public.devolver_anticipo(v_w, 1000, t.g('efectivo')::bigint, t.g('turno_admin')::bigint, 'Todo');
  update public.reservas set estado = 'Cancelada' where id_reserva = v_in;
  perform t.volver();
  perform t.ok(v_res.estado = 'Cancelada' and (select estado from public.reservas where id_reserva = v_in) = 'Cancelada',
               'sin saldo disponible se puede cancelar');
  perform t.ok(t.descuadrados('a') = 0, 'todos los asientos del hotel balancean');
end $$;

-- ─── Hotel without chart, and advances taken before the chart existed ────────
do $$
declare
  v_c bigint := t.g('c')::bigint; v_r bigint := t.reserva('c'); v_r2 bigint := t.reserva('c'); v_r3 bigint := t.reserva('c');
  v_folio bigint; v_x bigint; v_y bigint; v_z bigint; v_f bigint; v_mov bigint; v_cta bigint;
begin
  v_folio := t.folio(v_r);
  v_x := t.sena(v_r, 30000, 'efectivo', 'c');
  v_y := t.sena(v_r2, 20000, 'efectivo', 'c');
  v_z := t.sena(v_r3, 5000, 'efectivo', 'c');
  perform t.actuar(t.g('c_admin'), v_c);
  v_f := t.factura('c', v_folio, 33000, 30000, 'turno_c');
  update public.facturas set estado = 'ANULADA' where id_factura = v_f;
  v_f := t.factura('c', v_folio, 33000, 30000, 'turno_c');
  perform public.devolver_anticipo(v_y, 5000, t.g('efectivo')::bigint, t.g('turno_c')::bigint, 'Parte');
  update public.facturas set estado = 'ANULADA' where id_factura = v_f;
  perform t.volver();
  perform t.ok(t.saldo(v_x) = 30000 and t.saldo(v_y) = 15000
               and t.cuenta(format('select count(*) from public.asientos where tenant_id = %s', v_c)) = 0,
               'un hotel sin plan de cuentas aplica, anula y devuelve sin asientos');

  -- The hotel gets its chart: these receipts never credited ANTICIPOS_CLIENTES.
  perform public.fn_copiar_plan_cuentas_plantilla(v_c);
  select f.fk_cuenta_contable into v_cta
  from public.apertura_cierre_caja a
  join public.cuentas_fondos f on f.tenant_id = a.tenant_id and f.fk_caja = a.fk_caja
  where a.id_turno = t.g('turno_c')::bigint;

  perform t.actuar(t.g('c_admin'), v_c);
  v_f := t.factura('c', v_folio, 33000, 30000, 'turno_c');
  perform public.devolver_anticipo(v_y, 15000, t.g('efectivo')::bigint, t.g('turno_c')::bigint, 'Resto');
  perform public.cancelar_reserva_con_anticipos(v_r3, 'RETENER', null, null, 'No vino');
  perform t.volver();
  perform t.ok(t.mov('factura', v_f, 'ANTICIPOS_CLIENTES') = 0 and t.mov_cta('factura', v_f, v_cta) = 33000,
               'recibo sin asiento: la factura debita su fondo, no ANTICIPOS_CLIENTES');
  select id into v_mov from public.anticipo_movimientos where fk_anticipo = v_y and monto = 15000;
  perform t.ok(t.mov('anticipo_devolucion', v_mov, 'ANTICIPOS_CLIENTES') = 0
               and t.lineas('anticipo_devolucion', v_mov) = 2,
               'recibo sin asiento: la devolucion no debita ANTICIPOS_CLIENTES');
  select id into v_mov from public.anticipo_movimientos where fk_anticipo = v_z;
  perform t.ok(t.mov_cta('anticipo_retencion', v_mov, v_cta) = 5000
               and t.mov('anticipo_retencion', v_mov, 'OTROS_INGRESOS') = -5000,
               'recibo sin asiento: la retencion registra el ingreso en el fondo');
  perform t.ok(t.descuadrados('c') = 0, 'los asientos del hotel sin historia balancean');
end $$;

-- ═══ FIN ═══════════════════════════════════════════════════════════════════
select 'TODAS LAS PRUEBAS DE ANTICIPOS PASARON' as resultado;

rollback;

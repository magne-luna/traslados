-- Migration: presupuesto_horarios
-- Propuesta "punto 3" aceptada por Andrea (2026-12-22): horarios distintos por día y por terapia.
-- Antes: un solo horario_entrada/horario_salida para todos los días marcados del presupuesto.
--
-- Qué hace:
--   1. `horarios JSONB NOT NULL DEFAULT '[]'` en `facturacion.presupuesto`: la grilla de horarios,
--      un renglón por objeto { prestacion_id: uuid|null, dias: text[], entrada: 'HH:MM'|null,
--      salida: 'HH:MM'|null }. JSONB y no tabla hija: es una declaración congelada del presupuesto
--      (misma lógica que el resto del bloque de traslado, design.md D2 de
--      presupuestos-vigencia-datos-traslado-vista-previa) y así sumar origen/destino/km por renglón
--      más adelante no requiere migrar otra vez.
--   2. Migra el horario único de cada presupuesto existente como PRIMER renglón de la grilla
--      (días = dias_semana, terapia = prestacion_id si lo tenía).
--   3. `CREATE OR REPLACE` de las dos RPC de alta: parte de `20261014130000_presupuesto_valor_km.sql`
--      y el ÚNICO cambio es `horarios` en el INSERT. Misma firma, SECURITY INVOKER, search_path ''.
--      La edición no pasa por RPC (la edge function hace UPDATE directo).
--
-- `horario_entrada`/`horario_salida` NO se borran: dejan de escribirse y quedan para rollback.
-- `dias_semana` se sigue guardando como la unión de los días de la grilla (lo calcula el frontend).
--
-- Rollback: reaplicar las funciones de `20261014130000` y `DROP COLUMN horarios`.

ALTER TABLE facturacion.presupuesto ADD COLUMN IF NOT EXISTS horarios JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN facturacion.presupuesto.horarios IS
  'Grilla de horarios del traslado: [{prestacion_id, dias, entrada, salida}]. Reemplaza a horario_entrada/horario_salida.';

UPDATE facturacion.presupuesto
SET horarios = jsonb_build_array(jsonb_build_object(
  'prestacion_id', prestacion_id,
  'dias', to_jsonb(dias_semana),
  'entrada', to_char(horario_entrada, 'HH24:MI'),
  'salida', to_char(horario_salida, 'HH24:MI')
))
WHERE horarios = '[]'::jsonb
  AND (horario_entrada IS NOT NULL OR horario_salida IS NOT NULL OR cardinality(dias_semana) > 0);

CREATE OR REPLACE FUNCTION facturacion.crear_presupuesto_completo(p_presupuesto jsonb, p_lineas jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER  -- ⚠️ NUNCA SECURITY DEFINER: bypassearía RLS y el gateo por módulo. Ver cabecera.
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_presupuesto IS NULL OR jsonb_typeof(p_presupuesto) <> 'object' THEN
    RAISE EXCEPTION 'El alta de presupuesto recibió un payload inválido.'
      USING ERRCODE = '45401';
  END IF;

  IF NULLIF(p_presupuesto ->> 'paciente_id', '') IS NULL
     OR NULLIF(p_presupuesto ->> 'obra_social_id', '') IS NULL
     OR (p_presupuesto ->> 'monto') IS NULL
     OR NULLIF(p_presupuesto ->> 'fecha_emision', '') IS NULL THEN
    RAISE EXCEPTION 'Faltan datos obligatorios del presupuesto.'
      USING ERRCODE = '45402';
  END IF;

  INSERT INTO facturacion.presupuesto (
    paciente_id, obra_social_id, monto, fecha_emision, archivo_url, prestacion_id,
    vigencia_desde, vigencia_hasta, con_dependencia,
    origen_ida, destino_ida, origen_vuelta, destino_vuelta,
    horario_entrada, horario_salida, km_ida, km_vuelta, valor_km,
    dias_semana, dias_mensuales, horarios
  ) VALUES (
    (p_presupuesto ->> 'paciente_id')::uuid,
    (p_presupuesto ->> 'obra_social_id')::uuid,
    (p_presupuesto ->> 'monto')::numeric,
    (p_presupuesto ->> 'fecha_emision')::date,
    NULLIF(p_presupuesto ->> 'archivo_url', ''),
    NULLIF(p_presupuesto ->> 'prestacion_id', '')::uuid,
    NULLIF(p_presupuesto ->> 'vigencia_desde', '')::date,
    NULLIF(p_presupuesto ->> 'vigencia_hasta', '')::date,
    NULLIF(p_presupuesto ->> 'con_dependencia', '')::boolean,
    NULLIF(p_presupuesto ->> 'origen_ida', ''),
    NULLIF(p_presupuesto ->> 'destino_ida', ''),
    NULLIF(p_presupuesto ->> 'origen_vuelta', ''),
    NULLIF(p_presupuesto ->> 'destino_vuelta', ''),
    NULLIF(p_presupuesto ->> 'horario_entrada', '')::time,
    NULLIF(p_presupuesto ->> 'horario_salida', '')::time,
    NULLIF(p_presupuesto ->> 'km_ida', '')::numeric,
    NULLIF(p_presupuesto ->> 'km_vuelta', '')::numeric,
    NULLIF(p_presupuesto ->> 'valor_km', '')::numeric,
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_presupuesto -> 'dias_semana', '[]'::jsonb))),
    NULLIF(p_presupuesto ->> 'dias_mensuales', '')::smallint,
    COALESCE(p_presupuesto -> 'horarios', '[]'::jsonb)
  )
  RETURNING id INTO v_id;

  -- Autorización del PRIMER mes en 'pendiente' -- misma transacción. Desde autorizacion-mensual
  -- (D4): periodo_mes se deriva de vigencia_desde del propio payload; si no viene, date_trunc
  -- sobre NULL da NULL y este INSERT es byte por byte el de antes (fila 'pendiente' sin período).
  -- Los meses 2..N se agregan de a uno desde PresupuestoDetail ("Agregar mes"), nunca acá.
  INSERT INTO facturacion.autorizacion (presupuesto_id, estado, periodo_mes) VALUES (
    v_id,
    'pendiente',
    date_trunc('month', NULLIF(p_presupuesto ->> 'vigencia_desde', '')::date)::date
  );

  -- REAPERTURA #13 (2026-08-16): desglose de modalidad `general` en la misma transacción. Sin
  -- cambios de este change.
  PERFORM facturacion.insertar_lineas_presupuesto(v_id, p_lineas);

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION facturacion.crear_presupuestos_lote(p_presupuestos jsonb)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY INVOKER  -- ⚠️ NUNCA SECURITY DEFINER: bypassearía RLS y el gateo por módulo. Ver cabecera.
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_id   uuid;
  v_ids  uuid[] := '{}';
BEGIN
  IF p_presupuestos IS NULL OR jsonb_typeof(p_presupuestos) <> 'array' THEN
    RAISE EXCEPTION 'El alta en lote de presupuestos recibió un payload inválido.'
      USING ERRCODE = '45401';
  END IF;

  IF jsonb_array_length(p_presupuestos) = 0 THEN
    RAISE EXCEPTION 'El lote de presupuestos no puede estar vacío.'
      USING ERRCODE = '45403';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_presupuestos)
  LOOP
    IF NULLIF(v_item ->> 'paciente_id', '') IS NULL
       OR NULLIF(v_item ->> 'obra_social_id', '') IS NULL
       OR (v_item ->> 'monto') IS NULL
       OR NULLIF(v_item ->> 'fecha_emision', '') IS NULL THEN
      RAISE EXCEPTION 'Faltan datos obligatorios en un presupuesto del lote.'
        USING ERRCODE = '45402';
    END IF;

    INSERT INTO facturacion.presupuesto (
      paciente_id, obra_social_id, monto, fecha_emision, archivo_url, prestacion_id,
      vigencia_desde, vigencia_hasta, con_dependencia,
      origen_ida, destino_ida, origen_vuelta, destino_vuelta,
      horario_entrada, horario_salida, km_ida, km_vuelta, valor_km,
      dias_semana, dias_mensuales, horarios
    ) VALUES (
      (v_item ->> 'paciente_id')::uuid,
      (v_item ->> 'obra_social_id')::uuid,
      (v_item ->> 'monto')::numeric,
      (v_item ->> 'fecha_emision')::date,
      NULLIF(v_item ->> 'archivo_url', ''),
      NULLIF(v_item ->> 'prestacion_id', '')::uuid,
      NULLIF(v_item ->> 'vigencia_desde', '')::date,
      NULLIF(v_item ->> 'vigencia_hasta', '')::date,
      NULLIF(v_item ->> 'con_dependencia', '')::boolean,
      NULLIF(v_item ->> 'origen_ida', ''),
      NULLIF(v_item ->> 'destino_ida', ''),
      NULLIF(v_item ->> 'origen_vuelta', ''),
      NULLIF(v_item ->> 'destino_vuelta', ''),
      NULLIF(v_item ->> 'horario_entrada', '')::time,
      NULLIF(v_item ->> 'horario_salida', '')::time,
      NULLIF(v_item ->> 'km_ida', '')::numeric,
      NULLIF(v_item ->> 'km_vuelta', '')::numeric,
      NULLIF(v_item ->> 'valor_km', '')::numeric,
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'dias_semana', '[]'::jsonb))),
      NULLIF(v_item ->> 'dias_mensuales', '')::smallint,
      COALESCE(v_item -> 'horarios', '[]'::jsonb)
    )
    RETURNING id INTO v_id;

    -- Autorización del PRIMER mes en 'pendiente' por cada presupuesto del lote -- sin cambios de
    -- este change salvo periodo_mes, derivado de vigencia_desde del ítem (D4, ver cabecera).
    INSERT INTO facturacion.autorizacion (presupuesto_id, estado, periodo_mes) VALUES (
      v_id,
      'pendiente',
      date_trunc('month', NULLIF(v_item ->> 'vigencia_desde', '')::date)::date
    );

    -- REAPERTURA #13 (2026-08-16): líneas opcionales por ítem del lote -- sin cambios de este change.
    PERFORM facturacion.insertar_lineas_presupuesto(v_id, v_item -> 'lineas');

    v_ids := array_append(v_ids, v_id);
  END LOOP;

  RETURN v_ids;
END;
$$;

REVOKE ALL ON FUNCTION facturacion.crear_presupuesto_completo(jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION facturacion.crear_presupuesto_completo(jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION facturacion.crear_presupuesto_completo(jsonb, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION facturacion.crear_presupuestos_lote(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION facturacion.crear_presupuestos_lote(jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION facturacion.crear_presupuestos_lote(jsonb) TO authenticated;

COMMENT ON FUNCTION facturacion.crear_presupuesto_completo(jsonb, jsonb) IS
  'Alta simple de un presupuesto (modalidad general), con su desglose opcional en p_lineas y las '
  '15 columnas opcionales de vigencia/dependencia/datos de traslado. Desde autorizacion-mensual: '
  'la autorización 1:1 en pendiente que ya se creaba pasa a llevar periodo_mes derivado de '
  'vigencia_desde del payload (NULL si no viene, byte por byte el comportamiento anterior). '
  'SECURITY INVOKER a propósito: RLS (modulos.tiene_permiso(''presupuestos'',''write'')) sigue '
  'aplicando. NO convertir a SECURITY DEFINER. Mismos códigos de error 45401-45403 + 45404 para '
  'líneas malformadas.';

COMMENT ON FUNCTION facturacion.crear_presupuestos_lote(jsonb) IS
  'Alta atómica de N presupuestos (modalidad por-prestacion, uno por prestación): o entran todos, '
  'o no entra ninguno. Cada ítem puede llevar `lineas` opcional y las mismas 15 columnas '
  'opcionales de vigencia/dependencia/datos de traslado que la alta simple. Desde '
  'autorizacion-mensual: la autorización 1:1 en pendiente de cada ítem lleva periodo_mes derivado '
  'de la vigencia_desde de ESE ítem. SECURITY INVOKER a propósito. '
  'NO convertir a SECURITY DEFINER. Mismos códigos de error 45401-45403 + 45404 para líneas malformadas.';

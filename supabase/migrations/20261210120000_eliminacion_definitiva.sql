-- Eliminación definitiva de paciente, obra social, vehículo y conductor
-- (change eliminacion-definitiva-y-filtro-vehiculos, pedido de Andrea del 2026-12-10).
-- Convive con la baja lógica (activo / 'fuera de servicio'), no la reemplaza.
--
-- Contrato común de las 4 funciones:
--   * Si la entidad tiene historial: RAISE 'tiene_historial' (P0001) con DETAIL = JSON de conteos
--     mayores a 0, p. ej. {"presupuestos":2,"facturas":3}. No borra nada.
--   * Si no: borra la fila (lo dependiente cae por las FK CASCADE existentes) y devuelve las claves
--     de Storage (`archivo_url` = clave dentro del bucket) para que el cliente limpie los archivos.
--   * Si el DELETE no afecta filas (no existe, o RLS la oculta por falta de permiso de escritura):
--     RAISE 'no_encontrado_o_sin_permiso'.
--
-- ⚠️ SECURITY INVOKER, igual que el resto de las RPC del proyecto: RLS y
-- `modulos.tiene_permiso(<modulo>, 'write')` siguen aplicando al DELETE. Pasarla a DEFINER
-- permitiría borrar sin permiso.
--
-- Las FK NO ACTION/RESTRICT (presupuesto/facturas → paciente/obra social, recorrido →
-- vehículo/conductor) son la red final si un conteo quedara corto por RLS: el DELETE falla con
-- 23503 y no se borra nada. Lo que NO tiene red es lo CASCADE/SET NULL; eso se chequea acá:
--   * paradas de hoja de ruta del paciente (`historial_recorridos.recorrido_id`, CASCADE);
--   * pacientes de una obra social (`paciente.obra_social_id` SET NULL, `coberturas_paciente`
--     CASCADE). Para no contar 0 por no ver pacientes, se exige permiso de lectura de pacientes.
--
-- Auditoría: los trg_audit_* AFTER DELETE de cada tabla ya registran las filas borradas.
-- No toca tablas ni FK. Rollback: DROP FUNCTION de las 4.

-- ---------------------------------------------------------------------------------------------
-- Paciente
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pacientes.eliminar_paciente(p_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_presupuestos int;
  v_facturas     int;
  v_hojas        int;
  v_historial    jsonb;
  v_claves       text[];
  v_borradas     int;
BEGIN
  PERFORM 1 FROM pacientes.paciente WHERE id = p_id FOR UPDATE;

  SELECT count(*) INTO v_presupuestos FROM facturacion.presupuesto WHERE paciente_id = p_id;
  SELECT count(*) INTO v_facturas FROM facturacion.facturas WHERE paciente_id = p_id;
  SELECT count(DISTINCT r.hoja_de_ruta_id) INTO v_hojas
    FROM pacientes.historial_recorridos h
    JOIN pacientes.recorrido r ON r.id = h.recorrido_id
   WHERE h.paciente_id = p_id AND h.recorrido_id IS NOT NULL;

  v_historial := jsonb_strip_nulls(jsonb_build_object(
    'presupuestos', NULLIF(v_presupuestos, 0),
    'facturas', NULLIF(v_facturas, 0),
    'hojas_de_ruta', NULLIF(v_hojas, 0)
  ));
  IF v_historial <> '{}'::jsonb THEN
    RAISE EXCEPTION 'tiene_historial' USING ERRCODE = 'P0001', DETAIL = v_historial::text;
  END IF;

  SELECT coalesce(array_agg(archivo_url), '{}') INTO v_claves
    FROM pacientes.documentos WHERE paciente_id = p_id AND archivo_url <> '';

  -- Orden explícito: documentos, historial_recorridos y recorridos referencian `direcciones` con
  -- ON DELETE RESTRICT; si el CASCADE desde paciente borrara primero las direcciones, el RESTRICT
  -- abortaría el borrado. Se eliminan antes a mano.
  DELETE FROM pacientes.documentos WHERE paciente_id = p_id;
  DELETE FROM pacientes.historial_recorridos WHERE paciente_id = p_id;
  DELETE FROM pacientes.recorridos WHERE paciente_id = p_id;

  DELETE FROM pacientes.paciente WHERE id = p_id;
  GET DIAGNOSTICS v_borradas = ROW_COUNT;
  IF v_borradas = 0 THEN
    RAISE EXCEPTION 'no_encontrado_o_sin_permiso' USING ERRCODE = 'P0001';
  END IF;

  RETURN v_claves;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Obra social
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION obra_social.eliminar_obra_social(p_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_presupuestos int;
  v_pacientes    int;
  v_historial    jsonb;
  v_borradas     int;
BEGIN
  IF NOT modulos.tiene_permiso('pacientes', 'read') THEN
    RAISE EXCEPTION 'sin_permiso_para_verificar' USING ERRCODE = 'P0001',
      DETAIL = 'Hace falta permiso de lectura en Pacientes para comprobar que ningún paciente use la obra social.';
  END IF;

  PERFORM 1 FROM obra_social.obra_social WHERE id = p_id FOR UPDATE;

  SELECT count(*) INTO v_presupuestos FROM facturacion.presupuesto WHERE obra_social_id = p_id;
  SELECT count(*) INTO v_pacientes FROM (
    SELECT id FROM pacientes.paciente WHERE obra_social_id = p_id
    UNION
    SELECT paciente_id FROM obra_social.coberturas_paciente WHERE obra_social_id = p_id
  ) AS p;

  v_historial := jsonb_strip_nulls(jsonb_build_object(
    'presupuestos', NULLIF(v_presupuestos, 0),
    'pacientes', NULLIF(v_pacientes, 0)
  ));
  IF v_historial <> '{}'::jsonb THEN
    RAISE EXCEPTION 'tiene_historial' USING ERRCODE = 'P0001', DETAIL = v_historial::text;
  END IF;

  DELETE FROM obra_social.obra_social WHERE id = p_id;
  GET DIAGNOSTICS v_borradas = ROW_COUNT;
  IF v_borradas = 0 THEN
    RAISE EXCEPTION 'no_encontrado_o_sin_permiso' USING ERRCODE = 'P0001';
  END IF;

  -- La obra social no tiene documentación con archivo propia.
  RETURN '{}'::text[];
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Vehículo
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION conductores.eliminar_vehiculo(p_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_recorridos int;
  v_claves     text[];
  v_borradas   int;
BEGIN
  PERFORM 1 FROM conductores.vehiculo WHERE id = p_id FOR UPDATE;

  SELECT count(*) INTO v_recorridos FROM pacientes.recorrido WHERE vehiculo_id = p_id;
  IF v_recorridos > 0 THEN
    RAISE EXCEPTION 'tiene_historial' USING ERRCODE = 'P0001',
      DETAIL = jsonb_build_object('recorridos', v_recorridos)::text;
  END IF;

  SELECT coalesce(array_agg(archivo_url), '{}') INTO v_claves
    FROM conductores.documentacion_vehiculo WHERE vehiculo_id = p_id AND archivo_url <> '';

  DELETE FROM conductores.vehiculo WHERE id = p_id;
  GET DIAGNOSTICS v_borradas = ROW_COUNT;
  IF v_borradas = 0 THEN
    RAISE EXCEPTION 'no_encontrado_o_sin_permiso' USING ERRCODE = 'P0001';
  END IF;

  RETURN v_claves;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Conductor
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION conductores.eliminar_conductor(p_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_recorridos int;
  v_claves     text[];
  v_borradas   int;
BEGIN
  PERFORM 1 FROM conductores.conductores WHERE id = p_id FOR UPDATE;

  SELECT count(*) INTO v_recorridos FROM pacientes.recorrido WHERE conductor_id = p_id;
  IF v_recorridos > 0 THEN
    RAISE EXCEPTION 'tiene_historial' USING ERRCODE = 'P0001',
      DETAIL = jsonb_build_object('recorridos', v_recorridos)::text;
  END IF;

  SELECT coalesce(array_agg(archivo_url), '{}') INTO v_claves
    FROM conductores.documentacion_conductores WHERE conductor_id = p_id AND archivo_url <> '';

  DELETE FROM conductores.conductores WHERE id = p_id;
  GET DIAGNOSTICS v_borradas = ROW_COUNT;
  IF v_borradas = 0 THEN
    RAISE EXCEPTION 'no_encontrado_o_sin_permiso' USING ERRCODE = 'P0001';
  END IF;

  RETURN v_claves;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION pacientes.eliminar_paciente(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION pacientes.eliminar_paciente(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION pacientes.eliminar_paciente(uuid) TO authenticated;

REVOKE ALL ON FUNCTION obra_social.eliminar_obra_social(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION obra_social.eliminar_obra_social(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION obra_social.eliminar_obra_social(uuid) TO authenticated;

REVOKE ALL ON FUNCTION conductores.eliminar_vehiculo(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION conductores.eliminar_vehiculo(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION conductores.eliminar_vehiculo(uuid) TO authenticated;

REVOKE ALL ON FUNCTION conductores.eliminar_conductor(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION conductores.eliminar_conductor(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION conductores.eliminar_conductor(uuid) TO authenticated;

COMMENT ON FUNCTION pacientes.eliminar_paciente(uuid) IS 'Eliminación definitiva con bloqueo por historial. SECURITY INVOKER: NO pasar a DEFINER.';
COMMENT ON FUNCTION obra_social.eliminar_obra_social(uuid) IS 'Eliminación definitiva con bloqueo por historial. SECURITY INVOKER: NO pasar a DEFINER.';
COMMENT ON FUNCTION conductores.eliminar_vehiculo(uuid) IS 'Eliminación definitiva con bloqueo por historial. SECURITY INVOKER: NO pasar a DEFINER.';
COMMENT ON FUNCTION conductores.eliminar_conductor(uuid) IS 'Eliminación definitiva con bloqueo por historial. SECURITY INVOKER: NO pasar a DEFINER.';

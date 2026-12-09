-- Migration: coberturas_periodo
-- Change: openspec/changes/datos-paciente-por-anio/ (design.md D3/D6, tasks.md 2.1)
--
-- ¿Por qué? Un paciente puede cambiar de obra social a mitad de año (Ene–Jul OS A, Ago–Dic OS B).
-- `obra_social.coberturas_paciente` ya modela N coberturas con fecha desde/hasta (como el docx),
-- pero hasta ahora se usaba como "la más reciente": cada cambio de afiliado agregaba una fila con
-- `fecha_desde = hoy` sin cerrar la anterior.
--
-- ¿Qué hace?
--   1. Coberturas sin `fecha_desde` → 2026-01-01.
--   2. Seguridad: si quedan dos coberturas del mismo paciente con la MISMA fecha desde, no hay
--      forma segura de saber cuál es la vigente → RAISE EXCEPTION y la migración entera hace
--      rollback sin tocar nada. Se resuelve a mano y se vuelve a correr.
--   3. Cierra cada cobertura abierta el día anterior a la siguiente del mismo paciente (orden por
--      fecha_desde) → no quedan solapes. Ninguna fila se borra.
--   4. Pacientes con `obra_social_id` y sin ninguna cobertura de esa obra social → cobertura nueva
--      (afiliado vacío) desde el día siguiente al fin de su última cobertura, o 2026-01-01.
--   5. `fecha_desde NOT NULL`, CHECK hasta >= desde, trigger de no-solape (45601) y función
--      `obra_social.cobertura_vigente(paciente, fecha)`.
--
-- Trigger y no EXCLUDE USING gist: evita habilitar la extensión btree_gist (design.md D3 lo
-- admite como alternativa equivalente).
--
-- RLS: sin cambios (tabla existente). `cobertura_vigente` es SECURITY INVOKER: respeta RLS.
--
-- ⚠️ Compatibilidad: el frontend anterior agrega una cobertura nueva sin cerrar la vigente al
-- cambiar el nº de afiliado → con el trigger eso falla (45601). Deployar el frontend nuevo
-- enseguida después de esta migración.
--
-- Rollback:
--   DROP TRIGGER trg_coberturas_sin_solape ON obra_social.coberturas_paciente;
--   DROP FUNCTION obra_social.validar_coberturas_sin_solape();
--   DROP FUNCTION obra_social.cobertura_vigente(uuid, date);
--   ALTER TABLE obra_social.coberturas_paciente DROP CONSTRAINT coberturas_paciente_rango_valido;
--   ALTER TABLE obra_social.coberturas_paciente ALTER COLUMN fecha_desde DROP NOT NULL;
--   (las coberturas creadas en el paso 4 tienen num_afiliado NULL; las fechas_hasta del paso 3
--   no se revierten: describen el período real)
--
-- ⚠️ La aplica Enzo con `supabase db push`. Correr antes el diagnóstico de docs/PENDIENTE-ENZO.md.

-- 1.
UPDATE obra_social.coberturas_paciente SET fecha_desde = DATE '2026-01-01' WHERE fecha_desde IS NULL;

-- 2.
DO $$
DECLARE
  v_empates integer;
BEGIN
  SELECT count(*) INTO v_empates FROM (
    SELECT paciente_id, fecha_desde FROM obra_social.coberturas_paciente
    GROUP BY paciente_id, fecha_desde HAVING count(*) > 1
  ) e;
  IF v_empates > 0 THEN
    RAISE EXCEPTION 'coberturas_periodo: % caso(s) de coberturas del mismo paciente con la misma fecha desde. Resolverlos a mano (dejar una sola por fecha) y volver a correr la migración. No se modificó nada.', v_empates;
  END IF;
END;
$$;

-- 3.
WITH ordenadas AS (
  SELECT id, LEAD(fecha_desde) OVER (PARTITION BY paciente_id ORDER BY fecha_desde) AS siguiente_desde
  FROM obra_social.coberturas_paciente
)
UPDATE obra_social.coberturas_paciente c
SET fecha_hasta = o.siguiente_desde - 1
FROM ordenadas o
WHERE c.id = o.id
  AND o.siguiente_desde IS NOT NULL
  AND (c.fecha_hasta IS NULL OR c.fecha_hasta >= o.siguiente_desde);

-- 4.
INSERT INTO obra_social.coberturas_paciente (paciente_id, obra_social_id, num_afiliado, formato_afiliado, fecha_desde)
SELECT p.id,
       p.obra_social_id,
       NULL,
       'numero-documento'::obra_social.formato_afiliado,
       GREATEST(DATE '2026-01-01', COALESCE((SELECT max(c.fecha_hasta) + 1 FROM obra_social.coberturas_paciente c WHERE c.paciente_id = p.id), DATE '2026-01-01'))
FROM pacientes.paciente p
WHERE p.obra_social_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM obra_social.coberturas_paciente c
    WHERE c.paciente_id = p.id AND c.obra_social_id = p.obra_social_id
  )
  AND NOT EXISTS (
    -- si sigue teniendo otra cobertura abierta, no se inventa un cambio de obra social: lo
    -- resuelve la operadora desde la ficha.
    SELECT 1 FROM obra_social.coberturas_paciente c
    WHERE c.paciente_id = p.id AND c.fecha_hasta IS NULL
  );

-- 5.
ALTER TABLE obra_social.coberturas_paciente ALTER COLUMN fecha_desde SET NOT NULL;

ALTER TABLE obra_social.coberturas_paciente DROP CONSTRAINT IF EXISTS coberturas_paciente_rango_valido;
ALTER TABLE obra_social.coberturas_paciente
  ADD CONSTRAINT coberturas_paciente_rango_valido CHECK (fecha_hasta IS NULL OR fecha_hasta >= fecha_desde);

CREATE INDEX IF NOT EXISTS idx_coberturas_paciente_paciente_desde
  ON obra_social.coberturas_paciente (paciente_id, fecha_desde);

CREATE OR REPLACE FUNCTION obra_social.validar_coberturas_sin_solape()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM obra_social.coberturas_paciente c
    WHERE c.paciente_id = NEW.paciente_id
      AND c.id <> NEW.id
      AND daterange(c.fecha_desde, c.fecha_hasta, '[]') && daterange(NEW.fecha_desde, NEW.fecha_hasta, '[]')
  ) THEN
    RAISE EXCEPTION 'Las coberturas del paciente no pueden superponerse en el tiempo.'
      USING ERRCODE = '45601';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_coberturas_sin_solape ON obra_social.coberturas_paciente;
CREATE TRIGGER trg_coberturas_sin_solape
  BEFORE INSERT OR UPDATE OF paciente_id, fecha_desde, fecha_hasta ON obra_social.coberturas_paciente
  FOR EACH ROW EXECUTE FUNCTION obra_social.validar_coberturas_sin_solape();

CREATE OR REPLACE FUNCTION obra_social.cobertura_vigente(p_paciente_id uuid, p_fecha date)
RETURNS SETOF obra_social.coberturas_paciente
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT c.* FROM obra_social.coberturas_paciente c
  WHERE c.paciente_id = p_paciente_id
    AND c.fecha_desde <= p_fecha
    AND (c.fecha_hasta IS NULL OR p_fecha <= c.fecha_hasta)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION obra_social.cobertura_vigente(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION obra_social.cobertura_vigente(uuid, date) FROM anon;
GRANT EXECUTE ON FUNCTION obra_social.cobertura_vigente(uuid, date) TO authenticated;

COMMENT ON FUNCTION obra_social.cobertura_vigente(uuid, date) IS
  'Cobertura (obra social + afiliado) del paciente vigente en la fecha. SECURITY INVOKER: respeta RLS. datos-paciente-por-anio D3.';

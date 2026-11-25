-- Migration: pacientes_anio_prestaciones_recorridos
-- Change: openspec/changes/datos-paciente-por-anio/ (design.md D1/D6, tasks.md 1.1)
--
-- ¿Por qué? Andrea trabaja cada paciente como "carpetas por año" (2025 en cobro, 2026 en curso,
-- 2027 en preparación). Las prestaciones y los destinos habituales cambian de un año a otro; hoy
-- se cargaban con el año en el nombre ("Hidroterapia 2027").
--
-- ¿Qué hace? (idempotente: se puede correr dos veces sin efecto extra)
--   1. `anio SMALLINT` en `pacientes.prestaciones` y `pacientes.recorridos`, con DEFAULT = año en
--      curso: un cliente viejo que no manda `anio` (o el alta de una prestación desde el frontend
--      anterior al deploy) sigue funcionando.
--   2. Backfill: todo lo existente → 2026 (decisión DA-5, Enzo 2026-11-25).
--   3. Prestaciones cuyo nombre termina en un año ("Hidroterapia 2027") → `anio = 2027` y nombre
--      sin el sufijo ("Hidroterapia") — decisión DA-6. Los ids NO cambian, así que los
--      presupuestos que las referencian siguen igual. El trigger `trg_audit_prestaciones` deja el
--      nombre original en `auditoria`.
--   4. NOT NULL + CHECK de rango + índice (paciente_id, anio).
--
-- RLS: sin cambios (policies por fila de cada tabla, cubren la columna nueva).
--
-- ⚠️ Discrepancia con Traslados-Modelo-Datos.docx: el docx no tiene año en Prestaciones ni en
-- Recorridos. Documentada en knowledge-base/04_modelo_de_datos.md §Discrepancias y CHANGES.md.
--
-- Rollback (solo justo después de aplicar: filas nuevas con anio ≠ 2026 se confundirían con las
-- renombradas):
--   UPDATE pacientes.prestaciones SET nombre = nombre || ' ' || anio WHERE anio <> 2026;
--   ALTER TABLE pacientes.prestaciones DROP COLUMN anio;
--   ALTER TABLE pacientes.recorridos DROP COLUMN anio;
--   (los nombres exactos originales también están en auditoria.log, tabla prestaciones)
--
-- ⚠️ La aplica Enzo con `supabase db push`, junto con 20261125140000_coberturas_periodo.sql y
-- ANTES de deployar el frontend que manda/lee `anio`.

ALTER TABLE pacientes.prestaciones ADD COLUMN IF NOT EXISTS anio SMALLINT;
ALTER TABLE pacientes.recorridos ADD COLUMN IF NOT EXISTS anio SMALLINT;

-- 2. Backfill año por defecto (solo filas todavía sin año: idempotente).
UPDATE pacientes.prestaciones SET anio = 2026 WHERE anio IS NULL AND nombre !~ '\s20\d\d$';
UPDATE pacientes.recorridos SET anio = 2026 WHERE anio IS NULL;

-- 3. "Hidroterapia 2027" → "Hidroterapia" / 2027.
UPDATE pacientes.prestaciones
SET anio = substring(nombre from '(20\d\d)$')::smallint,
    nombre = regexp_replace(nombre, '\s+20\d\d$', '')
WHERE anio IS NULL AND nombre ~ '\s20\d\d$';

-- 4. Restricciones.
ALTER TABLE pacientes.prestaciones
  ALTER COLUMN anio SET DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::smallint,
  ALTER COLUMN anio SET NOT NULL;
ALTER TABLE pacientes.recorridos
  ALTER COLUMN anio SET DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::smallint,
  ALTER COLUMN anio SET NOT NULL;

ALTER TABLE pacientes.prestaciones DROP CONSTRAINT IF EXISTS prestaciones_anio_rango;
ALTER TABLE pacientes.prestaciones
  ADD CONSTRAINT prestaciones_anio_rango CHECK (anio BETWEEN 2020 AND 2100);
ALTER TABLE pacientes.recorridos DROP CONSTRAINT IF EXISTS recorridos_anio_rango;
ALTER TABLE pacientes.recorridos
  ADD CONSTRAINT recorridos_anio_rango CHECK (anio BETWEEN 2020 AND 2100);

CREATE INDEX IF NOT EXISTS idx_prestaciones_paciente_anio ON pacientes.prestaciones (paciente_id, anio);
CREATE INDEX IF NOT EXISTS idx_recorridos_paciente_anio ON pacientes.recorridos (paciente_id, anio);

COMMENT ON COLUMN pacientes.prestaciones.anio IS
  'Año al que pertenece la prestación (carpetas por año, datos-paciente-por-anio). Default = año en curso.';
COMMENT ON COLUMN pacientes.recorridos.anio IS
  'Año al que pertenece el destino habitual (carpetas por año, datos-paciente-por-anio). Default = año en curso.';

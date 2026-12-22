-- Recorte de espacios en nombres (Andrea, 2026-12-21: "en todos lados quiero que se vean en orden
-- alfabético"). Un apellido guardado como ' SEGOVIA ' (espacio adelante, invisible en pantalla)
-- quedaba primero en todos los listados: para Postgres el espacio va antes que la 'A'.
--
-- La regla vive en la base, no en cada formulario: cubre altas/ediciones desde la app, RPCs
-- (crear_paciente_completo), importaciones y cargas a mano. Recorta espacios, tabs y espacio
-- duro (NBSP, típico de texto pegado desde Word/Excel) al principio y al final. No toca los
-- espacios del medio.

CREATE OR REPLACE FUNCTION public.recortar_espacios_texto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  columna text;
  valor text;
  cambios jsonb := '{}'::jsonb;
BEGIN
  -- TG_ARGV: nombres de las columnas de texto a recortar (ver cada CREATE TRIGGER).
  FOREACH columna IN ARRAY TG_ARGV LOOP
    valor := to_jsonb(NEW) ->> columna;
    IF valor IS NOT NULL THEN
      cambios := cambios || jsonb_build_object(
        columna,
        regexp_replace(valor, '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g')
      );
    END IF;
  END LOOP;

  RETURN jsonb_populate_record(NEW, cambios);
END;
$$;

CREATE TRIGGER trg_recortar_espacios
  BEFORE INSERT OR UPDATE ON pacientes.paciente
  FOR EACH ROW EXECUTE FUNCTION public.recortar_espacios_texto('nombre_a', 'nombre_b', 'apellido_a', 'apellido_b');

CREATE TRIGGER trg_recortar_espacios
  BEFORE INSERT OR UPDATE ON conductores.conductores
  FOR EACH ROW EXECUTE FUNCTION public.recortar_espacios_texto('nombre', 'apellido');

CREATE TRIGGER trg_recortar_espacios
  BEFORE INSERT OR UPDATE ON obra_social.obra_social
  FOR EACH ROW EXECUTE FUNCTION public.recortar_espacios_texto('razon_social');

CREATE TRIGGER trg_recortar_espacios
  BEFORE INSERT OR UPDATE ON usuarios.usuarios
  FOR EACH ROW EXECUTE FUNCTION public.recortar_espacios_texto('nombre', 'apellido');

-- Limpieza de los datos ya cargados: reasignar la columna a sí misma dispara el trigger de arriba,
-- que hace el recorte (una sola regla, no dos). El WHERE limita la escritura —y los registros de
-- auditoría que genera— a las filas que de verdad tienen espacios de más.
UPDATE pacientes.paciente
SET nombre_a = nombre_a
WHERE nombre_a   ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$'
   OR nombre_b   ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$'
   OR apellido_a ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$'
   OR apellido_b ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$';

UPDATE conductores.conductores
SET nombre = nombre
WHERE nombre   ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$'
   OR apellido ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$';

UPDATE obra_social.obra_social
SET razon_social = razon_social
WHERE razon_social ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$';

UPDATE usuarios.usuarios
SET nombre = nombre
WHERE nombre   ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$'
   OR apellido ~ '^[[:space:]\u00a0]|[[:space:]\u00a0]$';

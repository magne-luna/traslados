# Pendiente para Enzo (backend / deploy)

Cosas que el front ya tiene subidas pero que necesitan un paso de servidor para funcionar.
Cuando termines una, tachala o borrala de acá y avisale a Delfi.

---

## 1. Valor del km en presupuestos — ✅ hecho (2026-11-25)

> Migración ya aplicada en remoto y edge function `presupuestos` deployada el 2026-11-25.
> Falta solo el paso 3: sacar el cartel `⚠️ TEMPORAL` de `PresupuestoForm.tsx`.

**Qué es:** Andrea pidió (reunión del 2026-10-07) cargar el precio del km en el presupuesto, como
figura en el formulario de la obra social. El front ya muestra el campo "Valor del km" y calcula el
"Monto mensual estimado" (km mensuales × valor del km, truncado a 2 decimales).

**Qué pasa hoy:** el valor **no se guarda**. La edge function `presupuestos` deployada todavía no
conoce `valorKm` y lo descarta en silencio. En el formulario hay un cartel amarillo avisándolo.

**Qué falta, en este orden:**

1. Aplicar la migración (agrega `valor_km` a `facturacion.presupuesto` y redefine
   `crear_presupuesto_completo` / `crear_presupuestos_lote` para insertarla):
   ```
   supabase db push
   ```
   Archivo: `supabase/migrations/20261014130000_presupuesto_valor_km.sql`

2. Deployar la edge function (ya tiene `valor_km` en lectura y escritura):
   ```
   supabase functions deploy presupuestos
   ```
   ⚠️ Siempre **después** del paso 1: si la función nueva corre sin la columna, guardar un
   presupuesto con valor del km da error.

3. Avisarle a Delfi para que saque el cartel temporal:
   `frontend/src/features/presupuestos/PresupuestoForm.tsx`, bloque marcado `⚠️ TEMPORAL`.

**Cómo probar:** Presupuestos → Nuevo presupuesto → cargar "Valor del km" → Guardar → abrir el
presupuesto: en el resumen tiene que aparecer "Valor del km".

---

## 2. Viajes tercerizados en la hoja de ruta — ⏳ pendiente

**Qué es:** cada recorrido puede ser de flota propia, **Uber / aplicación** o **Remis** (con la
agencia). Pedido de Andrea en la reunión del 2026-10-07. Change
`openspec/changes/viajes-tercerizados-hoja-de-ruta/`.

**Qué falta, en este orden:**

1. Verificar que el schema real coincide con el repo (en el SQL editor de Supabase):
   ```sql
   SELECT column_name, is_nullable FROM information_schema.columns
   WHERE table_schema = 'pacientes' AND table_name = 'recorrido';
   SELECT pg_get_functiondef('pacientes.crear_hoja_de_ruta_completa(jsonb)'::regprocedure);
   ```
   Tiene que coincidir con `20260804100000_schema_hoja_de_ruta.sql` y `20260804110000_hoja_de_ruta_rpc.sql`.
   Si difiere, avisar antes de aplicar.

2. Aplicar la migración (no hay Edge Function que deployar: la hoja de ruta escribe por RPC):
   ```
   supabase db push
   ```
   Archivo: `supabase/migrations/20261125120000_recorrido_tipo_transporte.sql`

3. Verificar:
   ```sql
   SELECT tipo_transporte, count(*) FROM pacientes.recorrido GROUP BY 1;  -- solo 'propio'
   ```
   y que la hoja de ruta actual (frontend viejo) sigue cargando y guardando.

4. **Recién después** deployar el frontend. ⚠️ Si el frontend nuevo sale antes que la migración, la
   hoja de ruta no carga (pide `tipo_transporte`, que todavía no existe).

**Cómo probar:** Hojas de ruta → Nuevo recorrido → tildar "Viaje tercerizado" → Remis, agencia
"París" → Crear recorrido. Recargar: la tarjeta dice "Remis · París", y también aparece así en la
vista imprimible y en el panel del dashboard.

---

## 3. Datos del paciente por año — ⏳ pendiente

**Qué es:** carpetas por año en la ficha del paciente (prestaciones, destinos y obra social por
año). Change `openspec/changes/datos-paciente-por-anio/`. Código en la rama
`feat/datos-paciente-por-anio` — **no mergear a `main` antes de los pasos 1 a 3**.

**Qué falta, en este orden:**

1. Diagnóstico (SQL editor de Supabase). Tiene que dar 0; si no, dejar una sola cobertura por
   fecha en esos pacientes — si no, la migración aborta sin tocar nada:
   ```sql
   SELECT paciente_id, coalesce(fecha_desde, '2026-01-01') AS desde, count(*)
   FROM obra_social.coberturas_paciente GROUP BY 1, 2 HAVING count(*) > 1;
   ```
2. `supabase db push` (aplica `20261125130000_pacientes_anio_prestaciones_recorridos.sql` y
   `20261125140000_coberturas_periodo.sql`).
3. `supabase functions deploy facturar`.
4. Mergear la rama y deployar el frontend **enseguida**: con la migración aplicada, el frontend
   viejo falla al cambiar un nº de afiliado (regla de no-solape).

**Cómo probar:** ficha de un paciente → "Datos por año" → pestaña 2027 → "Copiar desde 2026" →
crear un presupuesto con vigencia desde 2027-01-01: solo ofrece las prestaciones de 2027.
Cambio de obra social: en 2027 → "Cambiar de obra social" desde 2027-08-01 → un presupuesto con
vigencia 2027-08-01 sale con la obra social nueva.

---

## 4. Datos del emisor en la factura (ARCA producción) — ⏳ pendiente

**Contexto:** desde el 2026-12-21 la facturación emite comprobantes **reales** en ARCA: CUIT
27234534276 (Andrea Diana Araceli Pastor, Traslados Pastor), punto de venta 5. Los secrets de
identidad fiscal (`ARCA_AMBIENTE=production`, `ARCA_CUIT`, `ARCA_PTO_VTA`, `ARCA_CERT_B64`,
`ARCA_KEY_B64`, `ARCA_MINISERVER_*`) ya están cargados en Supabase. El cert y la key están en
`facturas/produccion/` (no versionados). El cert vence el **2028-12-20**.

**Qué pasa hoy:** el CAE sale bien, pero el PDF de la factura muestra vacíos los datos del emisor
que no son el CUIT, porque la Edge Function `facturar` los lee de secrets que todavía no existen.

**Qué falta:**

1. Pedirle a Andrea estos datos (están en su constancia de inscripción de ARCA):

   | Secret | Dato | Valor |
   |---|---|---|
   | `ARCA_EMISOR_RAZON_SOCIAL` | Razón social tal como figura en ARCA | ⏳ |
   | `ARCA_EMISOR_DOMICILIO` | Domicilio fiscal | ⏳ |
   | `ARCA_EMISOR_IIBB` | Nº de Ingresos Brutos | ⏳ |
   | `ARCA_EMISOR_INICIO_ACT` | Fecha de inicio de actividades | ⏳ |

2. Confirmar la **condición frente al IVA**: en principio es **Responsable Inscripta** (emite A a
   obras sociales RI y B a las exentas/consumidor final, nada de factura C). Verificarlo en la misma
   constancia.

3. Confirmar con su contador la **alícuota de IVA** de los traslados: la Edge Function usa por
   defecto `IVA_21` con el IVA incluido en el monto (`ARCA_IVA_CODIGO` y `ARCA_IVA_MODO` sin
   cargar). Si los traslados de pacientes van exentos o con otra alícuota, hay que cargar esos dos
   secrets **antes** de la primera factura.

4. Cargar los secrets (no hace falta redeployar, la función los lee en cada llamada):
   ```
   supabase secrets set ARCA_EMISOR_RAZON_SOCIAL="..." ARCA_EMISOR_DOMICILIO="..." \
     ARCA_EMISOR_IIBB="..." ARCA_EMISOR_INICIO_ACT="..." --project-ref pkryfoljypuzfifofdwp
   ```

**Cómo probar:** emitir **una** factura real de monto chico y revisar el PDF: tienen que aparecer
razón social, domicilio, IIBB e inicio de actividades, y la leyenda de homologación no tiene que
estar. ⚠️ Es una factura real: para anularla hay que emitir una nota de crédito.
Si ARCA devuelve error de autorización, revisar que en el "Administrador de Relaciones" esté
asociado el alias del certificado al servicio WSFE.

---

## 5. Horarios por día y por terapia en presupuestos + espacios en nombres — ⏳ pendiente

**Qué es:** dos pedidos de Andrea (2026-12-21/22):
- El presupuesto pasa de un solo horario de entrada/salida a una **grilla de horarios** (un renglón
  por terapia + días + entrada/salida).
- Nombres y apellidos con espacios al principio (ej. `" SEGOVIA"`) salían primeros en todos los
  listados. Un trigger los recorta al guardar y la migración limpia los ya cargados.

**Qué pasa hoy:** el front ya está subido. Hasta que se aplique esto, la grilla **se muestra** (el
front arma un renglón con el horario viejo) pero **no se guarda**: la edge function vieja ignora
`horarios`. Y Segovia sigue apareciendo primero.

**Qué falta, en este orden (el orden importa):**

1. Aplicar las dos migraciones:
   ```
   supabase db push
   ```
   Archivos: `supabase/migrations/20261221120000_recortar_espacios_nombres.sql` y
   `supabase/migrations/20261222120000_presupuesto_horarios.sql` (agrega `horarios`, migra el
   horario viejo de cada presupuesto como primer renglón y redefine las 2 RPC de alta).

2. Deployar la edge function (lee y escribe `horarios`):
   ```
   supabase functions deploy presupuestos
   ```

**Cómo probar:** crear un presupuesto con dos renglones de horario distintos, guardarlo y volver a
abrirlo: tienen que aparecer los dos. En Pacientes, Segovia tiene que quedar en la S.


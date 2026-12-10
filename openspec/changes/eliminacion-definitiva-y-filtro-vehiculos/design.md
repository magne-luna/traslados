## Context

- Pacientes y obras sociales tienen baja lógica (`activo`, migración `20261014120000`). Vehículos y conductores tienen `estado = 'fuera de servicio'`. Ninguna de las cuatro entidades se puede borrar desde la app.
- FK actuales hacia las 4 tablas (no se tocan):
  - `facturacion.presupuesto` → paciente y obra social, y `facturacion.facturas` → paciente: **NO ACTION**. Postgres ya rechaza el borrado.
  - `pacientes.recorrido` → vehículo y conductor: **RESTRICT**.
  - `pacientes.historial_recorridos` → paciente: **CASCADE**. Una parada de hoja de ruta se borraría en silencio, por eso se bloquea a mano (D2).
  - `pacientes.paciente.obra_social_id` → obra social: **SET NULL**. `coberturas_paciente` → obra social: **CASCADE**. Borrar una obra social con pacientes los dejaría sin cobertura en silencio, por eso también se bloquea.
  - El resto (direcciones, CUD, clínicos, documentos, mantenimientos, gastos, habilitaciones, asignaciones, checklist, plantilla, prestadores vinculados) es CASCADE: se lo lleva el borrado, que es lo que se busca.
- Las cuatro tablas y sus hijas tienen `trg_audit_*` AFTER DELETE, así que la auditoría queda cubierta sin trabajo extra.
- Las tablas de documentos guardan en `archivo_url` la **clave dentro del bucket**, no una URL. Los buckets son `documentos-pacientes`, `documentos-vehiculos` y `documentos-conductores`.
- Listado de vehículos: client-side (`VehiculoRepository.list()` + filtro en `VehiculosList`). Pacientes y obras sociales usan el tilde `MostrarInactivos`.

## Goals / Non-Goals

**Goals:** borrado definitivo atómico con chequeo de historial en la base; mensaje claro con conteos; limpieza de archivos; filtro "Mostrar fuera de servicio".

**Non-Goals:** borrar presupuestos o facturas; "papelera" o deshacer; cambiar FK existentes; filtro server-side de vehículos.

## Decisions

### D1 — Una RPC por entidad, SECURITY INVOKER
`pacientes.eliminar_paciente(p_id uuid)`, `obra_social.eliminar_obra_social`, `conductores.eliminar_vehiculo` y `conductores.eliminar_conductor` (en el schema de cada entidad, igual que las RPC de alta existentes), todas `RETURNS text[]` (claves de Storage a limpiar), `LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''`.
- INVOKER: el `DELETE` pasa por las policies "Write …" (`modulos.tiene_permiso(<modulo>, 'write')`). Sin permiso, RLS filtra la fila y el `DELETE` afecta 0 filas; la función lo detecta (`GET DIAGNOSTICS`) y lanza `no_encontrado_o_sin_permiso`. No hacen falta policies nuevas.
- Atómico: el conteo, la lectura de claves y el `DELETE` corren en la misma transacción. Al principio se hace `SELECT … FOR UPDATE` sobre la fila para que no entre una factura nueva entre el conteo y el borrado.
- *Alternativa descartada*: `delete()` directo por PostgREST, traduciendo el error 23503 de FK. No cubre `historial_recorridos` ni los pacientes de una obra social (que son CASCADE / SET NULL) y no da conteos.

### D2 — Error estructurado de historial
Con historial: `RAISE EXCEPTION 'tiene_historial' USING ERRCODE = 'P0001', DETAIL = <json>`, con el JSON tipo `{"presupuestos":2,"facturas":3,"hojas_de_ruta":0}`; solo se incluyen claves > 0. El frontend parsea `details` y arma el mensaje en castellano (pluraliza, "Inactivalo / Marcalo fuera de servicio en su lugar"). Conteos por entidad:
| Entidad | Cuenta |
|---|---|
| paciente | `facturacion.presupuesto`, `facturacion.facturas`, `pacientes.historial_recorridos WHERE recorrido_id IS NOT NULL` (paradas de hoja de ruta) |
| obra social | `facturacion.presupuesto`, pacientes con `obra_social_id = p_id` o fila en `coberturas_paciente` (DISTINCT) |
| vehículo | `pacientes.recorrido WHERE vehiculo_id = p_id` |
| conductor | `pacientes.recorrido WHERE conductor_id = p_id` |

Las facturas de una obra social cuelgan del presupuesto o del paciente, así que el conteo de presupuestos ya las bloquea. Como el conteo de pacientes corre con RLS, `eliminar_obra_social` exige permiso de lectura de Pacientes (`sin_permiso_para_verificar`); sin eso podría contar 0 y dejar pacientes sin cobertura en silencio (SET NULL / CASCADE). Para paciente, el borrado de documentos, historial y recorridos habituales va explícito antes del de la fila, porque referencian `direcciones` con RESTRICT.

### D3 — Limpieza de Storage desde el cliente, best-effort
La RPC devuelve las claves (`archivo_url`) de las tablas de documentos de la entidad, leídas antes del `DELETE`. El repositorio llama a `supabase.storage.from(bucket).remove(claves)` en lotes. Si falla, **no** revierte (la fila ya no existe) y el repo devuelve `{ archivosHuerfanos: n }` para que la UI muestre un aviso no bloqueante. Las policies de Storage ya permiten DELETE a quien tiene escritura en el módulo.
- *Por qué no desde SQL*: borrar `storage.objects` desde SQL deja los objetos huérfanos en el backend de Storage (Supabase lo desaconseja), y una Edge Function con service role sería más infraestructura para lo mismo.
- Obra social: no tiene documentos propios con archivo, así que devuelve `{}`.

### D4 — Contrato de repositorio
Se agrega a las 4 interfaces `remove(id: string): Promise<ResultadoEliminacion>`, con `ResultadoEliminacion = { archivosHuerfanos: number }`. El error de historial se modela como clase `EntidadConHistorialError extends Error` con `historial: Partial<Record<TipoHistorial, number>>`, en `shared/lib/eliminacion/`, junto con `mensajeHistorial(entidad, historial)` (función pura, testeable). Los mocks implementan lo mismo para que los tests de UI no dependan de Supabase.

### D5 — UI: `EliminarEntidadControl` compartido
Componente en `shared/components/`, al lado de `BajaLogicaControl`, que reusa `Button` (variant `danger` si existe en el design system; si no, se agrega), `Alert` y `requiereEscritura`. Se ubica al pie del detalle, alineado a la derecha (convención 08). Flujo: `window.confirm` (mismo patrón que la baja lógica) → `remove()` → si OK, invalida las queries de listado/selectores de la entidad y navega al listado → si `EntidadConHistorialError`, `Alert tone="warning"` con `mensajeHistorial` → otro error, `Alert tone="danger"`.

### D6 — Filtro de vehículos client-side
Estado local `mostrarFueraDeServicio` (default `false`) en `VehiculosList`, aplicado antes de la búsqueda y del orden. Se reusa `MostrarInactivos` con `label="Mostrar fuera de servicio"`, siempre visible si hay vehículos. Si todos están fuera de servicio y el tilde está apagado: estado vacío "No hay vehículos habilitados".

### D7 — Docs
- `knowledge-base/05_reglas_de_negocio.md`: nueva RN de eliminación definitiva, decisión de Andrea del 2026-12-10.
- Comentario de `BajaLogicaControl` y de la migración: aclarar que la baja lógica convive con la eliminación.
- `CHANGES.md`: entrada del change.

No hay discrepancia con el docx (no se agregan campos ni tablas), así que no hace falta `AvisoModeloDatos` nuevo.

## Risks / Trade-offs

- **Borrado irreversible** → confirmación y bloqueo por historial. La auditoría guarda el `OLD` de cada fila borrada.
- **Archivos huérfanos si falla Storage** → se avisa y es recuperable a mano; no compromete datos.
- **Carrera con alta de factura** → `FOR UPDATE` sobre la fila de la entidad. Igual, las FK NO ACTION/RESTRICT son la red final: si algo se cuela, el `DELETE` falla con 23503 y se traduce a un error genérico.
- **Selectores con datos cacheados** → se invalidan las queries de la entidad. El realtime existente también propaga el DELETE a otras pestañas.

## Migration Plan

1. Migración `2026121012xxxx_eliminacion_definitiva.sql`: 4 funciones + `GRANT EXECUTE … TO authenticated`.
2. Enzo la aplica con `supabase db push`.
3. Rollback: `DROP FUNCTION` de las 4 `eliminar_*`. El frontend degrada a error genérico.

## Open Questions

Ninguna bloqueante. Quedó confirmado con el usuario: bloquear si hay historial y que el pedido viene de Andrea.

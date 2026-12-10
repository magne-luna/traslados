## 1. Base de datos

- [x] 1.1 Crear `supabase/migrations/20261210120000_eliminacion_definitiva.sql` con `public.eliminar_paciente(p_id uuid) RETURNS text[]` (SECURITY INVOKER, `search_path = ''`): `SELECT … FOR UPDATE`, conteo de presupuestos, facturas y paradas de hoja de ruta (`historial_recorridos.recorrido_id IS NOT NULL`), `RAISE 'tiene_historial'` con DETAIL JSON si hay alguno, lectura de claves de `pacientes.documentos.archivo_url`, `DELETE` y chequeo de 0 filas (`no_encontrado_o_sin_permiso`). Verificar con un test de migración tipo `pacientesAnioMigrations.test.ts` que la migración contiene la función, SECURITY INVOKER y los 3 conteos.
- [x] 1.2 En la misma migración, `eliminar_obra_social` (cuenta presupuestos y pacientes con esa OS por `obra_social_id` o `coberturas_paciente`; devuelve `{}`), `eliminar_vehiculo` (cuenta `pacientes.recorrido.vehiculo_id`; claves de `conductores.documentacion_vehiculo`) y `eliminar_conductor` (cuenta `pacientes.recorrido.conductor_id`; claves de `conductores.documentacion_conductores`). Agregar `GRANT EXECUTE … TO authenticated` a las 4. Extender el test de migración y verificar que pasa.

## 2. Contrato y librería compartida (TDD)

- [x] 2.1 Crear `frontend/src/shared/lib/eliminacion/` con el tipo `ResultadoEliminacion`, la clase `EntidadConHistorialError`, `parsearErrorEliminacion(error)` (PostgrestError P0001 `tiene_historial` → `EntidadConHistorialError`; `no_encontrado_o_sin_permiso` → mensaje claro; 23503 → genérico) y `mensajeHistorial(entidad, historial)` (pluraliza, sugiere "Inactivalo/a" o "Marcalo fuera de servicio"). Verificar con tests unitarios RED→GREEN.
- [x] 2.2 Agregar `remove(id): Promise<ResultadoEliminacion>` a `PacienteRepository`, `ObraSocialRepository`, `VehiculoRepository` y `ConductorRepository`, y a sus mocks/fakes de test. Verificar con `npx tsc -b --noEmit` dentro de `frontend/`.

## 3. Repositorios Supabase (TDD)

- [x] 3.1 Implementar `remove` en `SupabasePacienteRepository`: `rpc('eliminar_paciente')`, después `storage.from('documentos-pacientes').remove(claves)` best-effort, y devolver `archivosHuerfanos`. Verificar con tests en `SupabasePacienteRepository.test.ts`: ok, con historial (lanza `EntidadConHistorialError` con los conteos) y falla de Storage (no lanza, informa huérfanos).
- [x] 3.2 Lo mismo en `SupabaseObraSocialRepository`, `SupabaseVehiculoRepository` (bucket `documentos-vehiculos`) y `SupabaseConductorRepository` (bucket `documentos-conductores`). Verificar con tests en cada `*.test.ts`.

## 4. UI de eliminación (TDD)

- [x] 4.1 Revisar `design-system/components.tsx`. Si `Button` no tiene variante de peligro, agregar `danger` en `@theme` y en el catálogo `DesignSystem.tsx`. Verificar que el catálogo la muestra y que el test del Button cubre la variante.
- [x] 4.2 Crear `shared/components/EliminarEntidadControl.tsx` (confirmación, `requiereEscritura`, `Alert` warning con `mensajeHistorial`, `Alert` danger para otros errores, aviso de archivos huérfanos, `onEliminado`). Verificar con `EliminarEntidadControl.test.tsx`: cancelar no llama a `remove`, éxito llama a `onEliminado`, historial muestra conteos y sin permiso queda deshabilitado.
- [x] 4.3 Integrar en `PacienteDetail` y `ObraSocialDetail` (al pie, a la derecha, junto a `BajaLogicaControl`): invalidar las queries de listado y selectores y navegar al listado. Verificar con tests de detalle y de route (eliminar → vuelve al listado sin el registro).
- [x] 4.4 Integrar en `VehiculoDetail` y `ConductorDetail` con el mismo criterio. Verificar con sus tests.

## 5. Filtro de vehículos (TDD)

- [x] 5.1 En `VehiculosList`, agregar el tilde `MostrarInactivos` con label "Mostrar fuera de servicio" (default apagado), aplicado antes de la búsqueda, y el estado vacío "No hay vehículos habilitados" cuando corresponde. Verificar con los escenarios del spec `vehiculo-crud` en `VehiculosList.test.tsx`.

## 6. Documentación y cierre

- [x] 6.1 Agregar la regla de eliminación definitiva (decisión de Andrea del 2026-12-10) a `knowledge-base/05_reglas_de_negocio.md`, actualizar los comentarios de `BajaLogicaControl.tsx` y de la migración `20261014120000` (la baja lógica convive con la eliminación) y sumar la entrada a `CHANGES.md`. Verificar con un repaso del diff.
- [x] 6.2 Correr la suite completa (`npm test` en `frontend/`), `npx tsc -b --noEmit` y `npm run lint`, y que todo quede verde.
- [x] 6.3 Dejar anotado para Enzo: aplicar la migración con `supabase db push` y probar a mano un paciente con factura (bloquea) y uno sin historial con documentos (borra y limpia Storage).

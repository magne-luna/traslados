## Why

Hoy pacientes y obras sociales solo se pueden inactivar, y vehículos y conductores solo pasar a "fuera de servicio": los registros cargados por error o de prueba quedan para siempre. Andrea pidió poder eliminarlos de verdad (2026-12-10). Esto reemplaza el "nunca se borran" acordado en la reunión del 2026-10-07. Además, el listado de vehículos mezcla los fuera de servicio con los activos, y ella quiere ver solo los activos salvo que pida lo contrario.

## What Changes

- Nueva acción **Eliminar** en el detalle de paciente, obra social, vehículo y conductor, con confirmación explícita. La baja lógica (inactivar / fuera de servicio) **sigue existiendo**.
- **Bloqueo por historial**: si el registro tiene historial, no se elimina y se informa cuánto hay y de qué tipo, sugiriendo dar de baja:
  - Paciente: presupuestos, facturas o paradas en hojas de ruta.
  - Obra social: presupuestos (y facturas a través de ellos) o pacientes con esa cobertura.
  - Vehículo y conductor: recorridos en hojas de ruta.
- Sin historial, se borra el registro y todo lo que depende de él: direcciones, CUD, coberturas, documentos, mantenimientos, gastos, asignaciones, etc. También se borran los archivos de Storage asociados.
- Listado de vehículos: tilde **"Mostrar fuera de servicio"**, apagado por defecto, así se ven solo los habilitados. Mismo patrón que "Mostrar inactivos" de Pacientes y Obras Sociales.
- Actualizar la nota de baja lógica (KB, comentario del componente `BajaLogicaControl`) para reflejar la nueva decisión.

## Capabilities

### New Capabilities
- `eliminacion-definitiva`: eliminación definitiva de paciente, obra social, vehículo y conductor, con bloqueo por historial, borrado en cascada de dependientes y limpieza de archivos.

### Modified Capabilities
- `vehiculo-crud`: el listado oculta por defecto los vehículos fuera de servicio y suma un control para mostrarlos.

## Impact

- **BD**: nueva migración con 4 funciones RPC `eliminar_<entidad>(id)` (SECURITY INVOKER: RLS y permisos de escritura del módulo siguen aplicando) que cuentan el historial, lanzan un error estructurado si hay, y si no borran la fila y devuelven las rutas de Storage a limpiar. No se tocan las FK existentes. Los triggers de auditoría ya registran los DELETE.
- **Frontend**: método `remove(id)` en `PacienteRepository`, `ObraSocialRepository`, `VehiculoRepository`, `ConductorRepository` (y sus implementaciones Supabase). Nuevo componente compartido de eliminación, botón en los 4 detalles e invalidación de las queries de listado. Filtro en `VehiculosList`.
- **Docs**: `knowledge-base/05_reglas_de_negocio.md` (nueva regla de eliminación), `CHANGES.md`.
- **Dependencias**: se apoya en `C-02` (permisos/auditoría), `C-04`, `C-05`, `C-06` y en hojas de ruta, todos ya implementados.
- **Rollback**: la migración solo agrega funciones (`DROP FUNCTION` para revertir) y el frontend es aditivo. Un borrado ya ejecutado no se puede deshacer; por eso se exige confirmación y se bloquea todo lo que tenga historial.

## MODIFIED Requirements

### Requirement: Listado de vehículos
El sistema SHALL mostrar un listado de los vehículos existentes obtenido a través de `VehiculoRepository.list()`, con estados de carga, vacío y error visibles (US-500, RF-500). Cada fila MUST mostrar al menos patente, modelo, capacidad y estado (habilitado / fuera de servicio). Por defecto el listado MUST mostrar solo los vehículos habilitados; un control "Mostrar fuera de servicio", siempre visible y apagado al entrar, SHALL incluir también los fuera de servicio.

#### Scenario: Carga inicial del listado
- **WHEN** el usuario abre la pantalla de vehículos
- **THEN** se muestra un indicador de carga mientras `list()` está pendiente y luego la lista de vehículos

#### Scenario: Listado vacío
- **WHEN** no hay vehículos cargados
- **THEN** se muestra un estado vacío con la acción de crear el primer vehículo

#### Scenario: Distinción visual del estado fuera de servicio
- **WHEN** un vehículo está marcado como fuera de servicio
- **THEN** la fila lo indica con texto e ícono además de color (no solo color), para no depender del color como único canal

#### Scenario: Solo habilitados por defecto
- **GIVEN** 3 vehículos habilitados y 1 fuera de servicio
- **WHEN** el usuario abre el listado
- **THEN** ve los 3 habilitados y no el fuera de servicio
- **AND** el control "Mostrar fuera de servicio" está apagado

#### Scenario: Mostrar fuera de servicio
- **GIVEN** el listado con el control apagado
- **WHEN** el usuario lo activa
- **THEN** aparecen también los vehículos fuera de servicio, con su indicación de estado
- **AND** la búsqueda por patente o modelo sigue aplicando sobre el conjunto visible

#### Scenario: Todos fuera de servicio
- **GIVEN** que todos los vehículos están fuera de servicio
- **WHEN** el usuario abre el listado
- **THEN** se indica que no hay vehículos habilitados y el control sigue visible para poder mostrarlos

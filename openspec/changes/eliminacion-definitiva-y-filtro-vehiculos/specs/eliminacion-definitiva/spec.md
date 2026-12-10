## Purpose

Permite eliminar definitivamente pacientes, obras sociales, vehículos y conductores cargados por error o que ya no se usan, sin perder nunca historial operativo ni fiscal: lo que tiene historial se bloquea y solo puede darse de baja.

## ADDED Requirements

### Requirement: Acción de eliminar en el detalle
El sistema SHALL ofrecer una acción "Eliminar" en el detalle de paciente, obra social, vehículo y conductor, separada de la baja lógica (inactivar / fuera de servicio), que sigue disponible. La acción MUST estar deshabilitada para usuarios sin permiso de escritura en el módulo y MUST pedir confirmación explícita indicando que la operación no se puede deshacer.

#### Scenario: Confirmación antes de borrar
- **GIVEN** un usuario con permiso de escritura en el detalle de una entidad
- **WHEN** toca "Eliminar"
- **THEN** se le pide confirmar con un mensaje que aclara que es definitivo y sugiere la baja lógica como alternativa
- **AND** si cancela, no se borra nada

#### Scenario: Usuario sin permiso de escritura
- **GIVEN** un usuario con permiso solo de lectura en el módulo
- **WHEN** abre el detalle
- **THEN** la acción "Eliminar" está deshabilitada
- **AND** si igual intentara borrar contra la base, RLS MUST rechazar el borrado

### Requirement: Bloqueo por historial
El sistema MUST rechazar la eliminación de una entidad con historial y MUST informar qué historial tiene y cuánto, sugiriendo darla de baja. Se considera historial:
- Paciente: presupuestos, facturas o paradas en hojas de ruta.
- Obra social: presupuestos o pacientes que la tengan como obra social o cobertura.
- Vehículo: recorridos de hojas de ruta.
- Conductor: recorridos de hojas de ruta.

El chequeo MUST hacerse en la base, en la misma operación que el borrado, nunca solo en el cliente.

#### Scenario: Paciente con facturas
- **GIVEN** un paciente con 2 presupuestos y 3 facturas
- **WHEN** se confirma su eliminación
- **THEN** no se borra nada
- **AND** se muestra un aviso del estilo "No se puede eliminar: tiene 2 presupuestos y 3 facturas. Inactivalo en su lugar."

#### Scenario: Vehículo usado en hojas de ruta
- **GIVEN** un vehículo asignado a algún recorrido de hoja de ruta
- **WHEN** se confirma su eliminación
- **THEN** no se borra y se informa la cantidad de recorridos, sugiriendo marcarlo fuera de servicio

### Requirement: Borrado en cascada sin historial
Cuando la entidad no tiene historial, el sistema SHALL borrarla junto con todos sus datos dependientes y MUST eliminar del almacenamiento los archivos de documentación asociados. El borrado MUST quedar registrado en la auditoría.

#### Scenario: Paciente sin historial
- **GIVEN** un paciente sin presupuestos, facturas ni paradas en hojas de ruta, con direcciones, CUD y documentos cargados
- **WHEN** se confirma su eliminación
- **THEN** el paciente y sus datos dependientes dejan de existir
- **AND** sus archivos de documentación se borran del almacenamiento
- **AND** el usuario vuelve al listado, donde el paciente ya no aparece

#### Scenario: Falla al limpiar archivos
- **GIVEN** una entidad borrada con éxito en la base
- **WHEN** falla la eliminación de alguno de sus archivos en el almacenamiento
- **THEN** la entidad igual queda eliminada (el borrado no se revierte)
- **AND** se informa que algunos archivos no pudieron limpiarse

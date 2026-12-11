import { useEffect, useState } from 'react';
import { BajaLogicaControl } from '../../shared/components/BajaLogicaControl';
import { EliminarEntidadControl } from '../../shared/components/EliminarEntidadControl';
import type { ResultadoEliminacion } from '../../shared/lib/eliminacion/eliminacion';
import { AvisoPendienteCliente, Chip, Section, VolverAlListadoButton, VolverAlListadoLink } from '../../design-system/components';
import { Alert } from '../../design-system/feedback';
import type { DocumentoRepository } from '../../shared/lib/documentos/DocumentoRepository';
import type { ObraSocialRepository } from '../../shared/lib/obrasSociales/ObraSocialRepository';
import type { RecorridoHabitualRepository } from '../../shared/lib/pacientes/RecorridoHabitualRepository';
import type { RequisitosActividadRepository } from '../../shared/lib/requisitosActividad/RequisitosActividadRepository';
import type { ObraSocial } from '../../shared/types/obraSocial';
import type { ActualizacionPaciente, Cobertura, Cud, Direccion, NuevoPaciente, Paciente, PersonaACargo } from '../../shared/types/paciente';
import type { Prestacion } from '../../shared/types/prestacion';
import { CUD_CHIP_KIND, CUD_CHIP_LABEL } from '../../shared/lib/pacientes/cudCopy';
import { estadoCud } from '../../shared/lib/pacientes/estadoCud';
import { CudFields } from './CudFields';
import { DireccionesEditor } from './DireccionesEditor';
import { PacienteDocumentos } from './PacienteDocumentos';
import { PacienteForm, type PacienteFormValues } from './PacienteForm';
import { nombreCompleto, PacienteResumen } from './PacienteResumen';
import { PersonasACargoEditor } from './PersonasACargoEditor';
import { PacienteCarpetasAnio } from './PacienteCarpetasAnio';

interface PacienteDetailProps {
  /** null = alta de un paciente nuevo; el resto de las secciones solo aplica en edición. */
  paciente: Paciente | null;
  crear: (data: NuevoPaciente) => Promise<Paciente>;
  actualizar: (id: string, data: ActualizacionPaciente) => Promise<Paciente>;
  obrasSociales: ObraSocial[];
  obraSocialRepository: ObraSocialRepository;
  documentoRepository: DocumentoRepository;
  /** documentos-checklist-items-por-actividad (tasks.md §6, "Cableado en Pacientes → Documentos"):
   * reenviado tal cual a `PacienteDocumentos` — opcional, mismo criterio que las otras dos
   * dependencias de esa sección (`design.md` D2: sin este prop, comportamiento actual sin cambios). */
  requisitosActividadRepository?: RequisitosActividadRepository;
  /** RF-110 (destinos habituales, `pacientes.recorridos`): opcional, mismo criterio que
   * `requisitosActividadRepository` — sin este prop la sección "Destinos habituales" no se
   * muestra (en vez de romper con un repository undefined). */
  recorridoHabitualRepository?: RecorridoHabitualRepository;
  onCreated: (paciente: Paciente) => void;
  onBack: () => void;
  /** Eliminación definitiva (eliminacion-definitiva-y-filtro-vehiculos). Sin este prop no se
   * ofrece el botón. */
  eliminar?: (id: string) => Promise<ResultadoEliminacion>;
  onEliminado?: () => void;
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Ocurrió un error inesperado.';
}

// Composición de la pantalla de detalle (tasks.md 6.1/6.4, 7.1, 8.1/8.2, 9.1/9.2): wire de
// PacienteForm contra el hook usePacientes (crear/actualizar), con manejo de error visible y
// sin loading infinito. CUD, personas a cargo, direcciones y documentación viven en secciones
// propias que persisten directo contra actualizar() sin pasar por el submit general del
// formulario — mismo criterio que ChecklistEditor/PlantillaFacturaEditor (FE-2 ObraSocialDetail),
// y refuerza el aislamiento de datos sensibles (CUD, menores) exigido por design.md.
export function PacienteDetail({
  paciente,
  crear,
  actualizar,
  obrasSociales,
  obraSocialRepository,
  documentoRepository,
  requisitosActividadRepository,
  recorridoHabitualRepository,
  onCreated,
  onBack,
  eliminar,
  onEliminado,
}: PacienteDetailProps) {
  // Sin resumen posible en alta (paciente null): el form arranca visible directamente.
  const [editing, setEditing] = useState(paciente === null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  // documentos-checklist-por-actividad (tasks.md 6.1, design.md Checkpoint (e) VEREDICTO opción
  // A): cantidad de documentos por dirección (`Direccion.id` → cantidad), calculada acá —no en
  // `DireccionesEditor`, que solo la recibe por prop— para advertir antes de quitar una actividad
  // con documentación cargada. `PacienteDocumentos`/`PacienteDocumentosChecklist` (§3/§5) ya
  // calculan un progreso por actividad, pero a nivel de ÍTEMS con al menos un documento, no de
  // cantidad de documentos crudos — acá se necesita el conteo real de `DocumentoAdjunto` que se
  // perderían, así que se resuelve con su propio `listByEntity` por dirección.
  const [documentosPorDireccion, setDocumentosPorDireccion] = useState<Record<string, number>>({});

  useEffect(() => {
    if (paciente === null) {
      setDocumentosPorDireccion({});
      return;
    }
    let active = true;
    Promise.all(
      paciente.direcciones.map((direccion) =>
        documentoRepository
          .listByEntity('paciente', paciente.id, direccion.id)
          .then((documentos) => [direccion.id, documentos.length] as const),
      ),
    ).then((entradas) => {
      if (!active) return;
      setDocumentosPorDireccion(Object.fromEntries(entradas));
    });
    return () => {
      active = false;
    };
  }, [paciente, documentoRepository]);

  async function handleSubmitGeneral(values: PacienteFormValues) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      if (paciente === null) {
        const creado = await crear({
          ...values,
          cud: null,
          direcciones: [],
          personasACargo: [],
        });
        onCreated(creado);
      } else {
        // En edición la obra social y el afiliado se manejan por período en "Datos por año".
        const { obraSocialId: _os, numeroAfiliado: _afiliado, ...datosGenerales } = values;
        await actualizar(paciente.id, datosGenerales);
        setEditing(false);
      }
    } catch (err) {
      setSubmitError(toErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCudChange(cud: Cud | null) {
    if (paciente === null) return;
    setSectionError(null);
    try {
      await actualizar(paciente.id, { cud });
    } catch (err) {
      setSectionError(toErrorMessage(err));
    }
  }

  async function handlePersonasACargoChange(personasACargo: PersonaACargo[]) {
    if (paciente === null) return;
    setSectionError(null);
    try {
      await actualizar(paciente.id, { personasACargo });
    } catch (err) {
      setSectionError(toErrorMessage(err));
    }
  }

  async function handleDireccionesChange(direcciones: Direccion[]) {
    if (paciente === null) return;
    setSectionError(null);
    try {
      await actualizar(paciente.id, { direcciones });
    } catch (err) {
      setSectionError(toErrorMessage(err));
    }
  }

  // presupuesto-prestaciones (design.md D1/D7, tasks.md 4.4): mismo patrón que
  // handleDireccionesChange. `SupabasePacienteRepository.actualizarPaciente` persiste el diff
  // contra `pacientes.prestaciones` (fix/pacientes-prestaciones-persistencia) — la baja siempre es
  // lógica (`activa: false`), nunca un DELETE físico.
  async function handlePrestacionesChange(prestaciones: Prestacion[]) {
    if (paciente === null) return;
    setSectionError(null);
    try {
      await actualizar(paciente.id, { prestaciones });
    } catch (err) {
      setSectionError(toErrorMessage(err));
    }
  }

  async function handleCoberturasChange(coberturas: Cobertura[]) {
    if (paciente === null) return;
    setSectionError(null);
    try {
      await actualizar(paciente.id, { coberturas });
    } catch (err) {
      setSectionError(toErrorMessage(err));
    }
  }

  const estado = paciente?.cud ? estadoCud(paciente.cud, new Date()) : null;

  return (
    <div className="flex flex-col gap-xl py-xxl px-xl">
      <VolverAlListadoLink onClick={onBack} />

      {paciente && (
        <BajaLogicaControl
          activo={paciente.activo !== false}
          entidad="paciente"
          onCambiar={(activo) => actualizar(paciente.id, { activo })}
        />
      )}

      <Section label="Paciente" title={paciente ? nombreCompleto(paciente) : 'Nuevo paciente'}>
        {paciente && !editing ? (
          <PacienteResumen paciente={paciente} obrasSociales={obrasSociales} onEdit={() => setEditing(true)} />
        ) : (
          <PacienteForm
            initial={
              paciente
                ? {
                    apellido: paciente.apellido,
                    segundoApellido: paciente.segundoApellido,
                    nombre: paciente.nombre,
                    segundoNombre: paciente.segundoNombre,
                    fechaNacimiento: paciente.fechaNacimiento,
                    dni: paciente.dni,
                    cuilTitular: paciente.cuilTitular,
                    diagnostico: paciente.diagnostico,
                    condicion: paciente.condicion,
                    accesorioMovilidad: paciente.accesorioMovilidad,
                    obraSocialId: paciente.obraSocialId,
                    numeroAfiliado: paciente.numeroAfiliado,
                    amparoJudicial: paciente.amparoJudicial,
                    amparoJudicialAclaracion: paciente.amparoJudicialAclaracion,
                  }
                : undefined
            }
            obrasSociales={obrasSociales}
            onSubmit={handleSubmitGeneral}
            mostrarCobertura={paciente === null}
            onCancel={paciente ? () => setEditing(false) : onBack}
            submitting={submitting}
            submitError={submitError}
          />
        )}
      </Section>

      {/* tasks.md 5.1 (integracion-pacientes), design.md D9 #7/#8/#10: cartel agrupado — campos
          que se ven en pantalla pero no persisten limpio contra pacientes.paciente/clinicos.
          El formato del identificador de afiliado (#1) salió de este cartel: ya no es un dato del
          paciente, se muestra derivado (solo lectura) de ObraSocial.formatoAfiliado — RF-106,
          ver openspec/changes/integracion-obra-social/design.md D12. */}
      {/* tasks.md 5.2 (integracion-pacientes), design.md D3/D9 #2: cartel separado — el número de
          afiliado depende de un permiso de otro módulo, no del de Pacientes. */}
      {paciente && (
        <>
          {sectionError && <Alert tone="danger">{sectionError}</Alert>}

          <Section
            label="Datos sensibles"
            title="Certificado Único de Discapacidad (CUD)"
            action={estado && <Chip kind={CUD_CHIP_KIND[estado]}>{CUD_CHIP_LABEL[estado]}</Chip>}
          >
            <div className="mt-md">
              <CudFields value={paciente.cud} onChange={handleCudChange} />
            </div>
          </Section>

          <Section label="Datos sensibles" title="Personas a cargo">
            {/* Discrepancia nueva (2026-08-05, pedido directo de la usuaria, fuera del docx): ver
                knowledge-base/04_modelo_de_datos.md §Discrepancias, entrada "Personas a Cargo". */}
            <PersonasACargoEditor personasACargo={paciente.personasACargo} onChange={handlePersonasACargoChange} />
          </Section>

          <Section label="Traslados" title="Direcciones">
            <DireccionesEditor
              direcciones={paciente.direcciones}
              onChange={handleDireccionesChange}
              documentosPorDireccion={documentosPorDireccion}
            />
          </Section>

          {/* datos-paciente-por-anio: obra social/afiliado, destinos habituales y prestaciones
              viven por año ("carpetas"). */}
          <PacienteCarpetasAnio
            paciente={paciente}
            obrasSociales={obrasSociales}
            recorridoHabitualRepository={recorridoHabitualRepository}
            onPrestacionesChange={handlePrestacionesChange}
            onCoberturasChange={handleCoberturasChange}
          />

          <Section label="Documentación" title="Checklist documental">
            {/* documentos-checklist-por-actividad (tasks.md 8.5, design.md Checkpoint (h)): la
                asociación documento↔actividad (agrupacionId en el frontend) no tiene columna real
                en pacientes.documentos todavía — ver knowledge-base/04_modelo_de_datos.md
                §Discrepancias, entrada "Documentación del paciente por actividad — sin columna
                real". */}
            {/* documentos-transferencia-actividad (tasks.md §7, design.md D5, `documento-avisos-
                modelo-datos` spec): la clienta pidió que "marcar una actividad" lleve a su
                documentación, y prometió un video mostrando el flujo — el video todavía no llegó
                (Checkpoint (a)). Exportar (3.b) y transferir (3.c) YA se implementaron con el
                veredicto que la usuaria confirmó — este aviso es SOLO sobre lo que sigue abierto:
                la navegación. Se retira cuando el video llegue y ese checkpoint se cierre. */}
            <AvisoPendienteCliente>
              La clienta pidió que, al marcar una actividad (identificada por su domicilio), el
              sistema lleve directamente a su documentación — y prometió un video mostrando ese
              flujo. El video todavía no llegó, así que esa navegación **no está implementada
              todavía**: por ahora, cada bloque de documentación se consulta desplazándose
              manualmente por esta sección. Cuando el video llegue, se define la forma exacta (un
              botón "Ver documentación" por actividad es la lectura más literal del pedido, pero
              el video puede mostrar algo distinto) y este aviso se retira.
            </AvisoPendienteCliente>
            {/* documentos-checklist-items-por-actividad (tasks.md 8.4, design.md Checkpoint (f)
                VEREDICTO opción A): distinto del AvisoModeloDatos de arriba (ese habla de la
                columna `direccion_id`) — este habla de si el CONTENIDO del checklist varía según
                el tipo de actividad, que es un supuesto del EQUIPO (hipótesis de la usuaria), no
                feedback textual de Andrea Pastor, a diferencia de los otros refinamientos de esta
                pantalla. Se retira (o se reescribe como confirmado) recién con veredicto real —
                tasks.md 8.5. */}
            <PacienteDocumentos
              pacienteId={paciente.id}
              pacienteNombre={nombreCompleto(paciente)}
              obraSocialId={paciente.obraSocialId}
              obraSocialRepository={obraSocialRepository}
              documentoRepository={documentoRepository}
              requisitosActividadRepository={requisitosActividadRepository}
              direcciones={paciente.direcciones}
            />
          </Section>
        </>
      )}

      {paciente && eliminar && (
        <EliminarEntidadControl
          entidad="paciente"
          onEliminar={() => eliminar(paciente.id)}
          onEliminado={() => onEliminado?.()}
        />
      )}

      <VolverAlListadoButton onClick={onBack} />
    </div>
  );
}

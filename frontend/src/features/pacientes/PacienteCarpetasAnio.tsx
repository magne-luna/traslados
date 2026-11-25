import { useState } from 'react';
import { AvisoModeloDatos, Button, Section, TopTabs } from '../../design-system/components';
import { Alert } from '../../design-system/feedback';
import type { RecorridoHabitualRepository } from '../../shared/lib/pacientes/RecorridoHabitualRepository';
import type { ObraSocial } from '../../shared/types/obraSocial';
import type { Cobertura, Paciente } from '../../shared/types/paciente';
import type { Prestacion } from '../../shared/types/prestacion';
import type { RecorridoHabitual } from '../../shared/types/recorridoHabitual';
import { aniosDelPaciente } from './aniosDelPaciente';
import { CoberturasAnioEditor } from './CoberturasAnioEditor';
import { anioTieneDatos, copiarAnio } from './copiarAnio';
import { PrestacionesEditor } from './PrestacionesEditor';
import { RecorridosHabitualesEditor } from './RecorridosHabitualesEditor';

interface Props {
  paciente: Paciente;
  obrasSociales: ObraSocial[];
  recorridoHabitualRepository?: RecorridoHabitualRepository;
  onPrestacionesChange: (prestaciones: Prestacion[]) => Promise<void> | void;
  onCoberturasChange: (coberturas: Cobertura[]) => Promise<void> | void;
  /** Inyectable para tests; por defecto, hoy. */
  hoy?: Date;
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Ocurrió un error inesperado.';
}

// "Carpetas por año" de la ficha (datos-paciente-por-anio D1, spec "Pestañas por año"): obra social
// y afiliado, destinos habituales y prestaciones del año elegido. Los datos fijos (nombre, DNI,
// CUIL, nacimiento) y el resto de la ficha quedan fuera de las pestañas.
export function PacienteCarpetasAnio({
  paciente,
  obrasSociales,
  recorridoHabitualRepository,
  onPrestacionesChange,
  onCoberturasChange,
  hoy = new Date(),
}: Props) {
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [recorridos, setRecorridos] = useState<RecorridoHabitual[]>([]);
  // Remonta el editor de destinos para que relea después de copiar un año.
  const [versionDestinos, setVersionDestinos] = useState(0);
  const [copiando, setCopiando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prestaciones = paciente.prestaciones ?? [];
  const coberturas = paciente.coberturas ?? [];
  const anios = aniosDelPaciente({ prestaciones, recorridos, coberturas, hoy });
  const anioAnterior = anio - 1;
  const puedeCopiar =
    !anioTieneDatos({ prestaciones, recorridos, anio }) && anioTieneDatos({ prestaciones, recorridos, anio: anioAnterior });

  async function handleCopiar() {
    setCopiando(true);
    setError(null);
    try {
      const copia = copiarAnio({ prestaciones, recorridos, desde: anioAnterior, hasta: anio, nuevoId: () => crypto.randomUUID() });
      if (copia.prestaciones.length > 0) await onPrestacionesChange([...prestaciones, ...copia.prestaciones]);
      if (recorridoHabitualRepository) {
        for (const destino of copia.recorridos) await recorridoHabitualRepository.create(destino);
        setVersionDestinos((v) => v + 1);
      }
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setCopiando(false);
    }
  }

  return (
    <Section label="Carpetas por año" title="Datos por año">
      <AvisoModeloDatos>
        El docx (Traslados-Modelo-Datos.docx) no tiene año en Prestaciones ni en Recorridos: se
        agregó para trabajar cada paciente por año (2025 en cobro, 2026 en curso, 2027 en
        preparación). La obra social y el afiliado se guardan por período en "Cobertura del
        Paciente", como en el docx.
      </AvisoModeloDatos>

      <TopTabs tabs={anios.map((a) => ({ label: String(a), active: a === anio, onClick: () => setAnio(a) }))} />

      {error && <Alert tone="danger">{error}</Alert>}

      {puedeCopiar && (
        <div className="flex justify-end">
          <Button variant="secondary" requiereEscritura disabled={copiando} onClick={() => void handleCopiar()}>
            Copiar desde {anioAnterior}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-xl">
        <div className="flex flex-col gap-sm">
          <h3 className="m-0 font-heading text-[15px] font-bold text-ink">Obra social y afiliado</h3>
          <CoberturasAnioEditor
            anio={anio}
            coberturas={coberturas}
            obrasSociales={obrasSociales}
            onChange={(siguientes) => void onCoberturasChange(siguientes)}
          />
        </div>

        {recorridoHabitualRepository && (
          <div className="flex flex-col gap-sm">
            <h3 className="m-0 font-heading text-[15px] font-bold text-ink">Destinos habituales</h3>
            <RecorridosHabitualesEditor
              key={versionDestinos}
              pacienteId={paciente.id}
              direcciones={paciente.direcciones}
              repository={recorridoHabitualRepository}
              anio={anio}
              onRecorridosChange={setRecorridos}
            />
          </div>
        )}

        <div className="flex flex-col gap-sm">
          <h3 className="m-0 font-heading text-[15px] font-bold text-ink">Prestaciones</h3>
          <PrestacionesEditor
            pacienteId={paciente.id}
            prestaciones={prestaciones}
            onChange={(siguientes) => void onPrestacionesChange(siguientes)}
            anio={anio}
          />
        </div>
      </div>
    </Section>
  );
}

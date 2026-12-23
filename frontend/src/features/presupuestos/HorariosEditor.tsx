import { useId } from 'react';
import { Button } from '../../design-system/components';
import { Input, Select } from '../../design-system/form';
import type { Prestacion } from '../../shared/types/prestacion';
import type { HorarioTraslado } from '../../shared/types/presupuesto';
import type { DiaSemana } from '../../shared/types/recorridoHabitual';
import { ORDEN_DIAS } from '../../shared/lib/presupuestos/horarios';

const DIAS: { value: DiaSemana; corto: string; largo: string }[] = [
  { value: 'lunes', corto: 'Lun', largo: 'Lunes' },
  { value: 'martes', corto: 'Mar', largo: 'Martes' },
  { value: 'miercoles', corto: 'Mié', largo: 'Miércoles' },
  { value: 'jueves', corto: 'Jue', largo: 'Jueves' },
  { value: 'viernes', corto: 'Vie', largo: 'Viernes' },
  { value: 'sabado', corto: 'Sáb', largo: 'Sábado' },
  { value: 'domingo', corto: 'Dom', largo: 'Domingo' },
];

interface HorariosEditorProps {
  horarios: HorarioTraslado[];
  /** Terapias del paciente para el año del presupuesto — inyectadas por PresupuestoForm. */
  prestaciones: Pick<Prestacion, 'id' | 'nombre'>[];
  onChange: (horarios: HorarioTraslado[]) => void;
}

// Grilla de horarios del presupuesto (propuesta punto 3, Andrea 2026-12-22): un renglón por cada
// combinación de terapia + días + entrada/salida. Componente controlado puro, sin red — mismo
// espíritu que PresupuestoLineasEditor. Los renglones no tienen id propio (es una lista chica que se
// guarda entera), así que se identifican por posición.
export function HorariosEditor({ horarios, prestaciones, onChange }: HorariosEditorProps) {
  const idBase = useId();

  function actualizar(indice: number, patch: Partial<HorarioTraslado>) {
    onChange(horarios.map((horario, i) => (i === indice ? { ...horario, ...patch } : horario)));
  }

  function toggleDia(indice: number, dia: DiaSemana) {
    const dias = horarios[indice]?.dias ?? [];
    actualizar(indice, {
      dias: dias.includes(dia) ? dias.filter((d) => d !== dia) : ORDEN_DIAS.filter((d) => d === dia || dias.includes(d)),
    });
  }

  return (
    <div className="flex flex-col gap-sm">
      <span className="font-body text-[12px] font-semibold text-muted">Horarios</span>

      {horarios.length === 0 && (
        <p className="m-0 font-body text-sm text-muted">No hay horarios cargados. Agregá uno por cada combinación de días y horario.</p>
      )}

      {horarios.map((horario, indice) => {
        const n = indice + 1;
        const id = `${idBase}-${indice}`;
        return (
          <div key={indice} className="flex flex-wrap items-end gap-md rounded-sm border border-border p-md">
            <Select
              id={`${id}-terapia`}
              aria-label={`Terapia (horario ${n})`}
              fullWidth={false}
              value={horario.prestacionId ?? ''}
              onChange={(event) => actualizar(indice, { prestacionId: event.target.value || undefined })}
            >
              <option value="">Sin terapia</option>
              {prestaciones.map((prestacion) => (
                <option key={prestacion.id} value={prestacion.id}>
                  {prestacion.nombre}
                </option>
              ))}
            </Select>

            <div className="flex flex-wrap gap-xs">
              {DIAS.map((dia) => (
                <label
                  key={dia.value}
                  htmlFor={`${id}-${dia.value}`}
                  className="flex items-center gap-xs rounded-sm border border-border px-sm py-xs font-body text-[13px] text-text"
                >
                  <input
                    id={`${id}-${dia.value}`}
                    type="checkbox"
                    aria-label={`${dia.largo} (horario ${n})`}
                    checked={horario.dias.includes(dia.value)}
                    onChange={() => toggleDia(indice, dia.value)}
                  />
                  {dia.corto}
                </label>
              ))}
            </div>

            <Input
              id={`${id}-entrada`}
              type="time"
              aria-label={`Entrada (horario ${n})`}
              fullWidth={false}
              value={horario.entrada ?? ''}
              onChange={(event) => actualizar(indice, { entrada: event.target.value || undefined })}
            />
            <Input
              id={`${id}-salida`}
              type="time"
              aria-label={`Salida (horario ${n})`}
              fullWidth={false}
              value={horario.salida ?? ''}
              onChange={(event) => actualizar(indice, { salida: event.target.value || undefined })}
            />

            <Button
              type="button"
              variant="secondary"
              size="sm"
              ariaLabel={`Quitar horario ${n}`}
              onClick={() => onChange(horarios.filter((_, i) => i !== indice))}
            >
              Quitar
            </Button>
          </div>
        );
      })}

      <div>
        <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...horarios, { dias: [] }])}>
          + Agregar horario
        </Button>
      </div>
    </div>
  );
}

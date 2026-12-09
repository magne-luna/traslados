import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecorridoHabitualRepository } from '../../shared/lib/pacientes/RecorridoHabitualRepository';
import type { ObraSocial } from '../../shared/types/obraSocial';
import type { Paciente } from '../../shared/types/paciente';
import type { Prestacion } from '../../shared/types/prestacion';
import { PacienteCarpetasAnio } from './PacienteCarpetasAnio';

// datos-paciente-por-anio, tasks.md 6.1 / 6.6 / 6.7.

const hoy = new Date('2026-10-14T12:00:00');
const obrasSociales = [{ id: 'os-a', nombre: 'OSECAC' }] as unknown as ObraSocial[];

function paciente(prestaciones: Prestacion[]): Paciente {
  return {
    id: 'pac',
    apellido: 'Gómez',
    nombre: 'Martina',
    fechaNacimiento: '2015-01-01',
    dni: '1',
    cuilTitular: '1',
    diagnostico: '',
    accesorioMovilidad: [],
    obraSocialId: 'os-a',
    numeroAfiliado: { valor: '' },
    cud: null,
    direcciones: [],
    personasACargo: [],
    amparoJudicial: false,
    prestaciones,
    coberturas: [],
  };
}

const to2025: Prestacion = { id: 'to-25', pacienteId: 'pac', nombre: 'TO 2025', activa: true, anio: 2025 };
const to2026: Prestacion = { id: 'to-26', pacienteId: 'pac', nombre: 'Terapia ocupacional', activa: true, anio: 2026 };

function repo(overrides: Partial<RecorridoHabitualRepository> = {}): RecorridoHabitualRepository {
  return { list: async () => [], create: async (d) => ({ ...d, id: 'nuevo' }), remove: async () => undefined, ...overrides };
}

function renderCarpetas(prestaciones: Prestacion[], props: Partial<React.ComponentProps<typeof PacienteCarpetasAnio>> = {}) {
  return render(
    <PacienteCarpetasAnio
      paciente={paciente(prestaciones)}
      obrasSociales={obrasSociales}
      recorridoHabitualRepository={repo()}
      onPrestacionesChange={vi.fn()}
      onCoberturasChange={vi.fn()}
      hoy={hoy}
      {...props}
    />,
  );
}

describe('PacienteCarpetasAnio', () => {
  it('pestañas: años con datos + actual + siguiente, con el actual seleccionado', () => {
    renderCarpetas([to2025, to2026]);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['2025', '2026', '2027']);
    expect(screen.getByRole('tab', { name: '2026' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Terapia ocupacional')).toBeInTheDocument();
  });

  it('cambiar de pestaña muestra los datos de ese año', async () => {
    const user = userEvent.setup();
    renderCarpetas([to2025, to2026]);
    await user.click(screen.getByRole('tab', { name: '2025' }));
    expect(screen.getByText('TO 2025')).toBeInTheDocument();
    expect(screen.queryByText('Terapia ocupacional')).not.toBeInTheDocument();
  });

  it('muestra el aviso de discrepancia de datos por año', () => {
    renderCarpetas([to2026]);
    const notas = screen.getAllByRole('note').map((n) => n.textContent ?? '');
    expect(notas.some((t) => /por año/i.test(t) && /Traslados-Modelo-Datos/.test(t))).toBe(true);
  });

  it('"Copiar desde 2026" solo en un año vacío; copia prestaciones activas y destinos', async () => {
    const user = userEvent.setup();
    const onPrestacionesChange = vi.fn();
    const create = vi.fn(async (d: Parameters<RecorridoHabitualRepository['create']>[0]) => ({ ...d, id: 'r-nuevo' }));
    const destino2026 = { id: 'r-26', pacienteId: 'pac', direccionInicialId: 'a', direccionFinalId: 'b', diaSemana: 'lunes' as const, hora: '08:00', anio: 2026 };
    renderCarpetas([to2026], { onPrestacionesChange, recorridoHabitualRepository: repo({ list: async () => [destino2026], create }) });

    expect(screen.queryByRole('button', { name: /copiar desde/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: '2027' }));
    await user.click(await screen.findByRole('button', { name: /copiar desde 2026/i }));

    await waitFor(() => expect(onPrestacionesChange).toHaveBeenCalledTimes(1));
    const enviadas = onPrestacionesChange.mock.calls[0]?.[0] as Prestacion[];
    expect(enviadas).toHaveLength(2);
    expect(enviadas[1]).toMatchObject({ nombre: 'Terapia ocupacional', anio: 2027 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ anio: 2027, hora: '08:00' }));
  });
});

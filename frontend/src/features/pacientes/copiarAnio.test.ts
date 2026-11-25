import { describe, expect, it } from 'vitest';
import type { Prestacion } from '../../shared/types/prestacion';
import type { RecorridoHabitual } from '../../shared/types/recorridoHabitual';
import { anioTieneDatos, copiarAnio } from './copiarAnio';

// datos-paciente-por-anio, tasks.md 5.3 (spec "Preparar un año copiando el anterior").

const prestaciones: Prestacion[] = [
  { id: 'p1', pacienteId: 'pac', nombre: 'TO', activa: true, anio: 2026 },
  { id: 'p2', pacienteId: 'pac', nombre: 'Psicología', activa: false, anio: 2026 },
  { id: 'p3', pacienteId: 'pac', nombre: 'Kine', activa: true, anio: 2025 },
];
const recorridos: RecorridoHabitual[] = [
  { id: 'r1', pacienteId: 'pac', direccionInicialId: 'a', direccionFinalId: 'b', diaSemana: 'lunes', hora: '08:00', anio: 2026 },
  { id: 'r2', pacienteId: 'pac', direccionInicialId: 'b', direccionFinalId: 'a', diaSemana: 'lunes', hora: '16:00', anio: 2025 },
];

describe('copiarAnio', () => {
  it('copia solo las prestaciones activas y todos los destinos del año origen, como filas nuevas del año destino', () => {
    const copia = copiarAnio({ prestaciones, recorridos, desde: 2026, hasta: 2027, nuevoId: () => 'nuevo' });

    expect(copia.prestaciones).toEqual([{ id: 'nuevo', pacienteId: 'pac', nombre: 'TO', activa: true, anio: 2027 }]);
    expect(copia.recorridos).toEqual([
      { pacienteId: 'pac', direccionInicialId: 'a', direccionFinalId: 'b', diaSemana: 'lunes', hora: '08:00', anio: 2027 },
    ]);
  });

  it('no toca el año origen', () => {
    copiarAnio({ prestaciones, recorridos, desde: 2026, hasta: 2027, nuevoId: () => 'nuevo' });
    expect(prestaciones[0]?.anio).toBe(2026);
  });

  it('anioTieneDatos: con alguna prestación (activa o no) o destino del año → true', () => {
    expect(anioTieneDatos({ prestaciones, recorridos, anio: 2026 })).toBe(true);
    expect(anioTieneDatos({ prestaciones, recorridos, anio: 2027 })).toBe(false);
  });
});

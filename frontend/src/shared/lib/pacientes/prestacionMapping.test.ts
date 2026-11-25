import { describe, expect, it } from 'vitest';
import type { NuevaPrestacion, Prestacion } from '../../types/prestacion';
import { parsePrestacionRow, toNuevaPrestacionRow, toPrestacionRow, toPrestacionRows } from './prestacionMapping';

describe('parsePrestacionRow', () => {
  it('mapea una fila completa de pacientes.prestaciones', () => {
    const row = {
      id: 'prest-1',
      paciente_id: 'pac-1',
      nombre: 'Kinesiología',
      descripcion: 'Sesión semanal',
      activa: true,
    };

    expect(parsePrestacionRow(row)).toEqual({
      id: 'prest-1',
      pacienteId: 'pac-1',
      nombre: 'Kinesiología',
      descripcion: 'Sesión semanal',
      activa: true,
      anio: new Date().getFullYear(),
    });
  });

  it('sin descripcion, queda undefined; activa false se respeta tal cual (no se fuerza a true)', () => {
    const row = { id: 'prest-2', paciente_id: 'pac-1', nombre: 'Fonoaudiología', activa: false };

    expect(parsePrestacionRow(row)).toEqual({
      id: 'prest-2',
      pacienteId: 'pac-1',
      nombre: 'Fonoaudiología',
      descripcion: undefined,
      activa: false,
      anio: new Date().getFullYear(),
    });
  });

  it('activa ausente o con un valor no booleano degrada a true (mismo default que la columna, nunca "inactiva" por omisión)', () => {
    const row = { id: 'prest-3', paciente_id: 'pac-1', nombre: 'Terapia ocupacional' };

    expect(parsePrestacionRow(row)?.activa).toBe(true);
  });

  it('robustez: fila malformada (sin id, sin paciente_id, sin nombre, o nombre vacío) devuelve null en vez de romper', () => {
    expect(parsePrestacionRow({ paciente_id: 'pac-1', nombre: 'Kinesiología' })).toBeNull();
    expect(parsePrestacionRow({ id: 'prest-1', nombre: 'Kinesiología' })).toBeNull();
    expect(parsePrestacionRow({ id: 'prest-1', paciente_id: 'pac-1' })).toBeNull();
    expect(parsePrestacionRow({ id: 'prest-1', paciente_id: 'pac-1', nombre: '' })).toBeNull();
    expect(parsePrestacionRow(null)).toBeNull();
    expect(parsePrestacionRow('prest-1')).toBeNull();
  });
});

describe('toPrestacionRow / toPrestacionRows', () => {
  const kinesiologia: Prestacion = {
    id: 'prest-1',
    pacienteId: 'pac-1',
    nombre: 'Kinesiología',
    descripcion: 'Sesión semanal',
    activa: true,
    anio: 2026,
  };

  it('mapea una Prestacion del dominio a la fila de escritura, con descripción trimeada', () => {
    const conEspacios: Prestacion = { ...kinesiologia, descripcion: '  Sesión semanal  ' };

    expect(toPrestacionRow(conEspacios)).toEqual({
      id: 'prest-1',
      paciente_id: 'pac-1',
      nombre: 'Kinesiología',
      descripcion: 'Sesión semanal',
      activa: true,
      anio: 2026,
    });
  });

  it('sin descripción (undefined o cadena vacía), escribe null', () => {
    const sinDescripcion: Prestacion = { ...kinesiologia, descripcion: undefined };
    const conVacia: Prestacion = { ...kinesiologia, descripcion: '   ' };

    expect(toPrestacionRow(sinDescripcion).descripcion).toBeNull();
    expect(toPrestacionRow(conVacia).descripcion).toBeNull();
  });

  it('conserva activa: false al escribir (la baja lógica viaja tal cual, nunca se reescribe a true)', () => {
    const inactiva: Prestacion = { ...kinesiologia, activa: false };

    expect(toPrestacionRow(inactiva).activa).toBe(false);
  });

  it('toPrestacionRows mapea varias prestaciones en orden', () => {
    const fonoaudiologia: Prestacion = { id: 'prest-2', pacienteId: 'pac-1', nombre: 'Fonoaudiología', activa: true, anio: 2026 };

    const rows = toPrestacionRows([kinesiologia, fonoaudiologia]);

    expect(rows).toHaveLength(2);
    expect(rows[0]?.nombre).toBe('Kinesiología');
    expect(rows[1]?.nombre).toBe('Fonoaudiología');
  });

  it('sin prestaciones, devuelve []', () => {
    expect(toPrestacionRows([])).toEqual([]);
  });
});

describe('toNuevaPrestacionRow', () => {
  it('mapea el payload de alta sin id, con activa tal como venga (siempre true en un alta real)', () => {
    const nueva: NuevaPrestacion = { pacienteId: 'pac-1', nombre: 'Kinesiología', activa: true, anio: 2026 };

    expect(toNuevaPrestacionRow(nueva)).toEqual({
      paciente_id: 'pac-1',
      nombre: 'Kinesiología',
      descripcion: null,
      activa: true,
      anio: 2026,
    });
    expect('id' in toNuevaPrestacionRow(nueva)).toBe(false);
  });
});

// datos-paciente-por-anio, tasks.md 4.1.
describe('prestacionMapping — año', () => {
  it('lee anio de la fila', () => {
    expect(parsePrestacionRow({ id: 'p1', paciente_id: 'pac', nombre: 'Hidroterapia', activa: true, anio: 2027 })?.anio).toBe(2027);
  });

  it('fila sin anio (backend viejo) → año en curso', () => {
    expect(parsePrestacionRow({ id: 'p1', paciente_id: 'pac', nombre: 'Hidroterapia', activa: true })?.anio).toBe(new Date().getFullYear());
  });

  it('escribe anio en el upsert y en el alta', () => {
    expect(toPrestacionRow({ id: 'p1', pacienteId: 'pac', nombre: 'TO', activa: true, anio: 2027 }).anio).toBe(2027);
    expect(toNuevaPrestacionRow({ pacienteId: 'pac', nombre: 'TO', activa: true, anio: 2027 }).anio).toBe(2027);
  });
});

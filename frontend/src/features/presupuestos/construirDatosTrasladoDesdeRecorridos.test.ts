import { describe, expect, it } from 'vitest';
import type { RecorridoHabitual } from '../../shared/types/recorridoHabitual';
import type { Direccion } from '../../shared/types/paciente';
import { construirDatosTrasladoDesdeRecorridos } from './construirDatosTrasladoDesdeRecorridos';

const casa: Direccion = { id: 'dir-casa', tipo: 'domicilio', calle: 'San Martín 123', localidad: 'Quilmes' };
const escuela: Direccion = { id: 'dir-escuela', tipo: 'escuela-especial', calle: 'Belgrano 456', localidad: 'Quilmes' };
const direcciones = [casa, escuela];

describe('construirDatosTrasladoDesdeRecorridos (tasks.md 8.5, design.md D2)', () => {
  it('sin recorridos: devuelve la grilla vacía y ningún otro campo', () => {
    const resultado = construirDatosTrasladoDesdeRecorridos([], direcciones);
    expect(resultado).toEqual({ horarios: [] });
  });

  it('un solo recorrido (solo ida): copia origen/destino/horario de entrada, sin vuelta', () => {
    const recorridos: RecorridoHabitual[] = [
      { id: 'r1', pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana: 'lunes', hora: '08:00', anio: 2026 },
    ];

    const resultado = construirDatosTrasladoDesdeRecorridos(recorridos, direcciones);

    expect(resultado).toEqual({
      origenIda: 'San Martín 123, Quilmes',
      destinoIda: 'Belgrano 456, Quilmes',
      horarios: [{ dias: ['lunes'], entrada: '08:00' }],
    });
  });

  it('ida y vuelta exacta (mismo par de direcciones invertido): completa el tramo de vuelta', () => {
    const recorridos: RecorridoHabitual[] = [
      { id: 'r1', pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana: 'lunes', hora: '08:00', anio: 2026 },
      { id: 'r2', pacienteId: 'p1', direccionInicialId: 'dir-escuela', direccionFinalId: 'dir-casa', diaSemana: 'lunes', hora: '16:30', anio: 2026 },
    ];

    const resultado = construirDatosTrasladoDesdeRecorridos(recorridos, direcciones);

    expect(resultado).toEqual({
      origenIda: 'San Martín 123, Quilmes',
      destinoIda: 'Belgrano 456, Quilmes',
      origenVuelta: 'Belgrano 456, Quilmes',
      destinoVuelta: 'San Martín 123, Quilmes',
      horarios: [{ dias: ['lunes'], entrada: '08:00', salida: '16:30' }],
    });
  });

  it('varios días con el mismo horario: un solo renglón con los días en orden de semana', () => {
    const recorridos: RecorridoHabitual[] = [
      { id: 'r1', pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana: 'miercoles', hora: '08:00', anio: 2026 },
      { id: 'r2', pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana: 'lunes', hora: '08:00', anio: 2026 },
      { id: 'r3', pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana: 'viernes', hora: '08:00', anio: 2026 },
    ];

    const resultado = construirDatosTrasladoDesdeRecorridos(recorridos, direcciones);

    expect(resultado.horarios).toEqual([{ dias: ['lunes', 'miercoles', 'viernes'], entrada: '08:00' }]);
  });

  // El caso de la propuesta (Andrea, 2026-12-22): mar y jue de 12 a 14, mié y vie de 15 a 17, sáb.
  it('días con horarios distintos: un renglón por cada combinación de entrada/salida', () => {
    const ida = (id: string, diaSemana: RecorridoHabitual['diaSemana'], hora: string): RecorridoHabitual => ({
      id, pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana, hora, anio: 2026,
    });
    const vuelta = (id: string, diaSemana: RecorridoHabitual['diaSemana'], hora: string): RecorridoHabitual => ({
      id, pacienteId: 'p1', direccionInicialId: 'dir-escuela', direccionFinalId: 'dir-casa', diaSemana, hora, anio: 2026,
    });
    const recorridos = [
      ida('r1', 'jueves', '12:00'), vuelta('r2', 'jueves', '14:00'),
      ida('r3', 'martes', '12:00'), vuelta('r4', 'martes', '14:00'),
      ida('r5', 'miercoles', '15:00'), vuelta('r6', 'miercoles', '17:00'),
      ida('r7', 'viernes', '15:00'), vuelta('r8', 'viernes', '17:00'),
      ida('r9', 'sabado', '10:00'),
    ];

    const resultado = construirDatosTrasladoDesdeRecorridos(recorridos, direcciones);

    expect(resultado.horarios).toEqual([
      { dias: ['martes', 'jueves'], entrada: '12:00', salida: '14:00' },
      { dias: ['miercoles', 'viernes'], entrada: '15:00', salida: '17:00' },
      { dias: ['sabado'], entrada: '10:00' },
    ]);
  });

  it('dos recorridos que NO son el camino inverso exacto: no inventa un tramo de vuelta', () => {
    const otraDireccion: Direccion = { id: 'dir-terapia', tipo: 'terapia', calle: 'Rivadavia 789', localidad: 'Quilmes' };
    const recorridos: RecorridoHabitual[] = [
      { id: 'r1', pacienteId: 'p1', direccionInicialId: 'dir-casa', direccionFinalId: 'dir-escuela', diaSemana: 'lunes', hora: '08:00', anio: 2026 },
      { id: 'r2', pacienteId: 'p1', direccionInicialId: 'dir-escuela', direccionFinalId: 'dir-terapia', diaSemana: 'lunes', hora: '14:00', anio: 2026 },
    ];

    const resultado = construirDatosTrasladoDesdeRecorridos(recorridos, [...direcciones, otraDireccion]);

    expect(resultado.origenVuelta).toBeUndefined();
    expect(resultado.destinoVuelta).toBeUndefined();
    expect(resultado.horarios).toEqual([{ dias: ['lunes'], entrada: '08:00' }]);
  });

  it('direccionId sin correspondencia en el catálogo del paciente: usa el fallback "Dirección desconocida", sin lanzar', () => {
    const recorridos: RecorridoHabitual[] = [
      { id: 'r1', pacienteId: 'p1', direccionInicialId: 'dir-borrada', direccionFinalId: 'dir-escuela', diaSemana: 'lunes', hora: '08:00', anio: 2026 },
    ];

    const resultado = construirDatosTrasladoDesdeRecorridos(recorridos, direcciones);

    expect(resultado.origenIda).toBe('Dirección desconocida');
    expect(resultado.destinoIda).toBe('Belgrano 456, Quilmes');
  });
});

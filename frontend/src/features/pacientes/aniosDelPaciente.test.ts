import { describe, expect, it } from 'vitest';
import { aniosDelPaciente } from './aniosDelPaciente';

// datos-paciente-por-anio, tasks.md 4.3 (spec "Pestañas por año en la ficha del paciente").

const hoy = new Date('2026-10-14T12:00:00');

describe('aniosDelPaciente', () => {
  it('con datos 2025 y 2026 → 2025, 2026 y 2027', () => {
    expect(aniosDelPaciente({ prestaciones: [{ anio: 2025 }, { anio: 2026 }], recorridos: [], coberturas: [], hoy })).toEqual([2025, 2026, 2027]);
  });

  it('paciente nuevo → año actual y siguiente', () => {
    expect(aniosDelPaciente({ prestaciones: [], recorridos: [], coberturas: [], hoy })).toEqual([2026, 2027]);
  });

  it('cuenta destinos y coberturas (una cobertura abierta no agrega años futuros)', () => {
    expect(
      aniosDelPaciente({
        prestaciones: [],
        recorridos: [{ anio: 2028 }],
        coberturas: [{ fechaDesde: '2024-03-01', fechaHasta: '2024-12-31' }, { fechaDesde: '2025-01-01' }],
        hoy,
      }),
    ).toEqual([2024, 2025, 2026, 2027, 2028]);
  });
});

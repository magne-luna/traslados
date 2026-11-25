import { describe, expect, it } from 'vitest';
import type { Cobertura } from '../../types/paciente';
import { cerrarYAbrirCobertura, coberturaVigente, coberturasDelAnio, validarSolapeCoberturas } from './coberturas';

// datos-paciente-por-anio, tasks.md 4.5 / 4.7 (spec "Obra social y afiliado por período").

const osA: Cobertura = { id: 'c1', obraSocialId: 'os-a', numeroAfiliado: 'A1', fechaDesde: '2027-01-01', fechaHasta: '2027-07-31' };
const osB: Cobertura = { id: 'c2', obraSocialId: 'os-b', numeroAfiliado: 'B1', fechaDesde: '2027-08-01' };

describe('coberturaVigente', () => {
  it('devuelve la cobertura cuyo período incluye la fecha (bordes incluidos)', () => {
    expect(coberturaVigente([osA, osB], '2027-07-31')).toBe(osA);
    expect(coberturaVigente([osA, osB], '2027-08-01')).toBe(osB);
    expect(coberturaVigente([osA, osB], '2030-01-01')).toBe(osB);
  });

  it('sin cobertura vigente → undefined', () => {
    expect(coberturaVigente([osA, osB], '2026-12-31')).toBeUndefined();
    expect(coberturaVigente([], '2027-01-01')).toBeUndefined();
  });
});

describe('coberturasDelAnio', () => {
  it('cambio de OS a mitad de año: 2027 muestra las dos, 2028 solo la abierta', () => {
    expect(coberturasDelAnio([osB, osA], 2027)).toEqual([osA, osB]);
    expect(coberturasDelAnio([osA, osB], 2028)).toEqual([osB]);
    expect(coberturasDelAnio([osA, osB], 2026)).toEqual([]);
  });
});

describe('validarSolapeCoberturas', () => {
  it('detecta dos coberturas que se superponen', () => {
    const nueva: Cobertura = { id: 'c3', obraSocialId: 'os-c', numeroAfiliado: '', fechaDesde: '2027-06-01' };
    expect(validarSolapeCoberturas([osA, nueva])).toMatch(/superpon/i);
  });

  it('coberturas contiguas no se superponen; hasta antes que desde es un error', () => {
    expect(validarSolapeCoberturas([osA, osB])).toBeNull();
    expect(validarSolapeCoberturas([{ ...osA, fechaHasta: '2026-12-01' }])).toMatch(/anterior/i);
  });
});

describe('cerrarYAbrirCobertura', () => {
  it('cerrar la vigente el día anterior y abrir la nueva', () => {
    const vigente: Cobertura = { id: 'c1', obraSocialId: 'os-a', numeroAfiliado: 'A1', fechaDesde: '2027-01-01' };
    const resultado = cerrarYAbrirCobertura([vigente], { obraSocialId: 'os-b', numeroAfiliado: 'B1', fechaDesde: '2027-08-01' });
    expect(resultado).toEqual([
      { ...vigente, fechaHasta: '2027-07-31' },
      { obraSocialId: 'os-b', numeroAfiliado: 'B1', fechaDesde: '2027-08-01' },
    ]);
  });
});

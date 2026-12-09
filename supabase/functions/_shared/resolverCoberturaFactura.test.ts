// deno test supabase/functions/_shared/resolverCoberturaFactura.test.ts
//
// datos-paciente-por-anio, tasks.md 3.1 (design.md D4): la factura sale a nombre de la obra social
// del PRESUPUESTO (no de la "actual" del paciente) y el nº de afiliado es el de la cobertura de esa
// obra social vigente en la fecha inicial de la factura.

import { assertEquals } from 'jsr:@std/assert@1';
import { resolverCoberturaFactura } from './resolverCoberturaFactura.ts';

const OS_A = 'os-a';
const OS_B = 'os-b';

const coberturas = [
  { obraSocialId: OS_A, numAfiliado: 'A-111', fechaDesde: '2027-01-01', fechaHasta: '2027-07-31' },
  { obraSocialId: OS_B, numAfiliado: 'B-222', fechaDesde: '2027-08-01', fechaHasta: null },
];

Deno.test('cobertura única: OS del presupuesto y su afiliado', () => {
  const r = resolverCoberturaFactura({
    obraSocialPresupuesto: OS_B,
    obraSocialPaciente: OS_B,
    coberturas: [coberturas[1]!],
    fecha: '2027-09-01',
  });
  assertEquals(r, { obraSocialId: OS_B, numAfiliado: 'B-222' });
});

Deno.test('cambio de OS a mitad de año: factura de un presupuesto viejo sale con OS A aunque el paciente ya esté en OS B', () => {
  const r = resolverCoberturaFactura({
    obraSocialPresupuesto: OS_A,
    obraSocialPaciente: OS_B,
    coberturas,
    fecha: '2027-03-01',
  });
  assertEquals(r, { obraSocialId: OS_A, numAfiliado: 'A-111' });
});

Deno.test('sin presupuesto (factura sin autorización): cae a la OS actual del paciente', () => {
  const r = resolverCoberturaFactura({
    obraSocialPresupuesto: null,
    obraSocialPaciente: OS_B,
    coberturas,
    fecha: '2027-09-01',
  });
  assertEquals(r, { obraSocialId: OS_B, numAfiliado: 'B-222' });
});

Deno.test('sin cobertura vigente en la fecha (ej. factura 2025 en cobro): usa la más reciente de esa OS, no bloquea', () => {
  const r = resolverCoberturaFactura({
    obraSocialPresupuesto: OS_A,
    obraSocialPaciente: OS_B,
    coberturas,
    fecha: '2025-06-01',
  });
  assertEquals(r, { obraSocialId: OS_A, numAfiliado: 'A-111' });
});

Deno.test('ninguna cobertura de esa OS: afiliado vacío (igual que antes)', () => {
  const r = resolverCoberturaFactura({
    obraSocialPresupuesto: 'os-c',
    obraSocialPaciente: OS_B,
    coberturas,
    fecha: '2027-09-01',
  });
  assertEquals(r, { obraSocialId: 'os-c', numAfiliado: '' });
});

Deno.test('sin obra social por ningún lado → null', () => {
  const r = resolverCoberturaFactura({ obraSocialPresupuesto: null, obraSocialPaciente: null, coberturas: [], fecha: '2027-01-01' });
  assertEquals(r, null);
});

// deno test supabase/functions/facturar/facturaPdf.test.ts
import { assertEquals, assert, assertStringIncludes } from 'jsr:@std/assert@1';
import {
  construirFacturaPdf,
  fechaAr,
  LEYENDA_DEFENSA_CONSUMIDOR_PBA,
  leyendasPie,
  winAnsi,
  type DatosFacturaPdf,
} from './facturaPdf.ts';

Deno.test('winAnsi: la flecha U+2192 (rompía drawText) pasa a "->"', () => {
  assertEquals(winAnsi('Casa → Escuela'), 'Casa -> Escuela');
});

Deno.test('winAnsi: comillas tipográficas y puntos suspensivos a ASCII', () => {
  assertEquals(winAnsi('“hola” … ‘chau’'), '"hola" ... \'chau\'');
});

Deno.test('winAnsi: conserva Latin-1 y los extras de CP1252 que pdf-lib sí soporta', () => {
  assertEquals(winAnsi('Kinesiología — €10 • ™ – ñ'), 'Kinesiología — €10 • ™ – ñ');
});

Deno.test('winAnsi: cualquier otro carácter no representable cae a "?"', () => {
  assertEquals(winAnsi('emoji 😀 y kanji 日'), 'emoji ? y kanji ?');
});

const DATOS: DatosFacturaPdf = {
  emisor: { razonSocial: 'Andrea Pastor', cuit: '23468145219', domicilio: 'Calle 1', iibb: '—', inicioActividades: '2020-01-01' },
  receptor: { razonSocial: 'OSDE', cuit: '30525889352', condicionIva: 'IVA Sujeto Exento', domicilio: 'Av 2' },
  comprobante: {
    letra: 'B', ptoVta: 1, nro: 27, fechaEmision: '2026-08-31',
    periodoDesde: '2026-08-01', periodoHasta: '2026-08-31', vtoPago: '2026-09-30',
    mesFacturado: 8, anioFacturado: 2026, ambiente: 'homologacion',
  },
  detalle: { descripcion: 'Traslados Escuela → domicilio', dias: 20, valorKm: 300, cantidadKm: 10 },
  importes: { neto: 1652.89, iva: 347.11, total: 2000 },
  cae: { valor: '86350829117767', vencimiento: '2026-09-10' },
  asistencias: [
    { fecha: '2026-08-03', prestacion: 'Kinesiología', dependencia: 'Casa', retorno: 'Escuela → Casa' },
  ],
};

Deno.test('construirFacturaPdf: no rompe con flechas en la descripción / asistencias y devuelve un PDF', async () => {
  const bytes = await construirFacturaPdf(DATOS);
  assert(bytes.length > 0);
  const cabecera = new TextDecoder().decode(bytes.slice(0, 5));
  assertStringIncludes(cabecera, '%PDF-');
});

Deno.test('fechaAr: ISO y aaaammdd (vencimiento del CAE de ARCA) se muestran dd/mm/aaaa', () => {
  assertEquals(fechaAr('2026-08-31'), '31/08/2026');
  assertEquals(fechaAr('20260910'), '10/09/2026');
  assertEquals(fechaAr('—'), '—');
});

Deno.test('LEYENDA_DEFENSA_CONSUMIDOR_PBA: texto exacto de la Ley 13.987 / Res. 386/2026 (reemplaza al 0800-222-9042)', () => {
  assertEquals(LEYENDA_DEFENSA_CONSUMIDOR_PBA, 'Orientación al Consumidor Provincia de Buenos Aires 148');
  assertEquals(winAnsi(LEYENDA_DEFENSA_CONSUMIDOR_PBA), LEYENDA_DEFENSA_CONSUMIDOR_PBA);
});

Deno.test('leyendasPie: la leyenda de Defensa del Consumidor PBA sale en todo comprobante, sea A, B o C', () => {
  for (const letra of ['A', 'B', 'C'] as const) {
    const leyendas = leyendasPie({ ...DATOS, comprobante: { ...DATOS.comprobante, letra } });
    assert(leyendas.includes(LEYENDA_DEFENSA_CONSUMIDOR_PBA), `falta en factura ${letra}`);
  }
});

Deno.test('construirFacturaPdf: con el vencimiento del CAE en aaaammdd (como lo devuelve ARCA) también genera el PDF con QR', async () => {
  const bytes = await construirFacturaPdf({ ...DATOS, cae: { valor: DATOS.cae.valor, vencimiento: '20260910' } });
  assert(bytes.length > 0);
});

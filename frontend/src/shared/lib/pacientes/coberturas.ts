// Coberturas por período (datos-paciente-por-anio D3): funciones puras sobre `Cobertura[]`. Las
// fechas son ISO `YYYY-MM-DD`, así que comparar strings alcanza (orden lexicográfico = cronológico).

import type { Cobertura, NuevaCobertura } from '../../types/paciente';

type CoberturaPeriodo = Pick<Cobertura, 'fechaDesde' | 'fechaHasta'>;

function incluye(c: CoberturaPeriodo, fecha: string): boolean {
  return c.fechaDesde <= fecha && (c.fechaHasta === undefined || fecha <= c.fechaHasta);
}

function seSuperponen(a: CoberturaPeriodo, b: CoberturaPeriodo): boolean {
  const finA = a.fechaHasta ?? '9999-12-31';
  const finB = b.fechaHasta ?? '9999-12-31';
  return a.fechaDesde <= finB && b.fechaDesde <= finA;
}

function porFechaDesde<T extends CoberturaPeriodo>(a: T, b: T): number {
  return a.fechaDesde < b.fechaDesde ? -1 : a.fechaDesde > b.fechaDesde ? 1 : 0;
}

/** Cobertura vigente en `fecha` (la base garantiza que hay a lo sumo una). */
export function coberturaVigente<T extends CoberturaPeriodo>(coberturas: readonly T[], fecha: string): T | undefined {
  return coberturas.find((c) => incluye(c, fecha));
}

/** Coberturas cuyo período se superpone con el año, ordenadas por fecha desde. */
export function coberturasDelAnio<T extends CoberturaPeriodo>(coberturas: readonly T[], anio: number): T[] {
  const anioPeriodo = { fechaDesde: `${anio}-01-01`, fechaHasta: `${anio}-12-31` };
  return coberturas.filter((c) => seSuperponen(c, anioPeriodo)).sort(porFechaDesde);
}

/** Espejo del trigger `trg_coberturas_sin_solape` (45601): mensaje o `null` si son válidas. */
export function validarSolapeCoberturas(coberturas: readonly CoberturaPeriodo[]): string | null {
  if (coberturas.some((c) => c.fechaHasta !== undefined && c.fechaHasta < c.fechaDesde)) {
    return 'La fecha hasta no puede ser anterior a la fecha desde.';
  }
  const ordenadas = [...coberturas].sort(porFechaDesde);
  for (let i = 1; i < ordenadas.length; i += 1) {
    const anterior = ordenadas[i - 1];
    const actual = ordenadas[i];
    if (anterior && actual && seSuperponen(anterior, actual)) {
      return 'Las coberturas del paciente no pueden superponerse en el tiempo.';
    }
  }
  return null;
}

/** Día anterior a una fecha ISO (en UTC, sin sorpresas de zona horaria). */
export function diaAnterior(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** "Cambiar de obra social": cierra la cobertura abierta el día anterior a la nueva y agrega la
 *  nueva al final. Las demás quedan igual. */
export function cerrarYAbrirCobertura<T extends CoberturaPeriodo>(coberturas: readonly T[], nueva: NuevaCobertura): Array<T | NuevaCobertura> {
  const cerradas = coberturas.map((c) =>
    c.fechaHasta === undefined && c.fechaDesde < nueva.fechaDesde ? { ...c, fechaHasta: diaAnterior(nueva.fechaDesde) } : c,
  );
  return [...cerradas, nueva];
}

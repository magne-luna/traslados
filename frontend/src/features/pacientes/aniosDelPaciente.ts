// Años de la ficha del paciente ("carpetas", datos-paciente-por-anio D1 / DA-8): los años con
// prestaciones, destinos habituales o coberturas, más el año actual y el siguiente, ascendentes.

interface ConAnio {
  anio: number;
}

interface PeriodoCobertura {
  fechaDesde: string;
  fechaHasta?: string;
}

export function aniosDelPaciente({
  prestaciones,
  recorridos,
  coberturas,
  hoy,
}: {
  prestaciones: readonly ConAnio[];
  recorridos: readonly ConAnio[];
  coberturas: readonly PeriodoCobertura[];
  hoy: Date;
}): number[] {
  const actual = hoy.getFullYear();
  const anios = new Set<number>([actual, actual + 1]);
  for (const p of prestaciones) anios.add(p.anio);
  for (const r of recorridos) anios.add(r.anio);
  for (const c of coberturas) {
    const desde = Number(c.fechaDesde.slice(0, 4));
    // Una cobertura abierta no inventa años futuros: llega hasta el año actual.
    const hasta = c.fechaHasta !== undefined ? Number(c.fechaHasta.slice(0, 4)) : Math.max(desde, actual);
    if (!Number.isFinite(desde) || !Number.isFinite(hasta)) continue;
    for (let anio = desde; anio <= hasta; anio += 1) anios.add(anio);
  }
  return [...anios].sort((a, b) => a - b);
}

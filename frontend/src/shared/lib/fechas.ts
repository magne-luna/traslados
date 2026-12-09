// Fechas sin hora ('YYYY-MM-DD', tal como las guarda Postgres `date` y las devuelve un
// <input type="date">). NUNCA `new Date(iso)` con estos strings: JS los interpreta como medianoche
// UTC y en Argentina (UTC-3) eso es el día anterior a las 21:00, así que `toLocaleDateString`
// o `getDate()` muestran un día menos (bug reportado 2026-12-09: 12/11/2014 se veía 11/11/2014).

function partes(iso: string): [number, number, number] {
  const [anio = 0, mes = 1, dia = 1] = iso.slice(0, 10).split('-').map(Number);
  return [anio, mes, dia];
}

/** 'YYYY-MM-DD' -> 'D/M/YYYY' (mismo formato que `toLocaleDateString('es-AR')`), sin pasar por Date. */
export function formatearFechaIso(iso: string, siVacia = ''): string {
  if (!iso) return siVacia;
  const [anio, mes, dia] = partes(iso);
  return `${dia}/${mes}/${anio}`;
}

/** 'YYYY-MM-DD' -> Date a medianoche LOCAL de ese día (para comparar con `new Date()` del usuario). */
export function parsearFechaIso(iso: string): Date {
  const [anio, mes, dia] = partes(iso);
  return new Date(anio, mes - 1, dia);
}

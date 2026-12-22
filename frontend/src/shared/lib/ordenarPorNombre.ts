const collator = new Intl.Collator('es', { sensitivity: 'base' });

/** Orden alfabético en español (Andrea, 2026-12-21): sin distinguir mayúsculas ni acentos e
 * ignorando espacios en los extremos. Estable (los empates conservan el orden de entrada) y sin
 * mutar la entrada. Para listados cuyo nombre se resuelve client-side (presupuestos, facturas). */
export function ordenarPorNombre<T>(items: readonly T[], nombreDe: (item: T) => string): T[] {
  return [...items].sort((a, b) => collator.compare(nombreDe(a).trim(), nombreDe(b).trim()));
}

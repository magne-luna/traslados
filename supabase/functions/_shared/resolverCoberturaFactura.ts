// datos-paciente-por-anio (design.md D4): de qué obra social y con qué nº de afiliado sale una
// factura. Función pura, sin I/O — `facturar/index.ts` lee las filas y llama acá.
//
// - Obra social: la del PRESUPUESTO (vía factura → autorización → presupuesto), que es la que
//   autorizó la prestación. Antes se tomaba `paciente.obra_social_id`: con un cambio de obra social
//   a mitad de año, una factura de un presupuesto viejo salía a nombre de la obra social nueva.
//   Sin presupuesto (facturas sin autorización) cae a la obra social actual del paciente.
// - Afiliado: cobertura de esa obra social vigente en `fecha` (fecha inicial de la factura). Si no
//   hay ninguna vigente (ej. factura 2025 en cobro y coberturas creadas desde 2026-01-01 por la
//   migración), usa la más reciente de esa obra social — mismo comportamiento que antes, nunca
//   bloquea la emisión. Sin ninguna cobertura de esa obra social → afiliado vacío.

export interface CoberturaFila {
  obraSocialId: string;
  numAfiliado: string;
  /** ISO `YYYY-MM-DD`. */
  fechaDesde: string;
  /** ISO `YYYY-MM-DD` o `null` = abierta. */
  fechaHasta: string | null;
}

export interface ResolverCoberturaFacturaInput {
  obraSocialPresupuesto: string | null;
  obraSocialPaciente: string | null;
  coberturas: readonly CoberturaFila[];
  /** ISO `YYYY-MM-DD`. */
  fecha: string;
}

export interface CoberturaFactura {
  obraSocialId: string;
  numAfiliado: string;
}

export function resolverCoberturaFactura(input: ResolverCoberturaFacturaInput): CoberturaFactura | null {
  const obraSocialId = input.obraSocialPresupuesto || input.obraSocialPaciente;
  if (!obraSocialId) return null;

  const deEsaObraSocial = input.coberturas.filter((c) => c.obraSocialId === obraSocialId);
  const vigente = deEsaObraSocial.find(
    (c) => c.fechaDesde <= input.fecha && (c.fechaHasta === null || input.fecha <= c.fechaHasta),
  );
  const masReciente = [...deEsaObraSocial].sort((a, b) => (a.fechaDesde < b.fechaDesde ? 1 : -1))[0];

  return { obraSocialId, numAfiliado: (vigente ?? masReciente)?.numAfiliado ?? '' };
}

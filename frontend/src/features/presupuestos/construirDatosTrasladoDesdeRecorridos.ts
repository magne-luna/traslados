// Función pura (tasks.md 8.5, design.md D2 "Lo que SÍ se hace para no retipear"): resuelve el
// contenido del botón "Traer de los destinos habituales del paciente" de PresupuestoForm.
// Copy-on-create, nunca referencia viva (D2) — el resultado es un objeto plano que el formulario
// mezcla en su propio estado editable; esta función no toca React ni el repository.
//
// RecorridoHabitual (RF-110) es una fila por (diaSemana, hora), con una sola hora y una sola
// dirección de origen/destino — no modela "ida/vuelta" como un par explícito. El bloque del
// presupuesto sí lo hace (origenIda/destinoIda + origenVuelta/destinoVuelta + horarioEntrada/
// horarioSalida). Esta función traduce lo primero a lo segundo con una heurística acotada y
// documentada, no inventada por adivinanza numérica (eso sigue prohibido, D3/Open Question 1):
//
//   1. El recorrido con la `hora` más temprana de la semana se toma como el tramo de IDA
//      (origen/destino de ida) — la lectura más simple de "llegada a la actividad".
//   2. Si existe otro recorrido cuyo origen/destino es el camino inverso exacto de ese tramo de ida,
//      se toma como el tramo de VUELTA. Si no existe, el traslado se copia como solo-ida.
//   3. Grilla de horarios (propuesta punto 3, Andrea 2026-12-22): por cada día, la entrada es el
//      primer viaje del día y la salida es el viaje inverso exacto de ese mismo día (si no hay, el
//      renglón queda sin salida — no se inventa). Los días con el mismo par entrada/salida se
//      agrupan en un solo renglón ("Mar y Jue 12:00–14:00"). Sin terapia: `RecorridoHabitual` no
//      sabe a qué prestación corresponde cada viaje; se asigna a mano después.
//   4. Los kilómetros y `diasMensuales` NO se copian: `RecorridoHabitual` no los modela en absoluto
//      (RF-110 no tiene noción de km), así que no hay nada real que traer — quedan para carga
//      manual, igual que el resto del bloque (D2, "carga manual" del km del formulario de la
//      obra social).
//
// Los campos quedan editables tras la copia (spec "Copiar y luego editar"): esta función solo
// calcula el valor sugerido inicial.

import type { RecorridoHabitual } from '../../shared/types/recorridoHabitual';
import type { Direccion } from '../../shared/types/paciente';
import type { DatosTraslado, HorarioTraslado } from '../../shared/types/presupuesto';
import { ORDEN_DIAS } from '../../shared/lib/presupuestos/horarios';

function textoDireccion(direcciones: Direccion[], direccionId: string): string {
  const direccion = direcciones.find((d) => d.id === direccionId);
  // Mismo criterio que FacturaResumen.tsx/HojaDeRutaImprimible.tsx/RecorridoCard.tsx: resolver una
  // dirección a texto legible, con el mismo fallback cuando el id no aparece en el catálogo.
  return direccion ? `${direccion.calle}, ${direccion.localidad}` : 'Dirección desconocida';
}

function esInverso(a: RecorridoHabitual, b: RecorridoHabitual): boolean {
  return b.direccionInicialId === a.direccionFinalId && b.direccionFinalId === a.direccionInicialId;
}

function porHora(a: RecorridoHabitual, b: RecorridoHabitual): number {
  return a.hora.localeCompare(b.hora);
}

/** Un renglón por cada par entrada/salida distinto, con sus días en orden de semana. */
function grillaDesdeRecorridos(recorridos: RecorridoHabitual[]): HorarioTraslado[] {
  const grilla: HorarioTraslado[] = [];
  for (const dia of ORDEN_DIAS) {
    const [primero, ...resto] = recorridos.filter((r) => r.diaSemana === dia).sort(porHora);
    if (!primero) continue;
    const entrada = primero.hora;
    const salida = resto.find((r) => esInverso(primero, r))?.hora;
    const existente = grilla.find((h) => h.entrada === entrada && h.salida === salida);
    if (existente) {
      existente.dias.push(dia);
    } else {
      grilla.push({ dias: [dia], entrada, ...(salida !== undefined ? { salida } : {}) });
    }
  }
  return grilla;
}

/**
 * Resultado parcial de `DatosTraslado` a partir de los `RecorridoHabitual` vigentes de un
 * paciente. `recorridos.length === 0` no debería llegar acá (el botón que lo dispara ya queda
 * deshabilitado en ese caso, spec "Paciente sin destinos habituales") — igual devuelve una grilla
 * vacía en vez de lanzar, para no depender de esa garantía externa.
 */
export function construirDatosTrasladoDesdeRecorridos(
  recorridos: RecorridoHabitual[],
  direcciones: Direccion[],
): Partial<DatosTraslado> {
  const horarios = grillaDesdeRecorridos(recorridos);
  const [ida, ...resto] = [...recorridos].sort(porHora);
  if (!ida) return { horarios };

  const vuelta = resto.find((recorrido) => esInverso(ida, recorrido));

  return {
    origenIda: textoDireccion(direcciones, ida.direccionInicialId),
    destinoIda: textoDireccion(direcciones, ida.direccionFinalId),
    ...(vuelta
      ? {
          origenVuelta: textoDireccion(direcciones, vuelta.direccionInicialId),
          destinoVuelta: textoDireccion(direcciones, vuelta.direccionFinalId),
        }
      : {}),
    horarios,
  };
}

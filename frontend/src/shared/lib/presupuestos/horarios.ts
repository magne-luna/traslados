import type { HorarioTraslado } from '../../types/presupuesto';
import type { DiaSemana } from '../../types/recorridoHabitual';

export const ORDEN_DIAS: readonly DiaSemana[] = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

/** Unión de los días de todos los renglones, en orden de semana. Es lo que se guarda en
 * `dias_semana` (la columna sigue existiendo y se deriva de la grilla, nunca se carga aparte). */
export function diasDeLaGrilla(horarios: readonly HorarioTraslado[]): DiaSemana[] {
  return ORDEN_DIAS.filter((dia) => horarios.some((h) => h.dias.includes(dia)));
}

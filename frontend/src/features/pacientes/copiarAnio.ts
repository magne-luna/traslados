// "Preparar <año> copiando <año anterior>" (datos-paciente-por-anio D5): función pura que arma las
// filas nuevas. Copia las prestaciones ACTIVAS y todos los destinos habituales; nunca
// presupuestos, autorizaciones ni coberturas. Las filas del año origen no se tocan.

import type { Prestacion } from '../../shared/types/prestacion';
import type { NuevoRecorridoHabitual, RecorridoHabitual } from '../../shared/types/recorridoHabitual';

export function anioTieneDatos({
  prestaciones,
  recorridos,
  anio,
}: {
  prestaciones: readonly Prestacion[];
  recorridos: readonly RecorridoHabitual[];
  anio: number;
}): boolean {
  return prestaciones.some((p) => p.anio === anio) || recorridos.some((r) => r.anio === anio);
}

export function copiarAnio({
  prestaciones,
  recorridos,
  desde,
  hasta,
  nuevoId,
}: {
  prestaciones: readonly Prestacion[];
  recorridos: readonly RecorridoHabitual[];
  desde: number;
  hasta: number;
  nuevoId: () => string;
}): { prestaciones: Prestacion[]; recorridos: NuevoRecorridoHabitual[] } {
  return {
    prestaciones: prestaciones
      .filter((p) => p.anio === desde && p.activa)
      .map((p) => ({ ...p, id: nuevoId(), anio: hasta })),
    recorridos: recorridos
      .filter((r) => r.anio === desde)
      .map(({ id: _id, ...resto }) => ({ ...resto, anio: hasta })),
  };
}

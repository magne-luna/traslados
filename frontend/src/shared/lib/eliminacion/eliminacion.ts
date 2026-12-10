// Eliminación definitiva (change eliminacion-definitiva-y-filtro-vehiculos, design.md D1-D4).
// Una sola implementación para las 4 entidades: llama a la RPC `<schema>.eliminar_<entidad>(p_id)`
// (que chequea historial y borra en la misma transacción) y después limpia en Storage los archivos
// cuyas claves devolvió la RPC. La limpieza es best-effort: si falla, la fila ya no existe y no hay
// nada que revertir, así que se informa la cantidad de archivos que quedaron huérfanos.

export type EntidadEliminable = 'paciente' | 'obra social' | 'vehículo' | 'conductor';

export type TipoHistorial = 'presupuestos' | 'facturas' | 'hojas_de_ruta' | 'pacientes' | 'recorridos';

export type Historial = Partial<Record<TipoHistorial, number>>;

export interface ResultadoEliminacion {
  /** Archivos que no se pudieron borrar de Storage (0 = todo limpio). */
  archivosHuerfanos: number;
}

export interface ConfigEliminacion {
  entidad: EntidadEliminable;
  schema: string;
  rpc: string;
  /** `null` = la entidad no tiene documentación con archivo. */
  bucket: string | null;
}

export const CONFIG_ELIMINACION = {
  paciente: { entidad: 'paciente', schema: 'pacientes', rpc: 'eliminar_paciente', bucket: 'documentos-pacientes' },
  obraSocial: { entidad: 'obra social', schema: 'obra_social', rpc: 'eliminar_obra_social', bucket: null },
  vehiculo: { entidad: 'vehículo', schema: 'conductores', rpc: 'eliminar_vehiculo', bucket: 'documentos-vehiculos' },
  conductor: { entidad: 'conductor', schema: 'conductores', rpc: 'eliminar_conductor', bucket: 'documentos-conductores' },
} as const satisfies Record<string, ConfigEliminacion>;

export interface ErrorPostgrest {
  code?: string;
  message: string;
  details?: string | null;
}

/** Subconjunto de supabase-js que usa la eliminación (inyectable para testear sin red). */
export interface ClienteEliminacion {
  schema(schema: string): {
    rpc(fn: string, args: { p_id: string }): PromiseLike<{ data: unknown; error: ErrorPostgrest | null }>;
  };
  storage: {
    from(bucket: string): {
      remove(paths: string[]): PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

/** La entidad tiene historial: no se borró nada. `message` ya es el texto para la UI. */
export class EntidadConHistorialError extends Error {
  readonly historial: Historial;

  constructor(entidad: EntidadEliminable, historial: Historial) {
    super(mensajeHistorial(entidad, historial));
    this.name = 'EntidadConHistorialError';
    this.historial = historial;
  }
}

const TAMANIO_LOTE_STORAGE = 100;

export async function eliminarEntidad(
  cliente: ClienteEliminacion,
  config: ConfigEliminacion,
  id: string,
): Promise<ResultadoEliminacion> {
  const { data, error } = await cliente.schema(config.schema).rpc(config.rpc, { p_id: id });
  if (error) throw parsearErrorEliminacion(error, config.entidad);

  const claves = Array.isArray(data) ? data.filter((c): c is string => typeof c === 'string' && c !== '') : [];
  if (config.bucket === null || claves.length === 0) return { archivosHuerfanos: 0 };

  let archivosHuerfanos = 0;
  for (let i = 0; i < claves.length; i += TAMANIO_LOTE_STORAGE) {
    const lote = claves.slice(i, i + TAMANIO_LOTE_STORAGE);
    try {
      const { error: errorStorage } = await cliente.storage.from(config.bucket).remove(lote);
      if (errorStorage) archivosHuerfanos += lote.length;
    } catch {
      archivosHuerfanos += lote.length;
    }
  }
  return { archivosHuerfanos };
}

// ---------------------------------------------------------------------------------------------
// Errores
// ---------------------------------------------------------------------------------------------

/** "el paciente", "la obra social", … */
function conArticulo(entidad: EntidadEliminable): string {
  return `${entidad === 'obra social' ? 'la' : 'el'} ${entidad}`;
}

function esFemenino(entidad: EntidadEliminable): boolean {
  return entidad === 'obra social';
}

function sugerenciaBaja(entidad: EntidadEliminable): string {
  if (entidad === 'vehículo' || entidad === 'conductor') return 'Marcalo fuera de servicio en su lugar.';
  return esFemenino(entidad) ? 'Inactivala en su lugar.' : 'Inactivalo en su lugar.';
}

const TIPOS_HISTORIAL: readonly TipoHistorial[] = ['presupuestos', 'facturas', 'hojas_de_ruta', 'pacientes', 'recorridos'];

function parsearHistorial(details: string | null | undefined): Historial | null {
  if (!details) return null;
  let crudo: unknown;
  try {
    crudo = JSON.parse(details);
  } catch {
    return null;
  }
  if (typeof crudo !== 'object' || crudo === null) return null;
  const historial: Historial = {};
  for (const tipo of TIPOS_HISTORIAL) {
    const valor: unknown = Reflect.get(crudo, tipo);
    if (typeof valor === 'number' && valor > 0) historial[tipo] = valor;
  }
  return Object.keys(historial).length > 0 ? historial : null;
}

export function parsearErrorEliminacion(error: ErrorPostgrest, entidad: EntidadEliminable): Error {
  const vinculados = `No se puede eliminar ${conArticulo(entidad)}: tiene registros vinculados. ${sugerenciaBaja(entidad)}`;

  if (error.code === 'P0001' && error.message === 'tiene_historial') {
    const historial = parsearHistorial(error.details);
    return historial ? new EntidadConHistorialError(entidad, historial) : new Error(vinculados);
  }
  if (error.code === 'P0001' && error.message === 'no_encontrado_o_sin_permiso') {
    const pronombre = esFemenino(entidad) ? 'eliminarla' : 'eliminarlo';
    return new Error(`No se pudo eliminar ${conArticulo(entidad)}: no existe o no tenés permiso para ${pronombre}.`);
  }
  if (error.code === 'P0001' && error.message === 'sin_permiso_para_verificar') {
    return new Error(
      `No se pudo eliminar ${conArticulo(entidad)}: hace falta permiso de lectura en Pacientes para comprobar que ningún paciente la use.`,
    );
  }
  if (error.code === '23503') return new Error(vinculados);
  if (error.code === '42501' || error.code === 'PGRST301') return new Error(`No tenés permiso para eliminar ${conArticulo(entidad)}.`);
  return new Error(`No se pudo eliminar ${conArticulo(entidad)}. Probá de nuevo.`);
}

// ---------------------------------------------------------------------------------------------
// Mensaje de historial
// ---------------------------------------------------------------------------------------------

function unir(partes: string[]): string {
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

function contar(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export function mensajeHistorial(entidad: EntidadEliminable, historial: Historial): string {
  if (historial.recorridos !== undefined && (entidad === 'vehículo' || entidad === 'conductor')) {
    return `No se puede eliminar: está en ${contar(historial.recorridos, 'recorrido', 'recorridos')} de hojas de ruta. ${sugerenciaBaja(entidad)}`;
  }

  const partes: string[] = [];
  if (historial.presupuestos) partes.push(contar(historial.presupuestos, 'presupuesto', 'presupuestos'));
  if (historial.facturas) partes.push(contar(historial.facturas, 'factura', 'facturas'));
  if (historial.hojas_de_ruta) partes.push(contar(historial.hojas_de_ruta, 'hoja de ruta', 'hojas de ruta'));
  if (historial.pacientes) {
    partes.push(contar(historial.pacientes, 'paciente que la usa', 'pacientes que la usan'));
  }
  if (historial.recorridos) partes.push(contar(historial.recorridos, 'recorrido', 'recorridos'));

  return `No se puede eliminar: tiene ${unir(partes)}. ${sugerenciaBaja(entidad)}`;
}

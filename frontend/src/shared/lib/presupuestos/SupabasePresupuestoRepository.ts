import { supabase } from '../supabaseClient';
import type { PresupuestoRepository } from './PresupuestoRepository';
import { esErrorNotFound, mapearErrorEdgeFunction } from './edgeFunctionErrors';
import { PREFIJO_CLAVE_PRESUPUESTO, parsePresupuestoApi, toActualizarPresupuestoPayload, toCrearPresupuestoPayload } from './presupuestoMapping';
import { BUCKET, eliminarObjetoBestEffort, mapearErrorStorage, validarArchivo } from './SupabaseAutorizacionRepository';
import { nombreArchivoSeguro } from '../documentos/documentoMapping';
import type { Presupuesto } from '../../types/presupuesto';

// Implementación real de PresupuestoRepository (design.md D1/D2/D7 del change
// `integracion-presupuestos`): toda la I/O pasa por la Edge Function `presupuestos`
// (`supabase.functions.invoke`), nunca PostgREST directo — a diferencia de los repositories de
// pacientes/obras sociales/vehículos, acá el gateo de autorización vive del lado del servidor
// (`requirePermiso('presupuestos', …)`, D3) y este archivo no lo duplica: no consulta
// `modulos.permisos` ni `modulos.modulos` (verificado por test de código fuente, 3.10).
//
// El contrato de referencia es el `toApi()`/`toDb()` real de
// `supabase/functions/presupuestos/index.ts` (tasks.md 1.1) — los mapeos puros de
// `presupuestoMapping.ts` (sección 2) ya lo respetan, este archivo solo agrega la capa de I/O.

// Nadie lo importa todavía (tasks.md §3): el swap real ocurre en un único commit en la §4.

/** `id`s van en la URL sin percent-encode explícito: son UUIDs (sin caracteres reservados), y
 * `encodeURIComponent` sobre un UUID es un no-op. */
/** PATCH de solo `archivoUrl` (la columna real; `toDb()` de la Edge Function ya la acepta). */
async function patchArchivoUrl(id: string, archivoUrl: string | null): Promise<Presupuesto> {
  const { data, error } = await supabase.functions.invoke(`presupuestos/${id}`, { method: 'PATCH', body: { archivoUrl } });
  if (error) throw await mapearErrorEdgeFunction(error, { entidad: 'presupuesto', operacion: 'actualizar', id });
  const actualizado = parsePresupuestoApi(data);
  if (!actualizado) throw new Error('No se pudo guardar el presupuesto.');
  return actualizado;
}

/** Mismo reemplazo compensado que `subirArchivoAutorizacion`: UPLOAD -> PATCH -> borra el viejo; si
 * el PATCH falla se borra el nuevo y la fila queda intacta. Bucket compartido con autorizaciones
 * (su RLS es el permiso de `presupuestos`), carpeta `presupuestos/{id}/{uuid}/{nombre}`: el uuid
 * va como carpeta para que el último segmento sea el nombre que muestra `mapArchivoUrl`. */
async function subirArchivoPresupuesto(id: string, file: File): Promise<Presupuesto> {
  validarArchivo(file);
  const actual = await supabasePresupuestoRepository.getById(id);
  if (!actual) throw new Error(`No existe un presupuesto con id "${id}".`);
  const claveVieja = actual.archivo?.clave;

  const clave = `${PREFIJO_CLAVE_PRESUPUESTO}${id}/${crypto.randomUUID()}/${nombreArchivoSeguro(file.name)}`;
  const { error: errorUpload } = await supabase.storage.from(BUCKET).upload(clave, file, { upsert: false });
  if (errorUpload) throw mapearErrorStorage(errorUpload);

  let actualizado: Presupuesto;
  try {
    actualizado = await patchArchivoUrl(id, clave);
  } catch (err) {
    await eliminarObjetoBestEffort(clave);
    throw err;
  }
  if (claveVieja && claveVieja !== clave) await eliminarObjetoBestEffort(claveVieja);
  return actualizado;
}

async function quitarArchivoPresupuesto(id: string): Promise<Presupuesto> {
  const actual = await supabasePresupuestoRepository.getById(id);
  if (!actual) throw new Error(`No existe un presupuesto con id "${id}".`);
  if (!actual.archivo) return actual;
  const actualizado = await patchArchivoUrl(id, null);
  // Solo se borra lo que subió este flujo (clave propia); una URL legada no se toca.
  if (actual.archivo.clave) await eliminarObjetoBestEffort(actual.archivo.clave);
  return actualizado;
}

export const supabasePresupuestoRepository: PresupuestoRepository = {
  async list() {
    const { data, error } = await supabase.functions.invoke('presupuestos', { method: 'GET' });
    if (error) {
      throw await mapearErrorEdgeFunction(error, { entidad: 'presupuesto', operacion: 'listar' });
    }

    const filas = Array.isArray(data) ? data : [];
    const presupuestos = [];
    for (const fila of filas) {
      const parseado = parsePresupuestoApi(fila);
      if (parseado) presupuestos.push(parseado);
    }
    return presupuestos;
  },

  async getById(id) {
    const { data, error } = await supabase.functions.invoke(`presupuestos/${id}`, { method: 'GET' });
    if (error) {
      if (esErrorNotFound(error)) return null;
      throw await mapearErrorEdgeFunction(error, { entidad: 'presupuesto', operacion: 'obtener' });
    }
    return parsePresupuestoApi(data);
  },

  async create(nuevo) {
    const { data, error } = await supabase.functions.invoke('presupuestos', {
      method: 'POST',
      body: toCrearPresupuestoPayload(nuevo),
    });
    if (error) {
      throw await mapearErrorEdgeFunction(error, { entidad: 'presupuesto', operacion: 'crear' });
    }
    const creado = parsePresupuestoApi(data);
    if (!creado) throw new Error('No se pudo guardar el presupuesto.');
    return creado;
  },

  async createLote(nuevos) {
    const { data, error } = await supabase.functions.invoke('presupuestos', {
      method: 'POST',
      body: nuevos.map(toCrearPresupuestoPayload),
    });
    if (error) {
      throw await mapearErrorEdgeFunction(error, { entidad: 'presupuesto', operacion: 'crear' });
    }

    const filas = Array.isArray(data) ? data : [];
    const creados = [];
    for (const fila of filas) {
      const parseado = parsePresupuestoApi(fila);
      if (!parseado) throw new Error('No se pudo guardar el presupuesto.');
      creados.push(parseado);
    }
    // El servidor SIEMPRE confirma exactamente N filas para un lote de N ítems (atomicidad de
    // crear_presupuestos_lote, D2): si confirma menos, algo se perdió entre el request y la
    // respuesta — nunca se devuelve un lote parcial silenciosamente.
    if (creados.length !== nuevos.length) throw new Error('No se pudo guardar el presupuesto.');
    return creados;
  },

  async update(id, cambios) {
    const { data, error } = await supabase.functions.invoke(`presupuestos/${id}`, {
      method: 'PATCH',
      body: toActualizarPresupuestoPayload(cambios),
    });
    if (error) {
      // A diferencia de getById (3.5), acá el 404 SÍ lanza — con el mismo mensaje que ya lanza
      // `mockPresupuestoRepository.update()`, contrato que la feature ya asume (tasks.md 3.7).
      throw await mapearErrorEdgeFunction(error, { entidad: 'presupuesto', operacion: 'actualizar', id });
    }
    const actualizado = parsePresupuestoApi(data);
    if (!actualizado) throw new Error('No se pudo guardar el presupuesto.');
    return actualizado;
  },

  uploadArchivo: subirArchivoPresupuesto,
  removeArchivo: quitarArchivoPresupuesto,
};

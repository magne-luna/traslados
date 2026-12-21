import { beforeEach, describe, expect, it, vi } from 'vitest';

// Subida real del archivo del presupuesto (bug de vault/anotaciones.md: el archivo elegido nunca
// llegaba al servidor). Mismo patrón que uploadArchivo/removeArchivo de autorizaciones: bucket
// `documentos-autorizaciones` (RLS = permiso de presupuestos), carpeta `presupuestos/`.

interface InvokeRespuesta {
  data: unknown;
  error: null | { context: Response };
}
const functionsInvoke = vi.fn<(nombre: string, opciones?: { method?: string; body?: unknown }) => Promise<InvokeRespuesta>>();
const storageUpload = vi.fn<(bucket: string, path: string) => Promise<{ data: { path: string } | null; error: null }>>();
const storageRemove = vi.fn<(bucket: string, paths: string[]) => Promise<{ data: null; error: null }>>();

vi.mock('../supabaseClient', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => functionsInvoke(...(args as [string, { method?: string; body?: unknown }?])) },
    storage: {
      from: (bucket: string) => ({
        upload: (path: string) => storageUpload(bucket, path),
        remove: (paths: string[]) => storageRemove(bucket, paths),
      }),
    },
  },
}));

const { supabasePresupuestoRepository } = await import('./SupabasePresupuestoRepository');

const BASE = { id: 'p1', pacienteId: 'pac1', obraSocialId: 'os1', monto: 15000, fechaEmision: '2026-01-15' };
const pdf = (nombre: string) => new File(['x'], nombre, { type: 'application/pdf' });

function responderGetYPatch(archivoActual: string | null) {
  functionsInvoke.mockImplementation((_nombre, opciones) => {
    if (opciones?.method === 'GET') return Promise.resolve({ data: { ...BASE, archivoUrl: archivoActual }, error: null });
    const body = opciones?.body as { archivoUrl?: string | null };
    return Promise.resolve({ data: { ...BASE, archivoUrl: body.archivoUrl }, error: null });
  });
}

describe('supabasePresupuestoRepository.uploadArchivo()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageUpload.mockImplementation((_b, path) => Promise.resolve({ data: { path }, error: null }));
    storageRemove.mockResolvedValue({ data: null, error: null });
  });

  it('sube a documentos-autorizaciones bajo presupuestos/{id}/, guarda la clave por PATCH y devuelve el archivo', async () => {
    responderGetYPatch(null);

    const actualizado = await supabasePresupuestoRepository.uploadArchivo('p1', pdf('informe.pdf'));

    expect(storageUpload).toHaveBeenCalledWith('documentos-autorizaciones', expect.stringMatching(/^presupuestos\/p1\/[^/]+\/informe\.pdf$/));
    const patch = functionsInvoke.mock.calls.find(([, o]) => o?.method === 'PATCH');
    expect(patch?.[0]).toBe('presupuestos/p1');
    expect(patch?.[1]?.body).toEqual({ archivoUrl: storageUpload.mock.calls[0]?.[1] });
    expect(actualizado.archivo?.nombre).toBe('informe.pdf');
    expect(storageRemove).not.toHaveBeenCalled();
  });

  it('reemplazo: borra el archivo anterior recién después del PATCH', async () => {
    responderGetYPatch('presupuestos/p1/viejo/anterior.pdf');

    await supabasePresupuestoRepository.uploadArchivo('p1', pdf('nuevo.pdf'));

    expect(storageRemove).toHaveBeenCalledWith('documentos-autorizaciones', ['presupuestos/p1/viejo/anterior.pdf']);
  });

  it('tipo no permitido: rechaza sin tocar Storage ni la Edge Function', async () => {
    await expect(
      supabasePresupuestoRepository.uploadArchivo('p1', new File(['x'], 'a.docx', { type: 'application/msword' })),
    ).rejects.toThrow(/PDF, JPG o PNG/);
    expect(storageUpload).not.toHaveBeenCalled();
    expect(functionsInvoke).not.toHaveBeenCalled();
  });
});

describe('supabasePresupuestoRepository.removeArchivo()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageRemove.mockResolvedValue({ data: null, error: null });
  });

  it('PATCH archivoUrl null y borra el objeto del bucket', async () => {
    responderGetYPatch('presupuestos/p1/uuid/informe.pdf');

    const actualizado = await supabasePresupuestoRepository.removeArchivo('p1');

    const patch = functionsInvoke.mock.calls.find(([, o]) => o?.method === 'PATCH');
    expect(patch?.[1]?.body).toEqual({ archivoUrl: null });
    expect(storageRemove).toHaveBeenCalledWith('documentos-autorizaciones', ['presupuestos/p1/uuid/informe.pdf']);
    expect(actualizado.archivo).toBeUndefined();
  });

  it('archivo legado (URL sin clave propia): limpia la referencia pero no toca Storage', async () => {
    responderGetYPatch('https://proyecto.supabase.co/storage/v1/object/public/viejo.pdf');

    await supabasePresupuestoRepository.removeArchivo('p1');

    expect(functionsInvoke.mock.calls.some(([, o]) => o?.method === 'PATCH')).toBe(true);
    expect(storageRemove).not.toHaveBeenCalled();
  });
});

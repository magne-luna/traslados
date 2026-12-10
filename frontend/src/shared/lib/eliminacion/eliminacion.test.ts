// eliminacion-definitiva-y-filtro-vehiculos (tasks.md 2.1, design.md D2-D4).
import { describe, expect, it } from 'vitest';
import {
  CONFIG_ELIMINACION,
  EntidadConHistorialError,
  eliminarEntidad,
  mensajeHistorial,
  parsearErrorEliminacion,
  type ClienteEliminacion,
  type ErrorPostgrest,
} from './eliminacion';

interface FakeOpciones {
  rpc: { data: unknown; error: ErrorPostgrest | null };
  storageError?: { message: string } | null;
}

function fakeCliente(opciones: FakeOpciones) {
  const registro: { schema?: string; fn?: string; args?: { p_id: string }; bucket?: string; removidos: string[][] } = {
    removidos: [],
  };
  const cliente: ClienteEliminacion = {
    schema(schema) {
      registro.schema = schema;
      return {
        rpc(fn, args) {
          registro.fn = fn;
          registro.args = args;
          return Promise.resolve(opciones.rpc);
        },
      };
    },
    storage: {
      from(bucket) {
        registro.bucket = bucket;
        return {
          remove(paths) {
            registro.removidos.push(paths);
            return Promise.resolve({ error: opciones.storageError ?? null });
          },
        };
      },
    },
  };
  return { cliente, registro };
}

describe('CONFIG_ELIMINACION', () => {
  it('apunta a la RPC y al bucket de cada entidad', () => {
    expect(CONFIG_ELIMINACION.paciente).toEqual({ entidad: 'paciente', schema: 'pacientes', rpc: 'eliminar_paciente', bucket: 'documentos-pacientes' });
    expect(CONFIG_ELIMINACION.obraSocial).toEqual({ entidad: 'obra social', schema: 'obra_social', rpc: 'eliminar_obra_social', bucket: null });
    expect(CONFIG_ELIMINACION.vehiculo).toEqual({ entidad: 'vehículo', schema: 'conductores', rpc: 'eliminar_vehiculo', bucket: 'documentos-vehiculos' });
    expect(CONFIG_ELIMINACION.conductor).toEqual({ entidad: 'conductor', schema: 'conductores', rpc: 'eliminar_conductor', bucket: 'documentos-conductores' });
  });
});

describe('eliminarEntidad', () => {
  it('llama a la RPC con p_id, borra los archivos devueltos y no informa huérfanos', async () => {
    const { cliente, registro } = fakeCliente({ rpc: { data: ['a/1.pdf', 'a/2.pdf'], error: null } });
    const resultado = await eliminarEntidad(cliente, CONFIG_ELIMINACION.paciente, 'p-1');
    expect(registro).toMatchObject({ schema: 'pacientes', fn: 'eliminar_paciente', args: { p_id: 'p-1' }, bucket: 'documentos-pacientes' });
    expect(registro.removidos).toEqual([['a/1.pdf', 'a/2.pdf']]);
    expect(resultado).toEqual({ archivosHuerfanos: 0 });
  });

  it('no toca Storage si no hay claves', async () => {
    const { cliente, registro } = fakeCliente({ rpc: { data: [], error: null } });
    await eliminarEntidad(cliente, CONFIG_ELIMINACION.vehiculo, 'v-1');
    expect(registro.removidos).toEqual([]);
  });

  it('borra en lotes de 100', async () => {
    const claves = Array.from({ length: 150 }, (_, i) => `k${i}`);
    const { cliente, registro } = fakeCliente({ rpc: { data: claves, error: null } });
    await eliminarEntidad(cliente, CONFIG_ELIMINACION.conductor, 'c-1');
    expect(registro.removidos.map((lote) => lote.length)).toEqual([100, 50]);
  });

  it('si Storage falla, no lanza: la entidad ya se borró e informa los archivos huérfanos', async () => {
    const { cliente } = fakeCliente({ rpc: { data: ['x', 'y'], error: null }, storageError: { message: 'boom' } });
    await expect(eliminarEntidad(cliente, CONFIG_ELIMINACION.paciente, 'p-1')).resolves.toEqual({ archivosHuerfanos: 2 });
  });

  it('con historial lanza EntidadConHistorialError con los conteos', async () => {
    const { cliente, registro } = fakeCliente({
      rpc: { data: null, error: { code: 'P0001', message: 'tiene_historial', details: '{"presupuestos":2,"facturas":3}' } },
    });
    const error = await eliminarEntidad(cliente, CONFIG_ELIMINACION.paciente, 'p-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EntidadConHistorialError);
    if (!(error instanceof EntidadConHistorialError)) return;
    expect(error.historial).toEqual({ presupuestos: 2, facturas: 3 });
    expect(error.message).toBe('No se puede eliminar: tiene 2 presupuestos y 3 facturas. Inactivalo en su lugar.');
    expect(registro.removidos).toEqual([]);
  });
});

describe('parsearErrorEliminacion', () => {
  it('no encontrado o sin permiso', () => {
    const e = parsearErrorEliminacion({ code: 'P0001', message: 'no_encontrado_o_sin_permiso' }, 'conductor');
    expect(e).not.toBeInstanceOf(EntidadConHistorialError);
    expect(e.message).toBe('No se pudo eliminar el conductor: no existe o no tenés permiso para eliminarlo.');
  });

  it('sin permiso para verificar (obra social sin lectura de pacientes)', () => {
    const e = parsearErrorEliminacion({ code: 'P0001', message: 'sin_permiso_para_verificar' }, 'obra social');
    expect(e.message).toBe('No se pudo eliminar la obra social: hace falta permiso de lectura en Pacientes para comprobar que ningún paciente la use.');
  });

  it('FK violada (red final) degrada a "tiene registros vinculados"', () => {
    const e = parsearErrorEliminacion({ code: '23503', message: 'violates foreign key' }, 'paciente');
    expect(e.message).toBe('No se puede eliminar el paciente: tiene registros vinculados. Inactivalo en su lugar.');
  });

  it('RLS / sin permiso', () => {
    expect(parsearErrorEliminacion({ code: '42501', message: 'x' }, 'vehículo').message).toBe('No tenés permiso para eliminar el vehículo.');
  });

  it('desconocido → genérico, nunca el texto crudo', () => {
    const e = parsearErrorEliminacion({ code: 'XX000', message: 'internal relation "pacientes.x"' }, 'paciente');
    expect(e.message).toBe('No se pudo eliminar el paciente. Probá de nuevo.');
  });

  it('historial con details inválido degrada a genérico de vinculados', () => {
    const e = parsearErrorEliminacion({ code: 'P0001', message: 'tiene_historial', details: 'no-json' }, 'paciente');
    expect(e.message).toBe('No se puede eliminar el paciente: tiene registros vinculados. Inactivalo en su lugar.');
  });
});

describe('mensajeHistorial', () => {
  it('pluraliza y une con comas e "y"', () => {
    expect(mensajeHistorial('paciente', { presupuestos: 1, facturas: 2, hojas_de_ruta: 3 })).toBe(
      'No se puede eliminar: tiene 1 presupuesto, 2 facturas y 3 hojas de ruta. Inactivalo en su lugar.',
    );
  });

  it('obra social en femenino', () => {
    expect(mensajeHistorial('obra social', { pacientes: 1 })).toBe('No se puede eliminar: tiene 1 paciente que la usa. Inactivala en su lugar.');
    expect(mensajeHistorial('obra social', { pacientes: 4 })).toBe('No se puede eliminar: tiene 4 pacientes que la usan. Inactivala en su lugar.');
  });

  it('vehículo y conductor sugieren fuera de servicio', () => {
    expect(mensajeHistorial('vehículo', { recorridos: 1 })).toBe(
      'No se puede eliminar: está en 1 recorrido de hojas de ruta. Marcalo fuera de servicio en su lugar.',
    );
    expect(mensajeHistorial('conductor', { recorridos: 5 })).toBe(
      'No se puede eliminar: está en 5 recorridos de hojas de ruta. Marcalo fuera de servicio en su lugar.',
    );
  });
});

import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Vehiculo } from '../../shared/types/vehiculo';
import type { VehiculoRepository } from '../../shared/lib/vehiculos/VehiculoRepository';
import { crearQueryClientDeTest, renderHookConQuery } from '../../shared/test/queryWrapper';
import { useVehiculos } from './useVehiculos';

const etios: Vehiculo = {
  id: 'vehiculo-etios',
  patente: 'AC123DE',
  modelo: 'Toyota Etios',
  tipo: 'sedan',
  capacidad: 4,
  accesoriosCompatibles: ['silla-plegable'],
  estado: 'habilitado',
  kilometraje: 85_000,
  kilometrajeUltimoService: 82_000,
  fechaUltimoService: '2026-03-01',
  habilitaciones: [],
  gastos: [],
  mantenimientos: [],
};

function buildFakeRepository(overrides: Partial<VehiculoRepository> = {}): VehiculoRepository {
  return {
    list: vi.fn().mockResolvedValue([etios]),
    getById: vi.fn().mockResolvedValue(etios),
    create: vi.fn().mockResolvedValue(etios),
    update: vi.fn().mockResolvedValue(etios),
    remove: vi.fn().mockResolvedValue({ archivosHuerfanos: 0 }),
    ...overrides,
  };
}

describe('useVehiculos', () => {
  it('arranca en loading y expone la lista una vez que list() resuelve', async () => {
    const repository = buildFakeRepository();

    const { result } = renderHookConQuery(() => useVehiculos(repository));

    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.vehiculos).toEqual([etios]);
    expect(result.current.error).toBeNull();
  });

  it('expone un error legible cuando list() rechaza la promesa (triangulación)', async () => {
    const repository = buildFakeRepository({ list: vi.fn().mockRejectedValue(new Error('caído')) });

    const { result } = renderHookConQuery(() => useVehiculos(repository));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('caído');
    expect(result.current.vehiculos).toEqual([]);
  });

  it('crear() llama a repository.create() y recarga la lista', async () => {
    const repository = buildFakeRepository();
    const { result } = renderHookConQuery(() => useVehiculos(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.crear({
        patente: 'ZZ000ZZ',
        modelo: 'Fiat Fiorino',
        tipo: 'furgon',
        capacidad: 2,
        accesoriosCompatibles: [],
        estado: 'habilitado',
        kilometraje: 0,
        kilometrajeUltimoService: 0,
        fechaUltimoService: '2026-01-01',
        habilitaciones: [],
        gastos: [],
        mantenimientos: [],
      });
    });

    expect(repository.create).toHaveBeenCalledTimes(1);
    expect(repository.list).toHaveBeenCalledTimes(2); // carga inicial + recarga tras crear
  });

  it('actualizar() llama a repository.update() y recarga la lista', async () => {
    const repository = buildFakeRepository();
    const { result } = renderHookConQuery(() => useVehiculos(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.actualizar('vehiculo-etios', { kilometraje: 90_000 });
    });

    expect(repository.update).toHaveBeenCalledWith('vehiculo-etios', { kilometraje: 90_000 });
    expect(repository.list).toHaveBeenCalledTimes(2);
  });

  it('actualizar() resuelve sin esperar la recarga y la lista ya muestra lo que devolvió el servidor', async () => {
    const actualizado: Vehiculo = { ...etios, kilometraje: 90_000 };
    const repository = buildFakeRepository({
      // La recarga posterior nunca termina: si `actualizar` la esperara, este test se colgaría.
      list: vi.fn().mockResolvedValueOnce([etios]).mockReturnValue(new Promise<Vehiculo[]>(() => {})),
      update: vi.fn().mockResolvedValue(actualizado),
    });
    const { result } = renderHookConQuery(() => useVehiculos(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.actualizar('vehiculo-etios', { kilometraje: 90_000 });
    });

    expect(result.current.vehiculos).toEqual([actualizado]);
    expect(repository.list).toHaveBeenCalledTimes(2); // la recarga se disparó igual, en segundo plano
  });

  it('crear() suma el alta a la lista sin esperar la recarga (triangulación)', async () => {
    const nuevo: Vehiculo = { ...etios, id: 'vehiculo-fiorino', patente: 'ZZ000ZZ' };
    const repository = buildFakeRepository({
      list: vi.fn().mockResolvedValueOnce([etios]).mockReturnValue(new Promise<Vehiculo[]>(() => {})),
      create: vi.fn().mockResolvedValue(nuevo),
    });
    const { result } = renderHookConQuery(() => useVehiculos(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.crear({ ...nuevo });
    });

    expect(result.current.vehiculos).toEqual([etios, nuevo]);
  });

  it('crear() propaga el error del repository sin dejar loading colgado', async () => {
    const repository = buildFakeRepository({ create: vi.fn().mockRejectedValue(new Error('patente duplicada')) });
    const { result } = renderHookConQuery(() => useVehiculos(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(
        result.current.crear({
          patente: 'AC123DE',
          modelo: 'Toyota Etios',
          tipo: 'sedan',
          capacidad: 4,
          accesoriosCompatibles: [],
          estado: 'habilitado',
          kilometraje: 0,
          kilometrajeUltimoService: 0,
          fechaUltimoService: '2026-01-01',
          habilitaciones: [],
          gastos: [],
          mantenimientos: [],
        }),
      ).rejects.toThrow('patente duplicada');
    });

    expect(result.current.error).toBe('patente duplicada');
    expect(result.current.loading).toBe(false);
  });

  // --- migracion-react-query, Fase 3 (tasks.md 3.2) ---------------------------------------------

  it('dos montajes sucesivos dentro del plazo llaman a list() UNA sola vez', async () => {
    const repository = buildFakeRepository();
    const client = crearQueryClientDeTest();

    const primero = renderHookConQuery(() => useVehiculos(repository), { client });
    await waitFor(() => expect(primero.result.current.loading).toBe(false));
    primero.unmount();

    const segundo = renderHookConQuery(() => useVehiculos(repository), { client });
    await waitFor(() => expect(segundo.result.current.vehiculos).toEqual([etios]));

    expect(repository.list).toHaveBeenCalledTimes(1);
  });

  it('crear invalida el dominio: otro consumidor ve el alta sin esperar al plazo', async () => {
    const nuevo: Vehiculo = { ...etios, id: 'vehiculo-kangoo', patente: 'AD456FG' };
    const list = vi.fn().mockResolvedValue([etios]);
    const repository = buildFakeRepository({ list, create: vi.fn().mockResolvedValue(nuevo) });
    const client = crearQueryClientDeTest();

    const pantalla = renderHookConQuery(() => useVehiculos(repository), { client });
    await waitFor(() => expect(pantalla.result.current.loading).toBe(false));

    list.mockResolvedValue([etios, nuevo]);
    await act(async () => {
      await pantalla.result.current.crear({ ...etios } as never);
    });
    pantalla.unmount();

    const selector = renderHookConQuery(() => useVehiculos(repository), { client });
    await waitFor(() => expect(selector.result.current.vehiculos).toEqual([etios, nuevo]));
  });

  it('el error de una mutación aparece en el MISMO render en que la promesa rechaza', async () => {
    const repository = buildFakeRepository({ create: vi.fn().mockRejectedValue(new Error('patente duplicada')) });
    const { result } = renderHookConQuery(() => useVehiculos(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.crear({ ...etios } as never)).rejects.toThrow('patente duplicada');
    });

    // Sin waitFor: si el error llegara un tick tarde (leyéndolo de `mutacion.error`), la pantalla
    // quedaría en blanco por un render. Ver el hallazgo de la Fase 2.
    expect(result.current.error).toBe('patente duplicada');
  });
});

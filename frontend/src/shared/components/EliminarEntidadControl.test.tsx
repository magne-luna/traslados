// eliminacion-definitiva-y-filtro-vehiculos (tasks.md 4.2, spec eliminacion-definitiva).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EliminarEntidadControl } from './EliminarEntidadControl';
import { PuedeEscribirContext } from '../auth/PuedeEscribirContext';
import { EntidadConHistorialError } from '../lib/eliminacion/eliminacion';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EliminarEntidadControl', () => {
  it('pide confirmación aclarando que es definitivo y sugiere la baja; cancelar no borra', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onEliminar = vi.fn();
    render(<EliminarEntidadControl entidad="paciente" onEliminar={onEliminar} onEliminado={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar paciente' }));

    expect(confirmar).toHaveBeenCalledWith(expect.stringMatching(/no se puede deshacer[\s\S]*Inactivar/));
    expect(onEliminar).not.toHaveBeenCalled();
  });

  it('vehículo: la sugerencia es marcarlo fuera de servicio', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<EliminarEntidadControl entidad="vehículo" onEliminar={vi.fn()} onEliminado={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar vehículo' }));
    expect(confirmar).toHaveBeenCalledWith(expect.stringMatching(/fuera de servicio/));
  });

  it('confirmado y ok: llama a onEliminado con el resultado', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onEliminar = vi.fn().mockResolvedValue({ archivosHuerfanos: 0 });
    const onEliminado = vi.fn();
    render(<EliminarEntidadControl entidad="conductor" onEliminar={onEliminar} onEliminado={onEliminado} />);

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar conductor' }));

    expect(onEliminar).toHaveBeenCalledOnce();
    expect(onEliminado).toHaveBeenCalledWith({ archivosHuerfanos: 0 });
  });

  it('con historial muestra el aviso con los conteos y no llama a onEliminado', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onEliminar = vi.fn().mockRejectedValue(new EntidadConHistorialError('paciente', { presupuestos: 2, facturas: 3 }));
    const onEliminado = vi.fn();
    render(<EliminarEntidadControl entidad="paciente" onEliminar={onEliminar} onEliminado={onEliminado} />);

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar paciente' }));

    expect(await screen.findByText('No se puede eliminar: tiene 2 presupuestos y 3 facturas. Inactivalo en su lugar.')).toBeInTheDocument();
    expect(screen.getByRole('note')).toBeInTheDocument();
    expect(onEliminado).not.toHaveBeenCalled();
  });

  it('otro error se muestra como alerta', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<EliminarEntidadControl entidad="obra social" onEliminar={vi.fn().mockRejectedValue(new Error('Sin conexión'))} onEliminado={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar obra social' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
  });

  it('sin permiso de escritura el botón está deshabilitado', () => {
    render(
      <PuedeEscribirContext.Provider value={false}>
        <EliminarEntidadControl entidad="paciente" onEliminar={vi.fn()} onEliminado={vi.fn()} />
      </PuedeEscribirContext.Provider>,
    );
    expect(screen.getByRole('button', { name: 'Eliminar paciente' })).toBeDisabled();
  });
});

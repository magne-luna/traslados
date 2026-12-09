import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ObraSocial } from '../../shared/types/obraSocial';
import type { Cobertura } from '../../shared/types/paciente';
import { CoberturasAnioEditor } from './CoberturasAnioEditor';

// datos-paciente-por-anio, tasks.md 6.5 (spec "Obra social y afiliado por período").

const obrasSociales = [
  { id: 'os-a', nombre: 'OSECAC' },
  { id: 'os-b', nombre: 'IOMA' },
] as unknown as ObraSocial[];

const osA: Cobertura = { id: 'c1', obraSocialId: 'os-a', numeroAfiliado: 'A-1', fechaDesde: '2027-01-01' };

describe('CoberturasAnioEditor', () => {
  it('lista las coberturas del año con obra social, afiliado y período', () => {
    render(<CoberturasAnioEditor anio={2027} coberturas={[osA]} obrasSociales={obrasSociales} onChange={vi.fn()} />);
    expect(screen.getByText('OSECAC')).toBeInTheDocument();
    expect(screen.getByText(/A-1/)).toBeInTheDocument();
    expect(screen.getByText(/01\/01\/2027/)).toBeInTheDocument();
  });

  it('año sin coberturas: lo dice', () => {
    render(<CoberturasAnioEditor anio={2026} coberturas={[osA]} obrasSociales={obrasSociales} onChange={vi.fn()} />);
    expect(screen.getByText(/sin obra social cargada para 2026/i)).toBeInTheDocument();
  });

  it('cambiar de obra social cierra la vigente el día anterior y abre la nueva', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CoberturasAnioEditor anio={2027} coberturas={[osA]} obrasSociales={obrasSociales} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /cambiar de obra social/i }));
    await user.selectOptions(screen.getByLabelText(/^obra social$/i), 'os-b');
    await user.type(screen.getByLabelText(/n.º de afiliado/i), 'B-2');
    fireEvent.change(screen.getByLabelText(/desde/i), { target: { value: '2027-08-01' } });
    await user.click(screen.getByRole('button', { name: /guardar cobertura/i }));

    const enviado = onChange.mock.calls[0]?.[0] as Cobertura[];
    expect(enviado[0]).toMatchObject({ id: 'c1', fechaHasta: '2027-07-31' });
    expect(enviado[1]).toMatchObject({ obraSocialId: 'os-b', numeroAfiliado: 'B-2', fechaDesde: '2027-08-01' });
  });

  it('una cobertura que se superpone muestra el error y no guarda', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const cerrada: Cobertura = { ...osA, fechaHasta: '2027-07-31' };
    const despues: Cobertura = { id: 'c2', obraSocialId: 'os-b', numeroAfiliado: '', fechaDesde: '2027-08-01' };
    render(<CoberturasAnioEditor anio={2027} coberturas={[cerrada, despues]} obrasSociales={obrasSociales} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /cambiar de obra social/i }));
    await user.selectOptions(screen.getByLabelText(/^obra social$/i), 'os-a');
    fireEvent.change(screen.getByLabelText(/desde/i), { target: { value: '2027-06-01' } });
    await user.click(screen.getByRole('button', { name: /guardar cobertura/i }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/superponerse/i);
  });

  it('editar el nº de afiliado de una cobertura', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CoberturasAnioEditor anio={2027} coberturas={[osA]} obrasSociales={obrasSociales} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /editar osecac/i }));
    const campo = screen.getByLabelText(/n.º de afiliado/i);
    await user.clear(campo);
    await user.type(campo, 'A-9');
    await user.click(screen.getByRole('button', { name: /guardar cobertura/i }));

    expect(onChange).toHaveBeenCalledWith([{ ...osA, numeroAfiliado: 'A-9' }]);
  });
});

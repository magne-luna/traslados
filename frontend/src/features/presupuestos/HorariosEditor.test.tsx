import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HorarioTraslado } from '../../shared/types/presupuesto';
import { HorariosEditor } from './HorariosEditor';

// Propuesta punto 3 (Andrea, 2026-12-22): grilla de horarios por día y por terapia.
const prestaciones = [
  { id: 'prestacion-kine', nombre: 'Kinesiología' },
  { id: 'prestacion-fono', nombre: 'Fonoaudiología' },
];

function renderEditor(horarios: HorarioTraslado[]) {
  const onChange = vi.fn<(horarios: HorarioTraslado[]) => void>();
  render(<HorariosEditor horarios={horarios} prestaciones={prestaciones} onChange={onChange} />);
  return onChange;
}

describe('HorariosEditor', () => {
  it('muestra cada renglón con su terapia, días, entrada y salida', () => {
    renderEditor([
      { prestacionId: 'prestacion-kine', dias: ['martes', 'jueves'], entrada: '12:00', salida: '14:00' },
      { dias: ['sabado'], entrada: '10:00' },
    ]);

    expect(screen.getByLabelText('Terapia (horario 1)')).toHaveValue('prestacion-kine');
    expect(screen.getByLabelText('Martes (horario 1)')).toBeChecked();
    expect(screen.getByLabelText('Miércoles (horario 1)')).not.toBeChecked();
    expect(screen.getByLabelText('Entrada (horario 1)')).toHaveValue('12:00');
    expect(screen.getByLabelText('Salida (horario 1)')).toHaveValue('14:00');
    expect(screen.getByLabelText('Terapia (horario 2)')).toHaveValue('');
    expect(screen.getByLabelText('Sábado (horario 2)')).toBeChecked();
    expect(screen.getByLabelText('Salida (horario 2)')).toHaveValue('');
  });

  it('sin renglones muestra un texto vacío y el botón para agregar', () => {
    renderEditor([]);
    expect(screen.getByText(/no hay horarios cargados/i)).toBeInTheDocument();
  });

  it('"Agregar horario" suma un renglón vacío al final', async () => {
    const user = userEvent.setup();
    const onChange = renderEditor([{ dias: ['lunes'], entrada: '08:00' }]);

    await user.click(screen.getByRole('button', { name: /agregar horario/i }));

    expect(onChange).toHaveBeenLastCalledWith([{ dias: ['lunes'], entrada: '08:00' }, { dias: [] }]);
  });

  it('marcar un día lo agrega respetando el orden de la semana; desmarcarlo lo saca', async () => {
    const user = userEvent.setup();
    const onChange = renderEditor([{ dias: ['jueves'] }]);

    await user.click(screen.getByLabelText('Martes (horario 1)'));
    expect(onChange).toHaveBeenLastCalledWith([{ dias: ['martes', 'jueves'] }]);

    await user.click(screen.getByLabelText('Jueves (horario 1)'));
    expect(onChange).toHaveBeenLastCalledWith([{ dias: [] }]);
  });

  it('elegir terapia la asigna al renglón; "Sin terapia" la quita', async () => {
    const user = userEvent.setup();
    const onChange = renderEditor([{ prestacionId: 'prestacion-kine', dias: [] }]);

    await user.selectOptions(screen.getByLabelText('Terapia (horario 1)'), 'prestacion-fono');
    expect(onChange).toHaveBeenLastCalledWith([{ prestacionId: 'prestacion-fono', dias: [] }]);

    await user.selectOptions(screen.getByLabelText('Terapia (horario 1)'), '');
    expect(onChange).toHaveBeenLastCalledWith([{ prestacionId: undefined, dias: [] }]);
  });

  it('cambiar la entrada actualiza solo ese renglón', () => {
    const onChange = renderEditor([{ dias: ['lunes'] }, { dias: ['martes'], entrada: '09:00' }]);

    fireEvent.change(screen.getByLabelText('Entrada (horario 1)'), { target: { value: '07:30' } });

    expect(onChange).toHaveBeenLastCalledWith([{ dias: ['lunes'], entrada: '07:30' }, { dias: ['martes'], entrada: '09:00' }]);
  });

  it('"Quitar" saca ese renglón', async () => {
    const user = userEvent.setup();
    const onChange = renderEditor([{ dias: ['lunes'] }, { dias: ['martes'] }]);

    await user.click(screen.getByRole('button', { name: 'Quitar horario 1' }));

    expect(onChange).toHaveBeenLastCalledWith([{ dias: ['martes'] }]);
  });
});

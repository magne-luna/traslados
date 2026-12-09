import { describe, expect, it } from 'vitest';
import { formatearFechaIso, parsearFechaIso } from './fechas';

// Bug reportado (2026-12-09): fecha de nacimiento 12/11/2014 se mostraba 11/11/2014 tras guardar.
// `new Date('2014-11-12')` es medianoche UTC = 11/11 21:00 en Argentina (UTC-3).
describe('formatearFechaIso', () => {
  it('muestra el mismo día que se cargó, sin corrimiento de huso horario', () => {
    expect(formatearFechaIso('2014-11-12')).toBe('12/11/2014');
    expect(formatearFechaIso('2033-02-01')).toBe('1/2/2033');
  });

  it('ignora un componente horario si viene uno', () => {
    expect(formatearFechaIso('2033-02-01T00:00:00+00:00')).toBe('1/2/2033');
  });

  it('devuelve el texto vacío pedido si no hay fecha', () => {
    expect(formatearFechaIso('')).toBe('');
    expect(formatearFechaIso('', '—')).toBe('—');
  });
});

describe('parsearFechaIso', () => {
  it('devuelve el día pedido en hora local, sin pasar por UTC', () => {
    const fecha = parsearFechaIso('2033-02-01');
    expect(fecha.getFullYear()).toBe(2033);
    expect(fecha.getMonth()).toBe(1);
    expect(fecha.getDate()).toBe(1);
  });
});

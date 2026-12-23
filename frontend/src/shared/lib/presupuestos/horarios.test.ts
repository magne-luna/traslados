import { describe, expect, it } from 'vitest';
import { diasDeLaGrilla } from './horarios';

// Propuesta punto 3 (Andrea, 2026-12-22): `dias_semana` del presupuesto se deriva de la grilla.
describe('diasDeLaGrilla', () => {
  it('une los días de todos los renglones, sin repetir y en orden de semana', () => {
    expect(
      diasDeLaGrilla([
        { dias: ['jueves', 'martes'], entrada: '12:00', salida: '14:00' },
        { dias: ['viernes', 'miercoles'], entrada: '15:00', salida: '17:00' },
        { dias: ['sabado', 'martes'] },
      ]),
    ).toEqual(['martes', 'miercoles', 'jueves', 'viernes', 'sabado']);
  });

  it('grilla vacía da lista vacía', () => {
    expect(diasDeLaGrilla([])).toEqual([]);
  });
});

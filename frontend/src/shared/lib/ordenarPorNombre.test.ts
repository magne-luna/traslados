import { describe, expect, it } from 'vitest';
import { ordenarPorNombre } from './ordenarPorNombre';

// Andrea, 2026-12-21: "en todos lados quiero que se vean en orden alfabético".
describe('ordenarPorNombre', () => {
  const nombre = (x: { n: string }) => x.n;

  it('ordena alfabéticamente sin distinguir mayúsculas ni acentos', () => {
    const items = [{ n: 'Zapata' }, { n: 'álvarez' }, { n: 'Benítez' }, { n: 'ACOSTA' }];
    expect(ordenarPorNombre(items, nombre).map(nombre)).toEqual(['ACOSTA', 'álvarez', 'Benítez', 'Zapata']);
  });

  it('ignora espacios al principio (el caso " SEGOVIA")', () => {
    const items = [{ n: ' SEGOVIA' }, { n: 'ACOSTA' }];
    expect(ordenarPorNombre(items, nombre).map(nombre)).toEqual(['ACOSTA', ' SEGOVIA']);
  });

  it('es estable: los empates conservan el orden de entrada', () => {
    const items = [{ n: 'Pérez', id: 1 }, { n: 'Gómez', id: 2 }, { n: 'perez', id: 3 }];
    expect(ordenarPorNombre(items, nombre).map((x) => x.id)).toEqual([2, 1, 3]);
  });

  it('no muta la entrada', () => {
    const items = [{ n: 'B' }, { n: 'A' }];
    ordenarPorNombre(items, nombre);
    expect(items.map(nombre)).toEqual(['B', 'A']);
  });
});

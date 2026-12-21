import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

// vitest no limpia el DOM entre tests automáticamente salvo que `test.globals: true`
// esté seteado (no lo está, para no ensuciar el scope global) — se limpia explícito acá.
afterEach(() => {
  cleanup();
});

// pdfjs-dist ejecuta `new DOMMatrix()` a nivel de módulo (necesario para su motor de canvas real),
// y jsdom no implementa `DOMMatrix` — cualquier test que importe transitivamente `PdfPreview.tsx`
// (vía `DocumentChecklist`, en los 4 dominios documentales) rompe al cargar el módulo, incluso sin
// renderizar el preview. Se mockea acá globalmente con el mismo shape que ya usa
// `PdfPreview.test.tsx` localmente — ese archivo sobreescribe este mock con sus propios fakes de
// `getDocument` cuando necesita comportamiento real de PDF.
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(),
}));

// Node 25+ trae un `localStorage`/`sessionStorage` global propio (experimental) que, sin
// `--localstorage-file`, queda `undefined` y TAPA al de jsdom: vitest no pisa globals que ya
// existen. Resultado: ~170 tests rompían con "Cannot read properties of undefined". Se restaura el
// de jsdom solo si el global no funciona — en Node ≤24 esto no hace nada.
// `jsdom` es el global que expone el environment jsdom de vitest.
declare const jsdom: { window: Window };
for (const clave of ['localStorage', 'sessionStorage'] as const) {
  if (typeof globalThis[clave]?.getItem !== 'function') {
    Object.defineProperty(globalThis, clave, { value: jsdom.window[clave], configurable: true, writable: true });
  }
}

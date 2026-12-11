import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContadorListado } from './ContadorListado';

describe('ContadorListado', () => {
  it('pluraliza: 25 pacientes', () => {
    render(<ContadorListado cantidad={25} singular="paciente" plural="pacientes" />);
    expect(screen.getByText('25 pacientes')).toBeInTheDocument();
  });

  it('usa el singular con 1 (triangulación)', () => {
    render(<ContadorListado cantidad={1} singular="conductor" plural="conductores" />);
    expect(screen.getByText('1 conductor')).toBeInTheDocument();
  });

  it('con 0 muestra "0 obras sociales" (no desaparece)', () => {
    render(<ContadorListado cantidad={0} singular="obra social" plural="obras sociales" />);
    expect(screen.getByText('0 obras sociales')).toBeInTheDocument();
  });

  it('formatea miles con separador es-AR', () => {
    render(<ContadorListado cantidad={1234} singular="paciente" plural="pacientes" />);
    expect(screen.getByText('1.234 pacientes')).toBeInTheDocument();
  });
});

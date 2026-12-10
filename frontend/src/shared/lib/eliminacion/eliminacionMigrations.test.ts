/// <reference types="node" />
// eliminacion-definitiva-y-filtro-vehiculos (tasks.md 1.1 / 1.2): migración testeada como texto,
// mismo patrón que pacientesAnioMigrations.test.ts.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));

function codigoActivo(sql: string): string {
  return sql
    .split('\n')
    .map((linea) => {
      const idx = linea.indexOf('--');
      return idx === -1 ? linea : linea.slice(0, idx);
    })
    .join('\n');
}

const sql = () =>
  codigoActivo(
    readFileSync(resolve(__dirname, '../../../../../supabase/migrations/20261210120000_eliminacion_definitiva.sql'), 'utf-8'),
  );

/** Cuerpo de la función `nombre` (desde su CREATE hasta el siguiente CREATE o el final). */
function cuerpo(nombre: string): string {
  const texto = sql();
  const inicio = texto.indexOf(`FUNCTION ${nombre}(`);
  expect(inicio, `falta la función ${nombre}`).toBeGreaterThan(-1);
  const fin = texto.indexOf('CREATE OR REPLACE FUNCTION', inicio + 1);
  return texto.slice(inicio, fin === -1 ? undefined : fin);
}

const FUNCIONES = [
  'pacientes.eliminar_paciente',
  'obra_social.eliminar_obra_social',
  'conductores.eliminar_vehiculo',
  'conductores.eliminar_conductor',
] as const;

describe('migración 20261210120000_eliminacion_definitiva.sql', () => {
  it.each(FUNCIONES)('%s es SECURITY INVOKER, search_path vacío, devuelve text[] y solo la ejecuta authenticated', (fn) => {
    const c = cuerpo(fn);
    expect(c).toMatch(/RETURNS text\[\]/);
    expect(c).toMatch(/SECURITY INVOKER/);
    expect(c).not.toMatch(/SECURITY DEFINER/);
    expect(c).toMatch(/SET search_path = ''/);
    expect(sql()).toMatch(new RegExp(`REVOKE ALL ON FUNCTION ${fn.replace('.', '\\.')}\\(uuid\\) FROM PUBLIC`));
    expect(sql()).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION ${fn.replace('.', '\\.')}\\(uuid\\) TO authenticated`));
  });

  it.each(FUNCIONES)('%s bloquea la fila, lanza tiene_historial y detecta borrado sin filas (RLS)', (fn) => {
    const c = cuerpo(fn);
    expect(c).toMatch(/FOR UPDATE/);
    expect(c).toMatch(/RAISE EXCEPTION 'tiene_historial'/);
    expect(c).toMatch(/RAISE EXCEPTION 'no_encontrado_o_sin_permiso'/);
    expect(c).toMatch(/GET DIAGNOSTICS/);
  });

  it('paciente: cuenta presupuestos, facturas y paradas de hoja de ruta; borra antes lo que tiene FK RESTRICT a direcciones', () => {
    const c = cuerpo('pacientes.eliminar_paciente');
    expect(c).toMatch(/facturacion\.presupuesto/);
    expect(c).toMatch(/facturacion\.facturas/);
    expect(c).toMatch(/historial_recorridos[\s\S]*recorrido_id IS NOT NULL/);
    expect(c).toMatch(/DELETE FROM pacientes\.documentos/);
    expect(c).toMatch(/DELETE FROM pacientes\.historial_recorridos/);
    expect(c).toMatch(/DELETE FROM pacientes\.recorridos/);
    expect(c).toMatch(/archivo_url/);
  });

  it('obra social: cuenta presupuestos y pacientes (obra_social_id o cobertura)', () => {
    const c = cuerpo('obra_social.eliminar_obra_social');
    expect(c).toMatch(/facturacion\.presupuesto/);
    expect(c).toMatch(/pacientes\.paciente/);
    expect(c).toMatch(/obra_social\.coberturas_paciente/);
  });

  it('vehículo y conductor: cuentan recorridos de hoja de ruta y devuelven las claves de su documentación', () => {
    expect(cuerpo('conductores.eliminar_vehiculo')).toMatch(/pacientes\.recorrido\b[\s\S]*vehiculo_id/);
    expect(cuerpo('conductores.eliminar_vehiculo')).toMatch(/conductores\.documentacion_vehiculo/);
    expect(cuerpo('conductores.eliminar_conductor')).toMatch(/pacientes\.recorrido\b[\s\S]*conductor_id/);
    expect(cuerpo('conductores.eliminar_conductor')).toMatch(/conductores\.documentacion_conductores/);
  });

  it('no toca FK ni tablas existentes', () => {
    expect(sql()).not.toMatch(/ALTER TABLE|DROP TABLE|DROP CONSTRAINT/);
  });
});

/// <reference types="node" />
// datos-paciente-por-anio (tasks.md 1.1 / 2.1): migraciones testeadas como texto, mismo patrón que
// hojaDeRutaMigrations.test.ts (`node:fs`, `?raw` no llega fuera de `frontend/`).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));

function leerMigracion(nombre: string): string {
  return readFileSync(resolve(__dirname, `../../../../../supabase/migrations/${nombre}`), 'utf-8');
}

function codigoActivo(sql: string): string {
  return sql
    .split('\n')
    .map((linea) => {
      const idx = linea.indexOf('--');
      return idx === -1 ? linea : linea.slice(0, idx);
    })
    .join('\n');
}

describe('migración 20261125130000_pacientes_anio_prestaciones_recorridos.sql', () => {
  const sql = () => leerMigracion('20261125130000_pacientes_anio_prestaciones_recorridos.sql');

  it('agrega anio a prestaciones y recorridos con default del año en curso (clientes viejos siguen funcionando)', () => {
    const activo = codigoActivo(sql());
    expect(activo).toMatch(/ALTER TABLE pacientes\.prestaciones\s+ADD COLUMN IF NOT EXISTS anio SMALLINT/);
    expect(activo).toMatch(/ALTER TABLE pacientes\.recorridos\s+ADD COLUMN IF NOT EXISTS anio SMALLINT/);
    expect(activo).toMatch(/SET DEFAULT EXTRACT\(YEAR FROM CURRENT_DATE\)/);
  });

  it('backfill a 2026 (DA-5) y renombrado "Hidroterapia 2027" → "Hidroterapia" con anio 2027 (DA-6)', () => {
    const activo = codigoActivo(sql());
    expect(activo).toMatch(/SET anio = 2026/);
    expect(activo).toMatch(/regexp_replace\(nombre/);
  });

  it('NOT NULL + CHECK de rango + índice (paciente_id, anio) en ambas tablas', () => {
    const activo = codigoActivo(sql());
    expect(activo.match(/ALTER COLUMN anio SET NOT NULL/g) ?? []).toHaveLength(2);
    expect(activo.match(/anio BETWEEN 2020 AND 2100/g) ?? []).toHaveLength(2);
    expect(activo).toMatch(/ON pacientes\.prestaciones \(paciente_id, anio\)/);
    expect(activo).toMatch(/ON pacientes\.recorridos \(paciente_id, anio\)/);
  });

  it('nunca borra filas ni columnas', () => {
    const activo = codigoActivo(sql());
    expect(activo).not.toMatch(/DELETE FROM|DROP COLUMN|DROP TABLE/);
  });
});

describe('migración 20261125140000_coberturas_periodo.sql', () => {
  const sql = () => leerMigracion('20261125140000_coberturas_periodo.sql');

  it('crea la cobertura abierta de los pacientes con obra social y sin cobertura', () => {
    expect(codigoActivo(sql())).toMatch(/INSERT INTO obra_social\.coberturas_paciente/);
  });

  it('aborta sin tocar nada si hay coberturas del mismo paciente con la misma fecha desde', () => {
    expect(codigoActivo(sql())).toMatch(/RAISE EXCEPTION/);
  });

  it('fecha_desde NOT NULL, CHECK hasta >= desde y trigger de no-solape (sin extensiones)', () => {
    const activo = codigoActivo(sql());
    expect(activo).toMatch(/ALTER COLUMN fecha_desde SET NOT NULL/);
    expect(activo).toMatch(/fecha_hasta IS NULL OR fecha_hasta >= fecha_desde/);
    expect(activo).toMatch(/CREATE TRIGGER/);
    expect(activo).toMatch(/ERRCODE = '45601'/);
    expect(activo).not.toMatch(/CREATE EXTENSION/);
  });

  it('cobertura_vigente es STABLE y SECURITY INVOKER, nunca DEFINER', () => {
    const activo = codigoActivo(sql());
    expect(activo).toMatch(/FUNCTION obra_social\.cobertura_vigente/);
    expect(activo).toMatch(/STABLE/);
    expect(activo).not.toMatch(/SECURITY DEFINER/);
  });

  it('nunca borra filas ni columnas', () => {
    expect(codigoActivo(sql())).not.toMatch(/DELETE FROM|DROP COLUMN|DROP TABLE/);
  });
});

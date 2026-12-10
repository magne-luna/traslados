// eliminacion-definitiva-y-filtro-vehiculos (tasks.md 3.1 / 3.2): cada repositorio Supabase
// delega `remove` en `eliminarEntidad` con SU configuración (RPC + bucket). La lógica (RPC,
// Storage best-effort, errores) está testeada en eliminacion.test.ts; acá se verifica el cableado.
import { describe, expect, it } from 'vitest';
import pacienteSource from '../pacientes/SupabasePacienteRepository.ts?raw';
import obraSocialSource from '../obrasSociales/SupabaseObraSocialRepository.ts?raw';
import vehiculoSource from '../vehiculos/SupabaseVehiculoRepository.ts?raw';
import conductorSource from '../conductores/SupabaseConductorRepository.ts?raw';

describe.each([
  ['SupabasePacienteRepository', pacienteSource, 'paciente'],
  ['SupabaseObraSocialRepository', obraSocialSource, 'obraSocial'],
  ['SupabaseVehiculoRepository', vehiculoSource, 'vehiculo'],
  ['SupabaseConductorRepository', conductorSource, 'conductor'],
])('%s.remove', (_nombre, source, clave) => {
  it(`usa eliminarEntidad con CONFIG_ELIMINACION.${clave}`, () => {
    expect(source).toMatch(new RegExp(`remove:\\s*\\(id(: string)?\\)\\s*=>\\s*eliminarEntidad\\(supabase, CONFIG_ELIMINACION\\.${clave}, id\\)`));
  });
});

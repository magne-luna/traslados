import { useState } from 'react';
import { Button } from '../../design-system/components';
import { Alert } from '../../design-system/feedback';
import { EntidadConHistorialError, type EntidadEliminable, type ResultadoEliminacion } from '../lib/eliminacion/eliminacion';

// Eliminación definitiva (change eliminacion-definitiva-y-filtro-vehiculos, design.md D5).
// Convive con la baja lógica (BajaLogicaControl / toggle fuera de servicio): borrar es la opción
// para lo cargado por error; lo que tiene historial lo bloquea la base y acá se muestra el motivo.
// Confirmación con window.confirm, mismo patrón que la baja lógica.

const ALTERNATIVA: Record<EntidadEliminable, string> = {
  paciente: 'Si solo querés sacarlo del listado, usá "Inactivar".',
  'obra social': 'Si solo querés sacarla del listado, usá "Inactivar".',
  vehículo: 'Si solo querés sacarlo de las hojas de ruta, marcalo fuera de servicio.',
  conductor: 'Si solo querés sacarlo de las hojas de ruta, marcalo fuera de servicio.',
};

function conArticulo(entidad: EntidadEliminable): string {
  return `${entidad === 'obra social' ? 'esta' : 'este'} ${entidad}`;
}

export function EliminarEntidadControl({
  entidad,
  onEliminar,
  onEliminado,
}: {
  entidad: EntidadEliminable;
  onEliminar: () => Promise<ResultadoEliminacion>;
  onEliminado: (resultado: ResultadoEliminacion) => void;
}) {
  const [eliminando, setEliminando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function eliminar() {
    const mensaje = `¿Eliminar definitivamente ${conArticulo(entidad)}? Se borran también sus datos y documentos asociados. Esta acción no se puede deshacer.\n\n${ALTERNATIVA[entidad]}`;
    if (!window.confirm(mensaje)) return;
    setEliminando(true);
    setAviso(null);
    setError(null);
    try {
      const resultado = await onEliminar();
      if (resultado.archivosHuerfanos > 0) {
        window.alert(
          `Se eliminó, pero ${resultado.archivosHuerfanos === 1 ? '1 archivo no se pudo borrar' : `${resultado.archivosHuerfanos} archivos no se pudieron borrar`} del almacenamiento.`,
        );
      }
      onEliminado(resultado);
    } catch (err) {
      if (err instanceof EntidadConHistorialError) setAviso(err.message);
      else setError(err instanceof Error ? err.message : 'No se pudo eliminar.');
      setEliminando(false);
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex justify-end">
        <Button variant="danger" size="sm" requiereEscritura disabled={eliminando} onClick={() => void eliminar()} ariaLabel={`Eliminar ${entidad}`}>
          {eliminando ? 'Eliminando…' : 'Eliminar'}
        </Button>
      </div>
      {aviso && <Alert tone="warning">{aviso}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}

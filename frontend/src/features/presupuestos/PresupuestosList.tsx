import { useId, useMemo, useState } from 'react';
import { Button, CamposSoloLectura, Chip, InlineIcon, SearchInput } from '../../design-system/components';
import { Alert, EmptyState } from '../../design-system/feedback';
import { Label, Select } from '../../design-system/form';
import { Card } from '../../design-system/layout';
import { iconCalendario, iconDocumento, iconMoneda } from '../../design-system/icons';
import { ESTADO_AUTORIZACION_CHIP_KIND, ESTADO_AUTORIZACION_LABEL } from '../../shared/lib/presupuestos/estadoAutorizacionCopy';
import type { EstadoAutorizacion, Presupuesto } from '../../shared/types/presupuesto';
import { ordenarPorNombre } from '../../shared/lib/ordenarPorNombre';

interface PresupuestosListProps {
  presupuestos: Presupuesto[];
  loading: boolean;
  error: string | null;
  /** Resuelve el nombre a mostrar del paciente (inyectado, ver PresupuestosPage). */
  nombrePaciente: (pacienteId: string) => string;
  /** Resuelve el nombre a mostrar de la obra social (inyectada, ver PresupuestosPage). */
  nombreObraSocial: (obraSocialId: string) => string;
  /**
   * Resuelve el nombre de una prestación por id (presupuestos-vigencia-datos-traslado-vista-previa,
   * tasks.md 8.1, design.md D5) — buscada en el catálogo del paciente, mismo criterio que
   * `PresupuestoResumen.nombrePrestacion`. Inyectada, no consultada acá (sin red).
   */
  nombrePrestacion: (prestacionId: string) => string;
  /** Resuelve el estado de la autorización asociada, o null si todavía no se cargó ninguna. */
  estadoAutorizacion: (presupuestoId: string) => EstadoAutorizacion | null;
  onSelect: (presupuesto: Presupuesto) => void;
  onCreateNew: () => void;
}

/**
 * Texto de prestación a mostrar en la tarjeta (design.md D5): de `prestacionId` (modalidad
 * `por-prestacion`) o de `lineas[]` (modalidad `general`, con "+N" si son varias), resuelto
 * client-side igual que `nombrePaciente`/`nombreObraSocial`. `null` = sin prestación asociada —
 * el caller decide el chip, nunca una celda vacía (spec "caso sin prestación").
 */
function textoPrestacion(presupuesto: Presupuesto, nombrePrestacion: (prestacionId: string) => string): string | null {
  if (presupuesto.prestacionId) {
    return nombrePrestacion(presupuesto.prestacionId);
  }
  const [primeraLinea, ...restoLineas] = presupuesto.lineas ?? [];
  if (primeraLinea) {
    const primera = nombrePrestacion(primeraLinea.prestacionId);
    return restoLineas.length > 0 ? `${primera} +${restoLineas.length}` : primera;
  }
  return null;
}

/** `vigenciaDesde – vigenciaHasta` (design.md D1/D5), o "Sin vigencia cargada" cuando ninguno de
 * los dos está cargado — nunca un rango inventado a partir de `fechaEmision`. */
function textoVigencia(presupuesto: Presupuesto): string {
  if (presupuesto.vigenciaDesde === undefined && presupuesto.vigenciaHasta === undefined) {
    return 'Sin vigencia cargada';
  }
  return `${presupuesto.vigenciaDesde ?? 'Sin definir'} – ${presupuesto.vigenciaHasta ?? 'Sin definir'}`;
}

// Pantalla de listado (tasks.md 5.1, US-200): mismo criterio de grid de tarjetas que
// ObrasSocialesList/VehiculosList/PacientesList (08_arquitectura_propuesta.md §Convenciones de
// UI) — reemplaza el listado de filas angostas original. Cada tarjeta muestra de entrada monto,
// fecha de emisión, archivo adjunto y el estado de la autorización de la obra social (si ya
// existe), presentacional puro salvo el filtro de búsqueda (estado local, no persiste).
export function PresupuestosList({
  presupuestos,
  loading,
  error,
  nombrePaciente,
  nombreObraSocial,
  nombrePrestacion,
  estadoAutorizacion,
  onSelect,
  onCreateNew,
}: PresupuestosListProps) {
  const [busqueda, setBusqueda] = useState('');
  // Orden elegible (Andrea, 2026-12-21): fecha de emisión (más nuevos primero) o paciente A-Z.
  const [orden, setOrden] = useState<'fecha' | 'paciente'>('fecha');
  const ordenId = useId();

  const filtrados = useMemo(() => {
    const ordenados =
      orden === 'paciente'
        ? ordenarPorNombre(presupuestos, (p) => nombrePaciente(p.pacienteId))
        : [...presupuestos].sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision));
    const termino = busqueda.trim().toLowerCase();
    if (!termino) return ordenados;
    return ordenados.filter((presupuesto) => {
      const paciente = nombrePaciente(presupuesto.pacienteId).toLowerCase();
      const obraSocial = nombreObraSocial(presupuesto.obraSocialId).toLowerCase();
      // tasks.md 8.1: el buscador también filtra por prestación — `?? ''` para que un presupuesto
      // "sin prestación asociada" no rompa el filtro ni haga match espurio con `''`.
      const prestacion = (textoPrestacion(presupuesto, nombrePrestacion) ?? '').toLowerCase();
      return paciente.includes(termino) || obraSocial.includes(termino) || prestacion.includes(termino);
    });
  }, [busqueda, orden, presupuestos, nombrePaciente, nombreObraSocial, nombrePrestacion]);

  return (
    <div className="flex flex-col gap-lg py-xxl px-xl">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <h1 className="m-0 font-heading text-[21px] font-bold text-ink">Presupuestos</h1>
        <Button variant="primary" requiereEscritura onClick={onCreateNew}>
          + Nuevo presupuesto
        </Button>
      </div>

      {presupuestos.length > 0 && (
        <div className="flex flex-wrap items-end gap-md">
          <div className="min-w-[240px] flex-1">
            <SearchInput
              value={busqueda}
              onChange={setBusqueda}
              placeholder="Buscar por paciente u obra social…"
              ariaLabel="Buscar presupuesto"
            />
          </div>
          <div className="flex flex-col gap-xs">
            <Label htmlFor={ordenId}>Ordenar por</Label>
            <Select id={ordenId} fullWidth={false} value={orden} onChange={(e) => setOrden(e.target.value === 'paciente' ? 'paciente' : 'fecha')}>
              <option value="fecha">Fecha (más nuevos primero)</option>
              <option value="paciente">Paciente (A-Z)</option>
            </Select>
          </div>
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      {loading ? (
        <p className="font-body text-sm text-muted">Cargando presupuestos…</p>
      ) : presupuestos.length === 0 ? (
        <EmptyState
          message="No hay presupuestos cargados todavía."
          action={
            <Button variant="secondary" requiereEscritura onClick={onCreateNew}>
              + Crear el primer presupuesto
            </Button>
          }
        />
      ) : filtrados.length === 0 ? (
        <p className="font-body text-sm text-muted">Ningún presupuesto coincide con "{busqueda}".</p>
      ) : (
        <div className="grid grid-cols-1 gap-md md:grid-cols-3">
          {filtrados.map((presupuesto) => {
            const nombre = nombrePaciente(presupuesto.pacienteId);
            const estado = estadoAutorizacion(presupuesto.id);
            const prestacion = textoPrestacion(presupuesto, nombrePrestacion);

            return (
              <Card key={presupuesto.id} radius="md" elevated interactive onClick={() => onSelect(presupuesto)}>
                <div className="flex flex-wrap items-start justify-between gap-sm">
                  <div className="flex flex-col">
                    <span className="font-body text-[14px] font-semibold text-ink">{nombre}</span>
                    <span className="font-body text-[12px] text-muted">{nombreObraSocial(presupuesto.obraSocialId)}</span>
                  </div>
                  {estado ? (
                    <Chip kind={ESTADO_AUTORIZACION_CHIP_KIND[estado]}>{ESTADO_AUTORIZACION_LABEL[estado]}</Chip>
                  ) : (
                    <Chip kind="secondary">Sin autorización</Chip>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-sm border-y border-border py-sm">
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-xs font-body text-[11px] text-muted">
                      <InlineIcon>{iconMoneda}</InlineIcon>
                      Monto
                    </span>
                    <span className="font-mono text-[13px] font-semibold text-ink">${presupuesto.monto.toLocaleString('es-AR')}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-xs font-body text-[11px] text-muted">
                      <InlineIcon>{iconCalendario}</InlineIcon>
                      Emitido
                    </span>
                    <span className="font-body text-[13px] font-semibold text-ink">{presupuesto.fechaEmision}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-xs font-body text-[11px] text-muted">
                      <InlineIcon>{iconDocumento}</InlineIcon>
                      Archivo
                    </span>
                    <span className="font-body text-[13px] font-semibold text-ink">
                      {presupuesto.archivo ? presupuesto.archivo.nombre : 'Sin archivo'}
                    </span>
                  </div>
                </div>

                {/* presupuestos-vigencia-datos-traslado-vista-previa (tasks.md 8.1, design.md D5):
                    identifica el presupuesto en el listado sin abrir el detalle. Caso sin
                    prestación → chip explícito, NUNCA una celda vacía. */}
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  {prestacion !== null ? (
                    <span className="font-body text-[12px] font-semibold text-ink">{prestacion}</span>
                  ) : (
                    <Chip kind="secondary">Sin prestación asociada</Chip>
                  )}
                  <span className="flex items-center gap-xs font-body text-[11px] text-muted">
                    <InlineIcon>{iconCalendario}</InlineIcon>
                    {textoVigencia(presupuesto)}
                  </span>
                </div>

                {/* gateo-facturacion (design.md D1/D3, tasks.md 2.2): "Ver detalle" es un
                    <button> nativo, no un componente Button — el envoltorio de solo lectura lo
                    cubre igual que a "Editar" (mismo patrón que PacientesList/gateo-pacientes).
                    La fila (Card, más arriba) tiene su propio onClick por fuera de este
                    envoltorio y sigue navegando al detalle aunque los dos botones queden
                    inertes. */}
                <div className="mt-auto">
                <CamposSoloLectura>
                <div className="flex items-center justify-end gap-md pt-xs">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(presupuesto);
                    }}
                    className="cursor-pointer border-none bg-transparent p-0 font-body text-[13px] font-semibold text-primary"
                  >
                    Ver detalle
                  </button>
                  <Button
                    variant="secondary-accent"
                    size="sm"
                    ariaLabel={`Editar ${nombre}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(presupuesto);
                    }}
                  >
                    Editar
                  </Button>
                </div>
                </CamposSoloLectura>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { Button, CamposSoloLectura, Chip, SearchInput } from '../../design-system/components';
import { ContadorListado } from '../../shared/components/ContadorListado';
import { Alert, EmptyState, Pill } from '../../design-system/feedback';
import { Card } from '../../design-system/layout';
import { Paginador } from '../../design-system/paginador';
import { Select } from '../../design-system/form';
import { CUD_CHIP_KIND, CUD_CHIP_LABEL } from '../../shared/lib/pacientes/cudCopy';
import { estadoCud } from '../../shared/lib/pacientes/estadoCud';
import type { Paciente } from '../../shared/types/paciente';
import { labelAccesorio } from '../../shared/lib/accesorios/IconoAccesorio';
import { MostrarInactivos } from '../../shared/components/BajaLogicaControl';
import { nombreCompleto } from './PacienteResumen';
import { calcularEdad } from './exportarPacientesCsv';

interface PacientesListProps {
  /** SOLO la página actual (paginacion-listados, Fase 2) — nunca el padrón completo. */
  pacientes: Paciente[];
  loading: boolean;
  error: string | null;
  /** Resuelve el nombre a mostrar de la obra social asignada (o "Sin obra social" si es null). */
  nombreObraSocial: (obraSocialId: string | null) => string;
  onSelect: (paciente: Paciente) => void;
  onCreateNew: () => void;
  /** Fecha de referencia inyectable (tests) para edad y estado del CUD; por defecto "ahora" real. */
  ahora?: Date;
  /** Término de búsqueda (paginacion-listados §D6): controlado desde afuera — este componente ya
   * no filtra en memoria (13.3/13.8), solo refleja lo que le llega por `pacientes`/`total`. */
  busqueda: string;
  onBusquedaChange: (valor: string) => void;
  pagina: number;
  tamanio: number;
  /** Total de resultados que matchean el filtro aplicado (no `pacientes.length`, que es como
   * mucho `tamanio`) — lo que permite mostrar "Página N de M" sin una segunda consulta. */
  total: number;
  onCambiarPagina: (pagina: number) => void;
  /** Baja lógica: el listado trae solo activos salvo que se tilde "Mostrar inactivos". */
  incluirInactivos?: boolean;
  onIncluirInactivosChange?: (incluir: boolean) => void;
  /** Filtros del listado (Andrea, 2026-08-04). Ausente = sin filtro; cada select aparece solo si
   * llega su handler. */
  obrasSocialesFiltro?: { id: string; nombre: string }[];
  obraSocialId?: string;
  onObraSocialIdChange?: (obraSocialId: string | undefined) => void;
  amparo?: boolean;
  onAmparoChange?: (amparo: boolean | undefined) => void;
  /** Baja a Excel (CSV) el listado con los filtros aplicados, todas las páginas. */
  onExportar?: () => void;
}

// Pantalla de listado (tasks.md 5.1/5.2; paginacion-listados Fase 2 tasks.md 13.x): estados de
// carga/vacío/error explícitos (nunca una pantalla en blanco), presentacional puro (13.8) — sin
// estado propio de filtrado ni de página, todo llega por props desde `usePacientesPaginado`. Grid
// de tarjetas con toda la info del maestro visible de entrada — mismo criterio ya aplicado en
// ObrasSocialesList/VehiculosList (FE-2/FE-3).
export function PacientesList({
  pacientes,
  loading,
  error,
  nombreObraSocial,
  onSelect,
  onCreateNew,
  ahora = new Date(),
  busqueda,
  onBusquedaChange,
  pagina,
  tamanio,
  total,
  onCambiarPagina,
  incluirInactivos = false,
  onIncluirInactivosChange,
  obrasSocialesFiltro = [],
  obraSocialId,
  onObraSocialIdChange,
  amparo,
  onAmparoChange,
  onExportar,
}: PacientesListProps) {
  // Tres estados distinguibles (13.5), nunca la misma pantalla para los tres:
  //   1. sin pacientes cargados en TODO el sistema (total 0, sin búsqueda activa)
  //   2. búsqueda sin coincidencias (total 0, CON búsqueda activa)
  //   3. carga inicial/en curso (loading) — se resuelve antes que los otros dos.
  const sinResultados = total === 0;
  const hayBusquedaActiva = busqueda.trim() !== '';
  const hayFiltroActivo = obraSocialId !== undefined || amparo !== undefined;
  // El buscador se oculta SOLO cuando no hay absolutamente nada que buscar (nunca se cargó ningún
  // paciente y no hay término activo) — con 0 resultados de una búsqueda sigue visible para poder
  // corregir/borrar el término (a diferencia de la versión anterior, que lo ocultaba con
  // `pacientes.length === 0`, un chequeo que ahora solo refleja la página actual, no el total).
  const mostrarBuscador = total > 0 || hayBusquedaActiva;
  const totalPaginas = Math.ceil(total / tamanio);

  return (
    <div className="flex flex-col gap-lg py-xxl px-xl">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div className="flex flex-wrap items-baseline gap-sm">
          <h1 className="m-0 font-heading text-[21px] font-bold text-ink">Pacientes</h1>
          {!loading && <ContadorListado cantidad={total} singular="paciente" plural="pacientes" />}
        </div>
        <div className="flex flex-wrap gap-sm">
          {onExportar && (
            <Button variant="secondary" disabled={total === 0} onClick={onExportar}>
              Exportar (Excel)
            </Button>
          )}
          <Button variant="primary" requiereEscritura onClick={onCreateNew}>
            + Nuevo paciente
          </Button>
        </div>
      </div>

      {mostrarBuscador && (
        <SearchInput
          value={busqueda}
          onChange={onBusquedaChange}
          placeholder="Buscar por nombre o DNI…"
          ariaLabel="Buscar paciente"
        />
      )}

      <div className="flex flex-wrap items-center gap-md">
        {onObraSocialIdChange && (
          <div className="w-56">
            <Select
              aria-label="Filtrar por obra social"
              value={obraSocialId ?? ''}
              onChange={(e) => onObraSocialIdChange(e.target.value || undefined)}
            >
              <option value="">Todas las obras sociales</option>
              {obrasSocialesFiltro.map((os) => (
                <option key={os.id} value={os.id}>
                  {os.nombre}
                </option>
              ))}
            </Select>
          </div>
        )}
        {onAmparoChange && (
          <div className="w-44">
            <Select
              aria-label="Filtrar por amparo"
              value={amparo === undefined ? '' : amparo ? 'con' : 'sin'}
              onChange={(e) => onAmparoChange(e.target.value === '' ? undefined : e.target.value === 'con')}
            >
              <option value="">Amparo: todos</option>
              <option value="con">Con amparo</option>
              <option value="sin">Sin amparo</option>
            </Select>
          </div>
        )}
        {onIncluirInactivosChange && (
          <MostrarInactivos label="Mostrar inactivos" checked={incluirInactivos} onChange={onIncluirInactivosChange} />
        )}
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {loading ? (
        <p className="font-body text-sm text-muted">Cargando pacientes…</p>
      ) : sinResultados && hayFiltroActivo ? (
        <p className="font-body text-sm text-muted">Ningún paciente coincide con los filtros.</p>
      ) : sinResultados && !hayBusquedaActiva ? (
        <EmptyState
          message="No hay pacientes cargados todavía."
          action={
            <Button variant="secondary" requiereEscritura onClick={onCreateNew}>
              + Crear el primer paciente
            </Button>
          }
        />
      ) : sinResultados ? (
        <p className="font-body text-sm text-muted">Ningún paciente coincide con "{busqueda}".</p>
      ) : (
        <>
        <div className="grid grid-cols-1 gap-md md:grid-cols-2">
          {pacientes.map((paciente) => {
            const cudEstado = paciente.cud ? estadoCud(paciente.cud, ahora) : null;

            return (
              // Wrapper `grid`: el único hijo se estira igual que la Card sola en el grid de tarjetas.
              // Inactivo = apagado (opacidad + gris) para que se distinga sin leer el chip.
              <div key={paciente.id} className={paciente.activo === false ? 'grid opacity-60 grayscale' : 'grid'}>
              <Card radius="md" elevated interactive onClick={() => onSelect(paciente)}>
                <div className="flex flex-wrap items-start justify-between gap-sm">
                  <div className="flex flex-col">
                    <span className="font-body text-[14px] font-semibold text-ink">{nombreCompleto(paciente)}</span>
                    <span className="font-body text-[12px] text-muted">
                      {calcularEdad(paciente.fechaNacimiento, ahora)} años · DNI <span className="font-mono">{paciente.dni}</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-xs">
                    {paciente.activo === false && <Chip kind="secondary">Inactivo</Chip>}
                    {paciente.amparoJudicial && <Chip kind="info">Amparo judicial</Chip>}
                    {cudEstado && <Chip kind={CUD_CHIP_KIND[cudEstado]}>CUD {CUD_CHIP_LABEL[cudEstado]}</Chip>}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-sm border-y border-border py-sm">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-body text-[11px] text-muted">Obra social</span>
                    <span className="font-body text-[13px] font-semibold text-ink">{nombreObraSocial(paciente.obraSocialId)}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-body text-[11px] text-muted">CUIL titular</span>
                    <span className="font-mono text-[13px] font-semibold text-ink">{paciente.cuilTitular}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-body text-[11px] text-muted">N° afiliado</span>
                    <span className="font-mono text-[13px] font-semibold text-ink">{paciente.numeroAfiliado.valor}</span>
                  </div>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="font-body text-[11px] text-muted">Diagnóstico</span>
                  <span className="font-body text-[13px] text-ink">
                    {paciente.diagnostico}
                    {paciente.condicion ? ` · ${paciente.condicion}` : ''}
                  </span>
                </div>

                {paciente.accesorioMovilidad.length > 0 && (
                  <div className="flex flex-wrap items-center gap-xs">
                    {paciente.accesorioMovilidad.map((accesorio) => (
                      <Pill key={accesorio}>{labelAccesorio(accesorio)}</Pill>
                    ))}
                  </div>
                )}

                <span className="font-body text-[12px] text-muted">
                  {paciente.direcciones.length === 0 ? 'Sin direcciones' : `${paciente.direcciones.length} direcciones`}
                  {' · '}
                  {paciente.personasACargo.length === 0
                    ? 'Sin personas a cargo'
                    : `${paciente.personasACargo.length} persona${paciente.personasACargo.length === 1 ? '' : 's'} a cargo`}
                </span>

                {/* gateo-pacientes (design.md D2/riesgos, tasks.md 3.3): "Ver detalle" es un
                    <button> nativo, no un componente Button — el envoltorio de solo lectura lo
                    cubre igual que a "Editar", verificando que el <fieldset disabled> del
                    mecanismo compartido alcanza también a los <button> nativos. La fila (Card,
                    más arriba) tiene su propio onClick por fuera de este envoltorio y sigue
                    navegando al detalle aunque los dos botones queden inertes. */}
                <div className="mt-auto">
                <CamposSoloLectura>
                <div className="flex items-center justify-end gap-md pt-xs">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(paciente);
                    }}
                    className="cursor-pointer border-none bg-transparent p-0 font-body text-[13px] font-semibold text-primary"
                  >
                    Ver detalle
                  </button>
                  <Button
                    variant="secondary-accent"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(paciente);
                    }}
                    ariaLabel={`Editar ${nombreCompleto(paciente)}`}
                  >
                    Editar
                  </Button>
                </div>
                </CamposSoloLectura>
                </div>
              </Card>
              </div>
            );
          })}
        </div>
        <Paginador pagina={pagina} totalPaginas={totalPaginas} total={total} onCambiarPagina={onCambiarPagina} />
        </>
      )}
    </div>
  );
}

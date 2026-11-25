import { useId, useState } from 'react';
import { Button, CamposSoloLectura } from '../../design-system/components';
import { Alert } from '../../design-system/feedback';
import { Field, Input, Select } from '../../design-system/form';
import { Card } from '../../design-system/layout';
import { cerrarYAbrirCobertura, coberturasDelAnio, validarSolapeCoberturas } from '../../shared/lib/pacientes/coberturas';
import type { ObraSocial } from '../../shared/types/obraSocial';
import type { Cobertura } from '../../shared/types/paciente';

interface Props {
  anio: number;
  /** Todas las coberturas del paciente; `onChange` devuelve el conjunto completo. */
  coberturas: Cobertura[];
  obrasSociales: ObraSocial[];
  onChange: (coberturas: Cobertura[]) => void;
}

type Modo = { tipo: 'nada' } | { tipo: 'nueva' } | { tipo: 'editar'; id: string };

function fechaCorta(iso: string): string {
  return iso.split('-').reverse().join('/');
}

// Obra social y afiliado por período (datos-paciente-por-anio D3, spec "Obra social y afiliado por
// período"): lista las coberturas que tocan el año de la carpeta. "Cambiar de obra social" cierra
// la vigente el día anterior y abre otra; un solape se rechaza antes de guardar.
export function CoberturasAnioEditor({ anio, coberturas, obrasSociales, onChange }: Props) {
  const formId = useId();
  const [modo, setModo] = useState<Modo>({ tipo: 'nada' });
  const [obraSocialId, setObraSocialId] = useState('');
  const [numeroAfiliado, setNumeroAfiliado] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [error, setError] = useState<string | null>(null);

  const delAnio = coberturasDelAnio(coberturas, anio);
  const nombreObraSocial = (id: string) => obrasSociales.find((o) => o.id === id)?.nombre ?? 'Obra social desconocida';

  function abrirNueva() {
    setModo({ tipo: 'nueva' });
    setObraSocialId('');
    setNumeroAfiliado('');
    setFechaDesde(`${anio}-01-01`);
    setFechaHasta('');
    setError(null);
  }

  function abrirEdicion(c: Cobertura) {
    setModo({ tipo: 'editar', id: c.id });
    setObraSocialId(c.obraSocialId);
    setNumeroAfiliado(c.numeroAfiliado);
    setFechaDesde(c.fechaDesde);
    setFechaHasta(c.fechaHasta ?? '');
    setError(null);
  }

  function guardar() {
    if (!obraSocialId || !fechaDesde) {
      setError('Elegí la obra social y la fecha desde.');
      return;
    }
    let siguiente: Cobertura[];
    if (modo.tipo === 'editar') {
      siguiente = coberturas.map((c) =>
        c.id === modo.id
          ? { ...c, obraSocialId, numeroAfiliado: numeroAfiliado.trim(), fechaDesde, ...(fechaHasta ? { fechaHasta } : { fechaHasta: undefined }) }
          : c,
      );
      siguiente = siguiente.map((c) => {
        if (c.fechaHasta !== undefined) return c;
        const { fechaHasta: _sinFin, ...resto } = c;
        return resto;
      });
    } else {
      siguiente = cerrarYAbrirCobertura(coberturas, {
        obraSocialId,
        numeroAfiliado: numeroAfiliado.trim(),
        fechaDesde,
        ...(fechaHasta ? { fechaHasta } : {}),
      }).map((c) => ('id' in c ? c : { ...c, id: `nueva-${crypto.randomUUID()}` }));
    }
    const errorSolape = validarSolapeCoberturas(siguiente);
    if (errorSolape !== null) {
      setError(errorSolape);
      return;
    }
    onChange(siguiente);
    setModo({ tipo: 'nada' });
  }

  return (
    <Card radius="md" gap="lg">
      <CamposSoloLectura>
        <div className="flex flex-col gap-md">
          {delAnio.length === 0 ? (
            <p className="m-0 font-body text-sm text-muted">Sin obra social cargada para {anio}.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-sm p-0">
              {delAnio.map((c) => {
                const nombre = nombreObraSocial(c.obraSocialId);
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-sm rounded-sm border border-border bg-surface px-md py-sm">
                    <div className="flex flex-col">
                      <span className="font-body text-sm font-semibold text-ink">{nombre}</span>
                      <span className="font-body text-[13px] text-muted">
                        Afiliado: {c.numeroAfiliado || '—'} · desde {fechaCorta(c.fechaDesde)}
                        {c.fechaHasta ? ` hasta ${fechaCorta(c.fechaHasta)}` : ' (vigente)'}
                      </span>
                    </div>
                    <Button variant="secondary" size="sm" requiereEscritura onClick={() => abrirEdicion(c)} ariaLabel={`Editar ${nombre}`}>
                      Editar
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}

          {modo.tipo === 'nada' ? (
            <div className="flex justify-end">
              <Button variant="secondary" requiereEscritura onClick={abrirNueva}>
                Cambiar de obra social
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-md">
              <div className="grid grid-cols-1 gap-md sm:grid-cols-4">
                <Field label="Obra social" htmlFor={`${formId}-os`}>
                  <Select id={`${formId}-os`} value={obraSocialId} onChange={(e) => setObraSocialId(e.target.value)}>
                    <option value="">— Elegí —</option>
                    {obrasSociales.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.nombre}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="N.º de afiliado" htmlFor={`${formId}-afiliado`}>
                  <Input id={`${formId}-afiliado`} value={numeroAfiliado} onChange={(e) => setNumeroAfiliado(e.target.value)} />
                </Field>
                <Field label="Desde" htmlFor={`${formId}-desde`}>
                  <Input id={`${formId}-desde`} type="date" value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} />
                </Field>
                <Field label="Hasta (opcional)" htmlFor={`${formId}-hasta`}>
                  <Input id={`${formId}-hasta`} type="date" value={fechaHasta} onChange={(e) => setFechaHasta(e.target.value)} />
                </Field>
              </div>
              {error && <Alert tone="danger">{error}</Alert>}
              <div className="flex justify-end gap-sm">
                <Button variant="secondary" onClick={() => setModo({ tipo: 'nada' })}>
                  Cancelar
                </Button>
                <Button variant="primary" requiereEscritura onClick={guardar}>
                  Guardar cobertura
                </Button>
              </div>
            </div>
          )}
        </div>
      </CamposSoloLectura>
    </Card>
  );
}

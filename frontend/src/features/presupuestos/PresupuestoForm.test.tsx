import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paciente } from '../../shared/types/paciente';
import type { ObraSocial } from '../../shared/types/obraSocial';
import type { Prestacion } from '../../shared/types/prestacion';
import type { RecorridoHabitual } from '../../shared/types/recorridoHabitual';
import type { RecorridoHabitualRepository } from '../../shared/lib/pacientes/RecorridoHabitualRepository';
import { PuedeEscribirContext } from '../../shared/auth/PuedeEscribirContext';
import { PresupuestoForm, type PresupuestoFormSubmission } from './PresupuestoForm';
import { elegirEnCombobox } from '../../test/elegirEnCombobox';

function renderConPermiso(puedeEscribir: boolean, ui: React.ReactElement) {
  return render(<PuedeEscribirContext.Provider value={puedeEscribir}>{ui}</PuedeEscribirContext.Provider>);
}

// Stub compartido por los tests genéricos de este archivo (tasks.md 8.5): resuelve siempre "sin
// destinos habituales" — los tests dedicados al botón "Traer de los destinos..." (más abajo)
// arman su propio stub con datos reales.
const recorridoHabitualRepositoryStub: Pick<RecorridoHabitualRepository, 'list'> = {
  list: vi.fn().mockResolvedValue([] as RecorridoHabitual[]),
};

const martina: Paciente = {
  id: 'paciente-martina',
  apellido: 'Gómez',
  nombre: 'Martina',
  fechaNacimiento: '2015-03-12',
  dni: '45123456',
  cuilTitular: '27-30111222-4',
  diagnostico: 'Parálisis cerebral',
  accesorioMovilidad: [],
  obraSocialId: 'osecac',
  numeroAfiliado: { valor: '45123456' },
  cud: null,
  direcciones: [],
  personasACargo: [],
  amparoJudicial: false,
};

// Fix "la obra social debe derivarse del paciente": paciente sin obra social asignada —
// obraSocialId: null, mismo criterio de estado vacío que el resto del repo.
const pacienteSinObraSocial: Paciente = { ...martina, id: 'paciente-sin-os', apellido: 'Ruiz', nombre: 'Tomás', obraSocialId: null };

// Fixture base: modalidad `general` — la rama que, sin líneas cargadas, se comporta byte a byte
// como el campo `monto` simple histórico (spec "Modalidad general sin líneas cargadas usa el
// campo simple"). Los tests genéricos de este archivo (validación, wiring de selects, cartel de
// archivo, gateo) usan esta obra social a propósito para no bifurcar.
const osecac: ObraSocial = {
  id: 'osecac',
  nombre: 'OSECAC',
  cuit: '30-54155200-6',
  modalidadFacturacion: 'general',
  admitePagosParciales: false,
  formatoAfiliado: 'numero-documento',
  checklist: [],
  plantillaFactura: { campos: [], identificadorOrigen: 'paciente.numeroAfiliado' },
};

// Fixture dedicada a la rama `por-prestacion` (tasks.md 8.4-8.6).
const swissMedical: ObraSocial = {
  id: 'swiss-medical',
  nombre: 'Swiss Medical',
  cuit: '30-50000000-1',
  modalidadFacturacion: 'por-prestacion',
  admitePagosParciales: false,
  formatoAfiliado: 'numero-documento',
  checklist: [],
  plantillaFactura: { campos: [], identificadorOrigen: 'paciente.numeroAfiliado' },
};

const kinesiologia: Prestacion = {
  id: 'prestacion-kine',
  pacienteId: 'paciente-martina',
  nombre: 'Kinesiología',
  activa: true,
  anio: new Date().getFullYear(),
};

const fonoaudiologiaInactiva: Prestacion = {
  id: 'prestacion-fono',
  pacienteId: 'paciente-martina',
  nombre: 'Fonoaudiología',
  activa: false,
  anio: new Date().getFullYear(),
};

// obraSocialId 'osecac' (modalidad "general") — usada por los tests de la rama general.
const martinaConPrestaciones: Paciente = { ...martina, prestaciones: [kinesiologia, fonoaudiologiaInactiva] };
// Dos prestaciones ACTIVAS (reapertura #13, 2026-08-16): para ejercitar el envío de varias
// líneas en modalidad `general` el editor solo ofrece prestaciones activas (spec "El selector de
// alta no ofrece prestaciones inactivas"), así que fonoaudiología tiene que estar activa.
const martinaDosPrestaciones: Paciente = { ...martina, prestaciones: [kinesiologia, { ...fonoaudiologiaInactiva, activa: true }] };
// Fix "la obra social debe derivarse del paciente": ya no se puede "elegir" Swiss Medical desde un
// select independiente del de OSECAC — para ejercitar la rama `por-prestacion` el paciente en sí
// tiene que tener esa obra social asignada.
const martinaSwiss: Paciente = { ...martina, obraSocialId: 'swiss-medical', prestaciones: [kinesiologia, fonoaudiologiaInactiva] };
const facundo: Paciente = { ...martina, id: 'paciente-facundo', apellido: 'Pérez', nombre: 'Facundo', prestaciones: [] };
const facundoSwiss: Paciente = { ...facundo, obraSocialId: 'swiss-medical' };

describe('PresupuestoForm', () => {
  it('bloquea el guardado y señala paciente/obra social/monto faltantes cuando se envía vacío', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/el paciente es obligatorio/i)).toBeInTheDocument();
    expect(screen.getByText(/la obra social es obligatoria/i)).toBeInTheDocument();
    expect(screen.getByText(/el monto debe ser mayor a 0/i)).toBeInTheDocument();
  });

  it('el selector de paciente ofrece las opciones inyectadas por PacienteRepository', async () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await userEvent.click(screen.getByLabelText(/paciente/i));
    expect(screen.getByRole('option', { name: /gómez, martina/i })).toBeInTheDocument();
  });

  // Fix "la obra social debe derivarse del paciente, no elegirse aparte": ya no hay un <select>
  // independiente — elegir un paciente completa `obraSocialId` solo, y se muestra de solo lectura
  // (mismo patrón que FacturaForm Paso 2).
  it('al elegir un paciente, la obra social se deriva sola y se muestra de solo lectura (sin selector propio)', async () => {

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.queryByRole('combobox', { name: /obra social/i })).not.toBeInTheDocument();
    expect(screen.getByText(/elegí un paciente para ver su obra social/i)).toBeInTheDocument();

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    expect(screen.getByText('OSECAC')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /obra social/i })).not.toBeInTheDocument();
  });

  // Fix "la obra social debe derivarse del paciente": paciente sin obra social asignada bloquea el
  // alta con un mensaje explícito, en vez de dejar elegir una obra social cualquiera.
  it('paciente sin obra social asignada: bloquea el alta con mensaje explícito y Guardar deshabilitado', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[pacienteSinObraSocial]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-sin-os');

    expect(
      screen.getByText(/este paciente no tiene obra social asignada\. asignala en la ficha del paciente/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ficha del paciente/i })).toBeInTheDocument();

    const guardar = screen.getByRole('button', { name: /guardar/i });
    expect(guardar).toBeDisabled();
    await user.click(guardar);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // Fix "la obra social debe derivarse del paciente": cambiar de paciente cambia la obra social
  // derivada (no queda "pegada" a la anterior).
  it('cambiar de paciente cambia la obra social derivada', async () => {

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina, { ...facundo, obraSocialId: 'swiss-medical' }]}
        obrasSociales={[osecac, swissMedical]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    expect(screen.getByText('OSECAC')).toBeInTheDocument();

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-facundo');
    expect(screen.queryByText('OSECAC')).not.toBeInTheDocument();
    expect(screen.getByText('Swiss Medical')).toBeInTheDocument();
  });

  it('llama a onSubmit (modo "unico") guardando solo los ids de paciente/obra social (no los objetos embebidos)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({ pacienteId: 'paciente-martina', obraSocialId: 'osecac', monto: 150_000 }),
    });
  });

  it('el input de archivo es de un único archivo, no un checklist', () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const input = screen.getByLabelText(/archivo/i) as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.multiple).toBe(false);
  });

  // Fix "el input de subir archivo no sigue el patrón visual del resto del repo": el <input
  // type="file"> real queda oculto (sr-only) y se dispara desde el dropzone estilizado, mismo
  // patrón que AutorizacionForm.tsx.
  it('el dropzone visible ("Subir un archivo") dispara la selección del input real de archivo', async () => {
    const user = userEvent.setup();
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByText(/subir un archivo/i));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  // Fix "el input de subir archivo…": elegir un archivo real sigue disparando el mismo
  // handleArchivoChange (setValues), ahora accesible vía el botón/dropzone visible en vez de un
  // <input type="file"> nativo sin estilizar.
  // Desde la subida real (bug de vault/anotaciones.md), el nombre que se muestra es el que devuelve
  // el servidor — por eso este test ahora edita un presupuesto ya guardado con `subirArchivo`.
  it('seleccionar un archivo desde el input real sigue actualizando el estado (accesible vía el botón visible)', async () => {
    const user = userEvent.setup();
    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        initial={{ pacienteId: 'paciente-martina', obraSocialId: 'osecac', monto: 150_000, fechaEmision: '2026-06-01' }}
        subirArchivo={vi.fn().mockResolvedValue({ nombre: 'presupuesto.pdf', cargadoEn: '2026-06-01' })}
        quitarArchivo={vi.fn()}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const archivo = new File(['contenido'], 'presupuesto.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText(/^archivo$/i), archivo);

    expect(await screen.findByText(/presupuesto\.pdf/i)).toBeInTheDocument();
  });

  it('precarga los valores iniciales en modo edición', () => {
    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        initial={{ pacienteId: 'paciente-martina', obraSocialId: 'osecac', monto: 150_000, fechaEmision: '2026-06-01' }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/paciente/i)).toHaveValue('Gómez, Martina');
    expect(screen.getByText('OSECAC')).toBeInTheDocument();
    expect(screen.getByLabelText(/^monto \(estimaci/i)).toHaveValue(150_000);
  });

  it('muestra el error del repository sin ocultar el formulario', () => {
    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        submitError="No se pudo guardar"
      />,
    );

    expect(screen.getByText('No se pudo guardar')).toBeInTheDocument();
    expect(screen.getByLabelText(/paciente/i)).toBeInTheDocument();
  });

  it('dispara onCancel al hacer click en Cancelar', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: /cancelar/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

// Bifurcación por modalidadFacturacion (design.md D9, tasks.md 8.1-8.6, spec presupuesto-prestacion).
describe('PresupuestoForm — bifurcación (design.md D9)', () => {
  // 8.1
  it('sin obra social elegida: muestra el campo monto simple (comportamiento sin cambios)', () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaConPrestaciones]} obrasSociales={[osecac, swissMedical]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByLabelText(/^monto \(estimaci/i)).toBeInTheDocument();
    expect(screen.queryByText(/no hay líneas/i)).not.toBeInTheDocument();
  });

  // 8.2 + 8.3
  it('obra social "general" (derivada del paciente): ofrece PresupuestoLineasEditor y, sin líneas, el submit usa monto = 0 (modo "unico") — cae al campo simple', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaConPrestaciones]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    // PresupuestoLineasEditor está presente, pero el campo monto simple sigue siendo la
    // alternativa válida sin líneas (spec "Modalidad general sin líneas cargadas usa el campo simple").
    expect(screen.getByText(/no hay líneas/i)).toBeInTheDocument();
    const montoInput = screen.getByLabelText(/^monto \(estimaci/i);
    expect(montoInput).not.toBeDisabled();

    await user.type(montoInput, '500');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({ monto: 500, prestacionId: undefined }),
    });
  });

  it('obra social "general" con líneas cargadas: submit usa create() con monto = suma(líneas), prestacionId ausente y las líneas en values.lineas (reapertura #13, se persisten)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaConPrestaciones]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    await user.selectOptions(screen.getByLabelText(/prestación/i), 'prestacion-kine');
    await user.type(screen.getByLabelText(/^monto de la línea$/i), '100');
    await user.click(screen.getByRole('button', { name: /^agregar$/i }));

    // El campo monto simple pasa a solo-lectura y refleja la suma en vivo (D9).
    expect(screen.getByLabelText(/^monto \(estimaci/i)).toHaveValue(100);

    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({
        monto: 100,
        prestacionId: undefined,
        lineas: expect.arrayContaining([
          expect.objectContaining({ prestacionId: 'prestacion-kine', monto: 100, orden: 1 }),
        ]),
      }),
    });
  });

  it('obra social "general" con DOS líneas cargadas: values.lineas conserva el orden de carga (orden 1 y 2)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaDosPrestaciones]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    await user.selectOptions(screen.getByLabelText(/prestación/i), 'prestacion-kine');
    await user.type(screen.getByLabelText(/^monto de la línea$/i), '100');
    await user.click(screen.getByRole('button', { name: /^agregar$/i }));

    await user.selectOptions(screen.getByLabelText(/prestación/i), 'prestacion-fono');
    await user.type(screen.getByLabelText(/^monto de la línea$/i), '50');
    await user.click(screen.getByRole('button', { name: /^agregar$/i }));

    await user.click(screen.getByRole('button', { name: /guardar/i }));

    const submission = onSubmit.mock.calls[0]?.[0];
    expect(submission?.modo).toBe('unico');
    const lineas = submission?.modo === 'unico' ? submission.values.lineas : undefined;
    expect(lineas).toEqual([
      expect.objectContaining({ prestacionId: 'prestacion-kine', monto: 100, orden: 1 }),
      expect.objectContaining({ prestacionId: 'prestacion-fono', monto: 50, orden: 2 }),
    ]);
  });

  // 8.4
  it('obra social "por-prestacion" (derivada del paciente): multi-select de prestaciones activas del paciente + monto por cada una; submit usa createLote() (modo "lote")', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaSwiss]} obrasSociales={[swissMedical]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    // Solo la prestación activa aparece (spec "El selector de alta no ofrece prestaciones inactivas").
    expect(screen.getByText('Kinesiología')).toBeInTheDocument();
    expect(screen.queryByText('Fonoaudiología')).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /kinesiología/i }));
    await user.type(screen.getByLabelText(/monto para kinesiología/i), '300');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'lote',
      items: [expect.objectContaining({ pacienteId: 'paciente-martina', prestacionId: 'prestacion-kine', monto: 300 })],
    });
  });

  it('obra social "por-prestacion": no envía ninguna prestación no marcada, aunque tenga un monto residual en el estado', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();
    const martinaDosActivas: Paciente = {
      ...martinaSwiss,
      prestaciones: [kinesiologia, { ...fonoaudiologiaInactiva, activa: true }],
    };

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaDosActivas]} obrasSociales={[swissMedical]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    await user.click(screen.getByRole('checkbox', { name: /kinesiología/i }));
    await user.type(screen.getByLabelText(/monto para kinesiología/i), '150');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    const submission = onSubmit.mock.calls[0]?.[0];
    expect(submission?.modo).toBe('lote');
    if (submission?.modo === 'lote') {
      expect(submission.items).toHaveLength(1);
      expect(submission.items[0]).toMatchObject({ prestacionId: 'prestacion-kine' });
    }
  });

  // 8.5
  it('obra social "por-prestacion" con paciente sin prestaciones activas: empty state con enlace a la ficha del paciente, submit bloqueado', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[facundoSwiss]} obrasSociales={[swissMedical]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-facundo');

    expect(screen.getByText(/no tiene prestaciones activas/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ficha del paciente/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/carg[áa] el monto de al menos una prestaci[óo]n/i)).toBeInTheDocument();
  });

  // 8.6
  it('cambiar de paciente con líneas ya cargadas resetea el bloque de montos con aviso explícito', async () => {
    const user = userEvent.setup();

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martinaConPrestaciones, facundo]}
        obrasSociales={[osecac]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.selectOptions(screen.getByLabelText(/prestación/i), 'prestacion-kine');
    await user.type(screen.getByLabelText(/^monto de la línea$/i), '100');
    await user.click(screen.getByRole('button', { name: /^agregar$/i }));

    expect(screen.queryByText(/no hay líneas/i)).not.toBeInTheDocument();

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-facundo');

    expect(screen.getByText(/no hay líneas/i)).toBeInTheDocument();
    expect(screen.getByText(/se reinici[oó]/i)).toBeInTheDocument();
  });

  // Fix "la obra social debe derivarse del paciente": ya no existe un select de obra social
  // independiente para "cambiar de obra social con el mismo paciente" — ese caso ahora solo puede
  // pasar cambiando de paciente (cada paciente trae la suya). El reset sigue disparando igual.
  it('cambiar de paciente a uno con otra obra social derivada resetea la selección de prestaciones con aviso explícito', async () => {
    const user = userEvent.setup();

    render(
      <PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martinaSwiss, facundo]} obrasSociales={[osecac, swissMedical]} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    expect(screen.getByText('Swiss Medical')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /kinesiología/i }));

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-facundo');

    expect(screen.getByText('OSECAC')).toBeInTheDocument();
    expect(screen.getByText(/se reinici[oó]/i)).toBeInTheDocument();
  });
});

// D9: la edición NUNCA bifurca — con `initial` presente, el bloque es siempre el campo monto
// simple, sin importar la modalidadFacturacion de la obra social (tasks.md 8.9).
describe('PresupuestoForm — edición no bifurca (design.md D9)', () => {
  it('editando un presupuesto de una obra social "por-prestacion", el formulario NO muestra el multi-select: sigue siendo el campo monto simple', () => {
    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martinaSwiss]}
        obrasSociales={[swissMedical]}
        initial={{
          pacienteId: 'paciente-martina',
          obraSocialId: 'swiss-medical',
          monto: 80_000,
          fechaEmision: '2026-06-01',
          prestacionId: 'prestacion-kine',
        }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/^monto \(estimaci/i)).toHaveValue(80_000);
    // El multi-select de PRESTACIONES no aparece (D9) — no confundir con el checkbox de CD/SD ni
    // con los 7 checkboxes de "días de la semana" del bloque de traslado (tasks.md 8.3/8.4), que
    // sí están siempre presentes sin importar la modalidad de la obra social.
    expect(screen.queryByRole('checkbox', { name: /kinesiología/i })).not.toBeInTheDocument();
  });

  it('editando y guardando, onSubmit llega con modo "unico" y el monto editado', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        initial={{ pacienteId: 'paciente-martina', obraSocialId: 'osecac', monto: 150_000, fechaEmision: '2026-06-01' }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    const montoInput = screen.getByLabelText(/^monto \(estimaci/i);
    await user.clear(montoInput);
    await user.type(montoInput, '160000');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({ monto: 160_000 }),
    });
  });

  // Pedido de Andrea (vault/anotaciones.md): poder cambiar la prestación de un presupuesto ya creado.
  it('editando un presupuesto con prestación, permite cambiarla y onSubmit lleva la nueva prestacionId', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();
    const paciente: Paciente = {
      ...martinaSwiss,
      prestaciones: [
        { ...kinesiologia, anio: 2026 },
        { ...fonoaudiologiaInactiva, activa: true, anio: 2026 },
      ],
    };

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[paciente]}
        obrasSociales={[swissMedical]}
        initial={{ pacienteId: 'paciente-martina', obraSocialId: 'swiss-medical', monto: 80_000, fechaEmision: '2026-06-01', prestacionId: 'prestacion-kine' }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    const selector = screen.getByLabelText(/^prestación$/i);
    expect(selector).toHaveValue('prestacion-kine');
    await user.selectOptions(selector, 'prestacion-fono');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({ prestacionId: 'prestacion-fono' }),
    });
  });

  it('editando un presupuesto sin prestación (modalidad general), no muestra el selector de prestación', () => {
    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martinaConPrestaciones]}
        obrasSociales={[osecac]}
        initial={{ pacienteId: 'paciente-martina', obraSocialId: 'osecac', monto: 150_000, fechaEmision: '2026-06-01' }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText(/^prestación$/i)).not.toBeInTheDocument();
  });
});

// Gateo de escritura (gateo-facturacion, tasks.md 2.3/2.4, design.md D3). Un único envoltorio
// cubre todo el bloque de campos; Guardar declara `requiereEscritura`; Cancelar queda fuera del
// envoltorio y sigue operativo siempre (mismo criterio que PacienteForm/gateo-pacientes).
describe('PresupuestoForm — gateo de escritura', () => {
  it('sin permiso de escritura: ningún campo acepta entrada', async () => {
    const user = userEvent.setup();

    renderConPermiso(false, <PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByLabelText(/paciente/i)).toBeDisabled();
    expect(screen.getByLabelText(/^monto \(estimaci/i)).toBeDisabled();
    expect(screen.getByLabelText(/fecha de emisión/i)).toBeDisabled();
    expect(screen.getByLabelText(/archivo/i)).toBeDisabled();

    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '5');
    expect(screen.getByLabelText(/^monto \(estimaci/i)).toHaveValue(0);
  });

  it('sin permiso de escritura: Guardar no se puede activar y el repositorio (onSubmit) no recibe ninguna llamada', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    renderConPermiso(false, <PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    const guardar = screen.getByRole('button', { name: /guardar/i });
    expect(guardar).toBeDisabled();
    await user.click(guardar);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('con permiso de escritura: todo editable y guardable (triangulación)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    renderConPermiso(true, <PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    expect(screen.getByLabelText(/paciente/i)).toBeEnabled();

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('sin permiso de escritura: Cancelar sigue activable y dispara onCancel, y el formulario se cierra', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    renderConPermiso(false, <PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={onCancel} />);

    const cancelar = screen.getByRole('button', { name: /cancelar/i });
    expect(cancelar).toBeEnabled();
    await user.click(cancelar);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

// -------------------------------------------------------------------------------------------
// presupuestos-vigencia-datos-traslado-vista-previa (tasks.md 8.2-8.6)
// -------------------------------------------------------------------------------------------

describe('PresupuestoForm — vigencia y CD/SD (tasks.md 8.2/8.3/8.6)', () => {
  it('campos de vigencia desde/hasta están separados de "Fecha de emisión" (encabezado propio, distinto grupo)', () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByText('Vigencia del presupuesto')).toBeInTheDocument();
    expect(screen.getByLabelText(/vigente desde/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/vigente hasta/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/fecha de emisión/i)).toBeInTheDocument();
  });

  it('vigenciaHasta anterior a vigenciaDesde: bloquea el guardado con mensaje en castellano', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.type(screen.getByLabelText(/vigente desde/i), '2026-02-01');
    await user.type(screen.getByLabelText(/vigente hasta/i), '2026-01-15');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/no puede ser anterior/i)).toBeInTheDocument();
  });

  it('vigencia válida (hasta >= desde): viaja en el submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.type(screen.getByLabelText(/vigente desde/i), '2026-02-01');
    await user.type(screen.getByLabelText(/vigente hasta/i), '2027-01-31');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({ vigenciaDesde: '2026-02-01', vigenciaHasta: '2027-01-31' }),
    });
  });

  it('checkbox CD/SD (con dependencia): arranca desmarcado (undefined) y se puede marcar', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    const checkbox = screen.getByRole('checkbox', { name: /con dependencia/i });
    expect(checkbox).not.toBeChecked();

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({ conDependencia: true }),
    });
  });
});

describe('PresupuestoForm — datos de traslado y cálculo en vivo (tasks.md 8.4)', () => {
  it('carga origen/destino/horarios/km/días mensuales y los envía en datosTraslado', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.type(screen.getByLabelText(/^origen \(ida\)$/i), 'Casa');
    await user.type(screen.getByLabelText(/^destino \(ida\)$/i), 'Escuela especial');
    await user.type(screen.getByLabelText(/^km \(ida\)$/i), '10');
    await user.type(screen.getByLabelText(/días mensuales/i), '20');
    // Grilla de horarios (propuesta punto 3): un renglón, lunes.
    await user.click(screen.getByRole('button', { name: /agregar horario/i }));
    await user.click(screen.getByLabelText('Lunes (horario 1)'));
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({
        datosTraslado: expect.objectContaining({
          origenIda: 'Casa',
          destinoIda: 'Escuela especial',
          kmIda: 10,
          diasMensuales: 20,
          horarios: [{ dias: ['lunes'] }],
        }),
      }),
    });
  });

  it('sin tramo de vuelta cargado: viajes mensuales = días mensuales (sin duplicar)', async () => {
    const user = userEvent.setup();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await user.type(screen.getByLabelText(/^km \(ida\)$/i), '10');
    await user.type(screen.getByLabelText(/días mensuales/i), '23');

    expect(screen.queryByText('46 viajes · 230 km')).not.toBeInTheDocument();
    expect(screen.getByText('23 viajes · 230 km')).toBeInTheDocument();
  });

  it('con tramo de vuelta cargado: 23 días mensuales × 2 = 46 viajes, NO 24 (bug del doc de referencia)', async () => {
    const user = userEvent.setup();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await user.type(screen.getByLabelText(/^km \(ida\)$/i), '10');
    await user.type(screen.getByLabelText(/^km \(vuelta\)$/i), '10');
    await user.type(screen.getByLabelText(/días mensuales/i), '23');

    expect(screen.getByText('46 viajes · 460 km')).toBeInTheDocument();
  });

  it('sin días mensuales cargados: no muestra un cálculo inventado', () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByText('Viajes / km mensuales (calculado)').nextSibling).toHaveTextContent('—');
  });
});

describe('PresupuestoForm — traer destinos habituales del paciente (tasks.md 8.5)', () => {
  const casaMartina = { id: 'dir-casa', tipo: 'domicilio' as const, calle: 'San Martín 123', localidad: 'Quilmes' };
  const escuelaMartina = { id: 'dir-escuela', tipo: 'escuela-especial' as const, calle: 'Belgrano 456', localidad: 'Quilmes' };
  const martinaConDirecciones: Paciente = { ...martina, direcciones: [casaMartina, escuelaMartina] };

  it('sin paciente elegido: el botón está deshabilitado con el motivo visible (no oculto)', () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const boton = screen.getByRole('button', { name: /traer de los destinos habituales/i });
    expect(boton).toBeDisabled();
    expect(screen.getByText(/elegí un paciente para poder traer sus destinos habituales/i)).toBeInTheDocument();
  });

  it('paciente sin destinos habituales cargados: botón deshabilitado con motivo, nunca oculto', async () => {
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');

    const boton = await screen.findByRole('button', { name: /traer de los destinos habituales/i });
    expect(boton).toBeInTheDocument();
    expect(await screen.findByText(/no tiene destinos habituales cargados/i)).toBeInTheDocument();
    expect(boton).toBeDisabled();
  });

  it('paciente con destinos habituales: copia origen/destino y arma la grilla de horarios, editables', async () => {
    const user = userEvent.setup();
    const repository: Pick<RecorridoHabitualRepository, 'list'> = {
      list: vi.fn().mockResolvedValue([
        {
          id: 'r1',
          pacienteId: 'paciente-martina',
          direccionInicialId: 'dir-casa',
          direccionFinalId: 'dir-escuela',
          diaSemana: 'lunes',
          hora: '08:00',
          anio: new Date().getFullYear(),
        },
      ] satisfies RecorridoHabitual[]),
    };

    render(
      <PresupuestoForm
        recorridoHabitualRepository={repository}
        pacientes={[martinaConDirecciones]}
        obrasSociales={[osecac]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    const boton = await screen.findByRole('button', { name: /traer de los destinos habituales/i });
    expect(boton).toBeEnabled();

    await user.click(boton);

    expect(await screen.findByLabelText(/^origen \(ida\)$/i)).toHaveValue('San Martín 123, Quilmes');
    expect(screen.getByLabelText(/^destino \(ida\)$/i)).toHaveValue('Belgrano 456, Quilmes');
    expect(screen.getByLabelText('Entrada (horario 1)')).toHaveValue('08:00');
    expect(screen.getByLabelText('Lunes (horario 1)')).toBeChecked();

    await user.clear(screen.getByLabelText(/^origen \(ida\)$/i));
    await user.type(screen.getByLabelText(/^origen \(ida\)$/i), 'Otra dirección');
    expect(screen.getByLabelText(/^origen \(ida\)$/i)).toHaveValue('Otra dirección');
  });
});

// valor-km-presupuesto (Andrea, 2026-10-07): precio del km en el presupuesto, con coma o punto.
describe('PresupuestoForm — valor del km y monto mensual estimado', () => {
  it('acepta km y valor del km con coma y los envía como número', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(submission: PresupuestoFormSubmission) => void>();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    await user.type(screen.getByLabelText(/^monto \(estimaci/i), '150000');
    await user.type(screen.getByLabelText(/^km \(ida\)$/i), '12,5');
    await user.type(screen.getByLabelText(/^valor del km$/i), '905,31');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith<[PresupuestoFormSubmission]>({
      modo: 'unico',
      values: expect.objectContaining({
        datosTraslado: expect.objectContaining({ kmIda: 12.5, valorKm: 905.31 }),
      }),
    });
  });

  it('calcula el monto mensual estimado = km mensuales × valor del km', async () => {
    const user = userEvent.setup();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await user.type(screen.getByLabelText(/^km \(ida\)$/i), '10');
    await user.type(screen.getByLabelText(/días mensuales/i), '23');
    await user.type(screen.getByLabelText(/^valor del km$/i), '1000.5');

    expect(screen.getByText('Monto mensual estimado (calculado)').nextSibling).toHaveTextContent('$230.115,00');
  });

  it('sin valor del km: no inventa un monto', async () => {
    const user = userEvent.setup();

    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[martina]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await user.type(screen.getByLabelText(/^km \(ida\)$/i), '10');
    await user.type(screen.getByLabelText(/días mensuales/i), '23');

    expect(screen.getByText('Monto mensual estimado (calculado)').nextSibling).toHaveTextContent('—');
  });
});

// datos-paciente-por-anio, tasks.md 7.1 / 7.3 (spec presupuesto-crud).
describe('PresupuestoForm — datos del año de la vigencia', () => {
  const hidro2027: Prestacion = { id: 'hidro-27', pacienteId: 'paciente-martina', nombre: 'Hidroterapia', activa: true, anio: 2027 };
  const kine2026: Prestacion = { id: 'kine-26', pacienteId: 'paciente-martina', nombre: 'Kinesiología', activa: true, anio: 2026 };

  it('presupuesto 2027 cargado en 2026: solo ofrece las prestaciones de 2027', async () => {
    const paciente: Paciente = { ...martinaSwiss, prestaciones: [kine2026, hidro2027] };
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[paciente]} obrasSociales={[swissMedical]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    fireEvent.change(screen.getByLabelText(/vigente desde/i), { target: { value: '2027-01-01' } });

    expect(screen.getByText('Hidroterapia')).toBeInTheDocument();
    expect(screen.queryByText('Kinesiología')).not.toBeInTheDocument();
  });

  it('obra social = la de la cobertura vigente en la fecha de vigencia (cambio de OS a mitad de año)', async () => {
    const paciente: Paciente = {
      ...martina,
      obraSocialId: 'osecac',
      coberturas: [
        { id: 'c1', obraSocialId: 'osecac', numeroAfiliado: 'A', fechaDesde: '2027-01-01', fechaHasta: '2027-07-31' },
        { id: 'c2', obraSocialId: 'swiss-medical', numeroAfiliado: 'B', fechaDesde: '2027-08-01' },
      ],
    };
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[paciente]} obrasSociales={[osecac, swissMedical]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    fireEvent.change(screen.getByLabelText(/vigente desde/i), { target: { value: '2027-08-01' } });

    expect(screen.getByText(swissMedical.nombre)).toBeInTheDocument();
  });

  it('sin cobertura vigente en esa fecha: bloquea con mensaje que remite a la ficha', async () => {
    const paciente: Paciente = {
      ...martina,
      coberturas: [{ id: 'c1', obraSocialId: 'osecac', numeroAfiliado: 'A', fechaDesde: '2027-01-01', fechaHasta: '2027-07-31' }],
    };
    render(<PresupuestoForm recorridoHabitualRepository={recorridoHabitualRepositoryStub} pacientes={[paciente]} obrasSociales={[osecac]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await elegirEnCombobox(screen.getByLabelText(/paciente/i), 'paciente-martina');
    fireEvent.change(screen.getByLabelText(/vigente desde/i), { target: { value: '2028-01-01' } });

    expect(screen.getByText(/no tiene obra social vigente/i)).toBeInTheDocument();
  });
});

// Bug de vault/anotaciones.md: el archivo del presupuesto se "subía" pero nunca llegaba al servidor.
describe('PresupuestoForm — archivo del presupuesto (subida real)', () => {
  const initialEdicion = { pacienteId: 'paciente-martina', obraSocialId: 'osecac', monto: 150_000, fechaEmision: '2026-06-01' };

  it('en edición, elegir un archivo lo sube al instante y muestra el nombre que devuelve el servidor', async () => {
    const user = userEvent.setup();
    const subirArchivo = vi.fn().mockResolvedValue({ nombre: 'informe.pdf', cargadoEn: '2026-06-01' });

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        initial={initialEdicion}
        subirArchivo={subirArchivo}
        quitarArchivo={vi.fn()}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const archivo = new File(['x'], 'informe.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText(/^archivo$/i), archivo);

    expect(subirArchivo).toHaveBeenCalledWith(archivo);
    expect(await screen.findByText(/informe\.pdf/i)).toBeInTheDocument();
  });

  it('"Quitar archivo" llama a quitarArchivo y deja de mostrar el nombre', async () => {
    const user = userEvent.setup();
    const quitarArchivo = vi.fn().mockResolvedValue(undefined);

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        initial={{ ...initialEdicion, archivo: { nombre: 'viejo.pdf', cargadoEn: '2026-06-01' } }}
        subirArchivo={vi.fn()}
        quitarArchivo={quitarArchivo}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByText(/viejo\.pdf/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /quitar archivo/i }));

    expect(quitarArchivo).toHaveBeenCalled();
    expect(screen.queryByText(/viejo\.pdf/i)).not.toBeInTheDocument();
  });

  it('en alta (sin presupuesto guardado) avisa que hay que guardar antes de adjuntar', async () => {
    const user = userEvent.setup();

    render(
      <PresupuestoForm
        recorridoHabitualRepository={recorridoHabitualRepositoryStub}
        pacientes={[martina]}
        obrasSociales={[osecac]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    await user.upload(screen.getByLabelText(/^archivo$/i), new File(['x'], 'informe.pdf', { type: 'application/pdf' }));

    expect(screen.getByText(/guardá el presupuesto antes de adjuntar/i)).toBeInTheDocument();
    expect(screen.queryByText(/informe\.pdf/i)).not.toBeInTheDocument();
  });
});

interface ContadorListadoProps {
  cantidad: number;
  singular: string;
  plural: string;
}

/** Total de registros del listado, junto al título ("25 pacientes"). */
export function ContadorListado({ cantidad, singular, plural }: ContadorListadoProps) {
  return (
    <span className="font-body text-[13px] text-muted">
      {cantidad.toLocaleString('es-AR')} {cantidad === 1 ? singular : plural}
    </span>
  );
}

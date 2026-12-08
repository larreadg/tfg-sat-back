/**
 * Derivacion SUGERIDA de una alerta (Fase 3, B3.4). Es una sugerencia: el
 * analista elige el organismo al pasar la alerta a DERIVADA y puede cambiarla.
 *
 * Tabla acordada en la reunion con las expertas (decision del 08/12/2026):
 *  - Malestar = Si en cualquier reporte → DIGESA (salud ambiental). Gana sobre la
 *    fuente: un caso con efecto en la salud va primero a la autoridad sanitaria.
 *  - ESSAP (red publica) → ERSSAN, el regulador y destinatario principal.
 *  - Aguateria privada → DIGESA.
 *  - Junta de saneamiento → SENASA.
 *  - Pozo, agua superficial, envasada o "no se" → ERSSAN por defecto.
 *
 * Se clava a la SIGLA del organismo y al CODIGO de la opcion, no a ids ni textos.
 * Es puro (sin Prisma) para poder testearlo.
 */

export const SIGLA_POR_DEFECTO = 'ERSSAN';
export const SIGLA_SALUD = 'DIGESA';

const SIGLA_POR_FUENTE: Readonly<Record<string, string>> = {
  ESSAP: 'ERSSAN',
  AGUATERIA_PRIVADA: 'DIGESA',
  JUNTA_SANEAMIENTO: 'SENASA',
};

/** Lo que importa de un reporte para sugerir: su fuente (P-01) y si hubo malestar (P-07). */
export interface ReporteParaDerivar {
  fuenteCodigo: string | null;
  malestar: boolean;
}

export interface Sugerencia {
  sigla: string;
  motivo: string;
}

export function siglaPorFuente(fuenteCodigo: string | null): string {
  return (fuenteCodigo && SIGLA_POR_FUENTE[fuenteCodigo]) || SIGLA_POR_DEFECTO;
}

/**
 * Sugerencia para un grupo de reportes (uno solo si la alerta nace de un reporte;
 * el grupo si nace de un punto critico). Sin malestar, gana la sigla que mas
 * reportes reunen; ante un empate, la del destinatario principal si esta entre las
 * empatadas, y si no la primera en orden alfabetico (para que sea determinista).
 */
export function sugerirDerivacion(reportes: readonly ReporteParaDerivar[]): Sugerencia {
  if (reportes.length === 0) {
    return { sigla: SIGLA_POR_DEFECTO, motivo: 'Sin reportes para analizar: destinatario principal.' };
  }

  const conMalestar = reportes.filter((r) => r.malestar).length;
  if (conMalestar > 0) {
    return {
      sigla: SIGLA_SALUD,
      motivo:
        conMalestar === 1 && reportes.length === 1
          ? 'El reporte indica malestar luego del contacto o consumo.'
          : `${conMalestar} de ${reportes.length} reportes indican malestar.`,
    };
  }

  const conteo = new Map<string, number>();
  for (const r of reportes) {
    const sigla = siglaPorFuente(r.fuenteCodigo);
    conteo.set(sigla, (conteo.get(sigla) ?? 0) + 1);
  }
  const maximo = Math.max(...conteo.values());
  const empatadas = [...conteo.entries()].filter(([, n]) => n === maximo).map(([s]) => s).sort();
  const sigla = empatadas.includes(SIGLA_POR_DEFECTO) ? SIGLA_POR_DEFECTO : empatadas[0];

  const motivo =
    reportes.length === 1
      ? motivoFuente(reportes[0].fuenteCodigo)
      : `${maximo} de ${reportes.length} reportes corresponden a ${sigla} por la fuente del agua.`;
  return { sigla, motivo };
}

function motivoFuente(fuenteCodigo: string | null): string {
  switch (fuenteCodigo) {
    case 'ESSAP':
      return 'El agua viene de la red publica (ESSAP).';
    case 'AGUATERIA_PRIVADA':
      return 'El agua viene de una aguateria privada.';
    case 'JUNTA_SANEAMIENTO':
      return 'El agua viene de una junta de saneamiento.';
    default:
      return 'La fuente no tiene un organismo especifico: destinatario principal.';
  }
}

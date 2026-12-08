import { prisma } from '../../config/prisma';
import { OPCIONES_NEUTRAS, RespuestaCodificada, tieneSenal } from '../agrupamiento';
import { CODIGO_PREGUNTA_FUENTE, TipoSistemaAgua, clasificarFuente } from '../fuente-agua';

/**
 * Carga de datos para las reglas puras de `shared/agrupamiento.ts`: por cada
 * reporte, su tipo de sistema (de `AGUA_FUENTE`) y si tiene alguna señal.
 */

/** Codigos de pregunta que hay que leer para clasificar un reporte. */
const PREGUNTAS_PARA_AGRUPAR: string[] = [CODIGO_PREGUNTA_FUENTE, ...Object.keys(OPCIONES_NEUTRAS)];

export interface ClasificacionAgrupamiento {
  tipoSistema: TipoSistemaAgua;
  conSenal: boolean;
}

export function tipoSistemaDe(respuestas: readonly RespuestaCodificada[]): TipoSistemaAgua {
  const fuente = respuestas.find((r) => r.preguntaCodigo === CODIGO_PREGUNTA_FUENTE);
  return clasificarFuente(fuente?.opcionCodigos[0] ?? null).tipoSistema;
}

export function clasificarParaAgrupar(respuestas: readonly RespuestaCodificada[]): ClasificacionAgrupamiento {
  return { tipoSistema: tipoSistemaDe(respuestas), conSenal: tieneSenal(respuestas) };
}

/**
 * Una sola consulta para todos los reportes: el grupo de un radio de 500 m en 7
 * dias son decenas de filas, no miles. Un reporte sin respuestas (no deberia
 * existir) queda DESCONOCIDO y sin señal.
 */
export async function clasificarReportes(
  reporteIds: readonly number[],
): Promise<Map<number, ClasificacionAgrupamiento>> {
  const resultado = new Map<number, ClasificacionAgrupamiento>();
  if (reporteIds.length === 0) {
    return resultado;
  }

  const respuestas = await prisma.respuesta.findMany({
    where: {
      reporteId: { in: [...reporteIds] },
      pregunta: { codigo: { in: PREGUNTAS_PARA_AGRUPAR } },
    },
    select: {
      reporteId: true,
      pregunta: { select: { codigo: true } },
      opciones: { select: { preguntaOpcion: { select: { codigo: true } } } },
    },
  });

  const porReporte = new Map<number, RespuestaCodificada[]>();
  for (const r of respuestas) {
    const lista = porReporte.get(r.reporteId) ?? [];
    lista.push({
      preguntaCodigo: r.pregunta.codigo,
      opcionCodigos: r.opciones.map((o) => o.preguntaOpcion.codigo),
    });
    porReporte.set(r.reporteId, lista);
  }

  for (const id of reporteIds) {
    resultado.set(id, clasificarParaAgrupar(porReporte.get(id) ?? []));
  }
  return resultado;
}

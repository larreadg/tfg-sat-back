/**
 * Clasificacion de la fuente del agua (pregunta `AGUA_FUENTE`, P-01) segun la
 * escalera de servicio del JMP (OMS/UNICEF, ODS 6.1.1), mas el tipo de sistema
 * que la abastece. Plan de comentarios de expertas, B1.5.
 *
 * Vive en el back y no en el front a proposito: la usan el detalle de reporte, el
 * analisis y (Fase 2) el agrupamiento de puntos criticos, y tiene que decir lo
 * mismo en los tres. El front la recibe ya resuelta en el DTO.
 *
 * Se clava al CODIGO de opcion, no al texto: el texto cambia entre versiones de
 * la encuesta ("Pozo propio" podria pasar a "Pozo propio (perforado)"), el codigo no.
 */

/**
 * Categoria JMP de la fuente.
 *  - `MEJORADA`: por diseño protegida de la contaminacion exterior (red, pozo perforado...).
 *  - `NO_MEJORADA`: sin esa proteccion; incluye el agua superficial, el peldaño mas bajo.
 *  - `ENVASADA`: agua embotellada o de bidon. El JMP la cuenta como mejorada, pero
 *    se separa porque un reclamo sobre ella no habla de la red.
 *  - `DESCONOCIDA`: no se puede decir con lo que se pregunto.
 */
export type CategoriaJmp = 'MEJORADA' | 'NO_MEJORADA' | 'ENVASADA' | 'DESCONOCIDA';

/**
 * Que sistema abastece la fuente. Es lo que importa para agrupar: dos reportes de
 * la misma red pueden compartir causa; uno de pozo y otro de la red, no.
 */
export type TipoSistemaAgua = 'RED' | 'POZO' | 'SUPERFICIAL' | 'ENVASADA' | 'DESCONOCIDO';

export interface ClasificacionFuente {
  categoriaJmp: CategoriaJmp;
  tipoSistema: TipoSistemaAgua;
}

/** Codigo de la pregunta de fuente en el cuestionario. */
export const CODIGO_PREGUNTA_FUENTE = 'AGUA_FUENTE';

const CLASIFICACION_POR_OPCION: Record<string, ClasificacionFuente> = {
  ESSAP: { categoriaJmp: 'MEJORADA', tipoSistema: 'RED' },
  JUNTA_SANEAMIENTO: { categoriaJmp: 'MEJORADA', tipoSistema: 'RED' },
  // Red por cañeria de un prestador privado: mejorada para el JMP (agua por red).
  AGUATERIA_PRIVADA: { categoriaJmp: 'MEJORADA', tipoSistema: 'RED' },
  // DESCONOCIDA y no MEJORADA: el JMP distingue pozo perforado o excavado protegido
  // (mejorada) de excavado sin proteger (no mejorada), y el cuestionario no
  // pregunta cual es (D7 del plan: no se separa).
  POZO_PROPIO: { categoriaJmp: 'DESCONOCIDA', tipoSistema: 'POZO' },
  SUPERFICIAL: { categoriaJmp: 'NO_MEJORADA', tipoSistema: 'SUPERFICIAL' },
  EMBOTELLADA: { categoriaJmp: 'ENVASADA', tipoSistema: 'ENVASADA' },
  NO_SABE: { categoriaJmp: 'DESCONOCIDA', tipoSistema: 'DESCONOCIDO' },
};

const SIN_CLASIFICAR: ClasificacionFuente = { categoriaJmp: 'DESCONOCIDA', tipoSistema: 'DESCONOCIDO' };

/** Etiquetas para mostrar. Mismo motivo que la clasificacion: una sola fuente de verdad. */
export const ETIQUETA_CATEGORIA_JMP: Record<CategoriaJmp, string> = {
  MEJORADA: 'Fuente mejorada',
  NO_MEJORADA: 'Fuente no mejorada',
  ENVASADA: 'Agua envasada',
  DESCONOCIDA: 'Sin clasificar',
};

export const ETIQUETA_TIPO_SISTEMA: Record<TipoSistemaAgua, string> = {
  RED: 'Red de distribución',
  POZO: 'Pozo',
  SUPERFICIAL: 'Agua superficial',
  ENVASADA: 'Envasada',
  DESCONOCIDO: 'Desconocido',
};

/**
 * Clasifica por el codigo de la opcion elegida en `AGUA_FUENTE`. Un codigo que el
 * catalogo no conoce (una opcion nueva cargada desde el panel) cae en
 * DESCONOCIDA/DESCONOCIDO en vez de fallar: el reporte se sigue mostrando, y el
 * hueco se nota en el detalle.
 */
export function clasificarFuente(opcionCodigo: string | null | undefined): ClasificacionFuente {
  if (!opcionCodigo) {
    return SIN_CLASIFICAR;
  }
  return CLASIFICACION_POR_OPCION[opcionCodigo] ?? SIN_CLASIFICAR;
}

/** Codigos de opcion que el catalogo clasifica. Lo usa el test que lo cruza con el seed. */
export const OPCIONES_FUENTE_CLASIFICADAS = Object.keys(CLASIFICACION_POR_OPCION);

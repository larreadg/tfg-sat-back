import type { CategoriaProbable, CoherenciaFotos } from '@prisma/client';
export interface EvaluacionIaFotoResultado {
  indice: number;
  descripcion: string;
  riesgoFoto: number;
}

export interface EvaluacionIaResultado {
  riesgo: number;
  resumen: string;
  justificacion: string;
  recomendacion: string;
  coherenciaFotos: CoherenciaFotos;
  categoriaProbable: CategoriaProbable;
  fotos: EvaluacionIaFotoResultado[];
}

export interface FotoParaEvaluar {
  respuestaArchivoId: number;
  url: string;
  orden: number;
}

import type { PreguntaReferencia } from './evaluaciones.prompt';

export interface RespuestaParaEvaluar {
  preguntaCodigo: string | null;
  preguntaTexto: string;
  opciones: { codigo: string | null; texto: string }[];
}

export interface ReporteParaEvaluar {
  evaluacionId: number;
  reporteId: number;
  /**
   * Identificador que se le dio al ciudadano. Es como la auditoria nombra al
   * reporte: no es PII (a diferencia del telefono) y es lo que permite cruzar la
   * bitacora con el reclamo de una persona.
   */
  codigoPublico: string;
  canal: string;
  latitud: number;
  longitud: number;
  fechaCreacion: Date;
  /** Preguntas y opciones de la version de encuesta que respondio el reporte. */
  cuestionario: PreguntaReferencia[];
  respuestas: RespuestaParaEvaluar[];
  fotos: FotoParaEvaluar[];
}

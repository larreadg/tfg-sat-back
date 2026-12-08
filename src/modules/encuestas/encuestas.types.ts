import { TipoPregunta } from '@prisma/client';

export interface PreguntaOpcionDTO {
  id: number;
  texto: string;
  /** Identidad estable de la opcion (`NORMAL`, `OLOR_CLOACA`...). */
  codigo: string | null;
  orden: number;
}

export interface PreguntaDTO {
  id: number;
  texto: string;
  /**
   * Identidad estable de la pregunta (`AGUA_COLOR`...). La web y el bot la usan
   * para ubicar el mensaje de seguridad antes de las preguntas sensoriales, sin
   * depender del orden ni del texto.
   */
  codigo: string | null;
  /** Aclaracion corta para mostrar debajo de la pregunta, o `null`. */
  ayuda: string | null;
  tipo: TipoPregunta;
  orden: number;
  opciones: PreguntaOpcionDTO[];
}

export interface EncuestaConPreguntasDTO {
  id: number;
  /** Version del cuestionario que se esta respondiendo. */
  version: number;
  nombre: string;
  descripcion: string | null;
  /**
   * Fotos que exige esta version. `fotosMin >= 1`: el wizard y el bot tienen
   * que pedirlas si o si, y el back rechaza el envio que no las traiga.
   */
  fotosMin: number;
  fotosMax: number;
  preguntas: PreguntaDTO[];
}

import type { CategoriaJmp, TipoSistemaAgua } from '../../shared/fuente-agua';
import { Canal } from '@prisma/client';

/**
 * Ubicacion legible resuelta por geocodificacion inversa. Todos los campos son
 * opcionales: el proveedor puede no tener mapeado el barrio o la calle.
 */
export interface ReporteUbicacionDTO {
  pais: string | null;
  departamento: string | null;
  distrito: string | null;
  barrio: string | null;
  calle: string | null;
  direccion: string | null;
}

export interface ReporteFotoPreviewDTO {
  id: number;
  url: string;
}

export interface ReporteListItemDTO {
  id: number;
  codigoPublico: string;
  canal: Canal;
  fecha: Date;
  latitud: number;
  longitud: number;
  /** null mientras la geocodificacion no corrio o no resolvio. */
  ubicacion: ReporteUbicacionDTO | null;
  nivelPreliminar: number | null;
  criticidad: number | null;
  estadoAnalisis: string;
  riesgoScore: number | null;
  tieneFotos: boolean;
  /** Fotos del reporte para el preview de la grilla (orden de carga). */
  fotos: ReporteFotoPreviewDTO[];
  /** PII: solo si el solicitante tiene `usuario_ciudadano.ver`. */
  telefono?: string;
}

export interface ReporteListadoDTO {
  items: ReporteListItemDTO[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ReporteRespuestaDTO {
  preguntaId: number;
  /** Identidad estable de la pregunta (`AGUA_OLOR`...), o null en preguntas sin codigo. */
  preguntaCodigo: string | null;
  pregunta: string;
  tipo: string;
  opciones: string[];
  /** Codigos de las opciones elegidas, en el mismo orden que `opciones`. */
  opcionCodigos: (string | null)[];
}

/** Fuente del agua clasificada (ver `shared/fuente-agua.ts`). */
export interface ReporteFuenteDTO {
  /** Codigo de la opcion elegida en AGUA_FUENTE. */
  opcionCodigo: string | null;
  categoriaJmp: CategoriaJmp;
  categoriaEtiqueta: string;
  tipoSistema: TipoSistemaAgua;
  tipoSistemaEtiqueta: string;
}

export interface ReporteFotoDTO {
  id: number;
  url: string;
  orden: number;
  descripcionIa: string | null;
  riesgoFoto: number | null;
}

export interface ReporteEvaluacionDTO {
  estado: string;
  riesgoScore: number | null;
  resumen: string | null;
  justificacion: string | null;
  recomendacion: string | null;
  modelo: string | null;
  promptVersion: number;
  intentos: number;
  errorMensaje: string | null;
}

export interface ReporteDesgloseDTO {
  f1: number | null;
  f2: number | null;
  f3: number | null;
  f4: number | null;
  f5: number | null;
  bonusVulnerabilidad: number;
  configId: number;
}

export interface ReporteDetalleDTO {
  id: number;
  codigoPublico: string;
  canal: Canal;
  fecha: Date;
  latitud: number;
  longitud: number;
  /** null mientras la geocodificacion no corrio o no resolvio. */
  ubicacion: ReporteUbicacionDTO | null;
  descripcion: string | null;
  nivelPreliminar: number | null;
  criticidad: number | null;
  telefono?: string; // solo si el solicitante puede ver PII del ciudadano
  respuestas: ReporteRespuestaDTO[];
  /** null si el reporte no respondio la pregunta de fuente. */
  fuente: ReporteFuenteDTO | null;
  /** Version del cuestionario con la que se respondio. */
  encuestaVersion: number;
  /**
   * Preguntas de la encuesta ACTIVA que este reporte no tiene porque se respondio
   * con una version anterior (por ejemplo olor y servicio en un reporte v1). Asi el
   * panel muestra "sin dato" en vez de dar a entender que se respondio "no".
   */
  preguntasSinDato: string[];
  fotos: ReporteFotoDTO[];
  evaluacion: ReporteEvaluacionDTO | null;
  desglose: ReporteDesgloseDTO | null;
}

import { SeccionAnexoCalidad, TipoParametroCalidad } from '@prisma/client';
import { AutorDTO } from '../alertas/alertas.seguimiento.types';

export interface ParametroCalidadDTO {
  id: number;
  codigo: string;
  nombre: string;
  seccion: SeccionAnexoCalidad;
  grupo: string;
  tipo: TipoParametroCalidad;
  unidad: string | null;
  limiteMin: number | null;
  limiteMax: number | null;
  limiteTexto: string;
  recomendadoTexto: string;
  frecuencia: string;
  observacion: string | null;
  cualitativo: boolean;
  admiteResultado: boolean;
}

/** Catalogo completo con la cita de la norma (una sola, comun a todas las filas). */
export interface CatalogoParametrosDTO {
  norma: string;
  items: ParametroCalidadDTO[];
}

export interface ResultadoParametroDTO {
  parametroId: number;
  codigo: string;
  nombre: string;
  grupo: string;
  unidad: string | null;
  limiteTexto: string;
  valor: number | null;
  aceptable: boolean | null;
  /** Derivado contra el catalogo; null = no evaluable. */
  cumple: boolean | null;
}

export interface MuestraLaboratorioDTO {
  id: number;
  alertaId: number;
  /** 'YYYY-MM-DD'. */
  fechaMuestra: string;
  puntoMuestreo: string;
  laboratorio: string;
  observacion: string | null;
  resultados: ResultadoParametroDTO[];
  fueraDeNorma: number;
  cargadaPor: AutorDTO;
  fechaCreacion: Date;
}

export interface ResumenLaboratorioDTO {
  muestras: number;
  fueraDeNorma: number;
  /** Nombres de los parametros fuera de norma, sin repetir. */
  parametrosFueraDeNorma: string[];
  /** B5.3: lo que el dialogo de cierre preselecciona. Decide el analista. */
  sugerenciaResultado: 'CONFIRMADO_LABORATORIO' | null;
}

export interface MuestrasAlertaDTO {
  items: MuestraLaboratorioDTO[];
  resumen: ResumenLaboratorioDTO;
}

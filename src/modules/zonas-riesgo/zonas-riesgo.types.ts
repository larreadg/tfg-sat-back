import type { CriticidadZona, OrigenZonaRiesgo } from '@prisma/client';
import type { Vertice } from '../../shared/utils/poligono';

/** Lo que el panel ve de una zona. El `poligono` ya viene parseado. */
export interface ZonaRiesgoDTO {
  id: number;
  nombre: string;
  descripcion: string | null;
  criticidad: CriticidadZona;
  /** De donde sale la zona (B2.6). */
  origen: OrigenZonaRiesgo;
  origenDetalle: string;
  poligono: Vertice[];
  activo: boolean;
  /** Puntaje que esta zona le aporta a F5 si el reporte cae adentro. */
  puntajeF5: number;
  fechaCreacion: string;
  fechaActualizacion: string;
}

/**
 * La malla de riesgo base, lista para pintar. Las celdas viajan tal cual estan
 * guardadas (zlib + base64, ver `malla-riesgo.formato.ts`): son ~25 KB, y el front
 * las colorea con la misma paleta que las zonas dibujadas.
 */
export interface MallaRiesgoDTO {
  nombre: string;
  fuente: string;
  generada: string;
  resolucionMetros: number;
  limites: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  ancho: number;
  alto: number;
  /** Fila por fila desde el norte, filas espaciadas en Web Mercator. 0 = sin dato, 1..5 = `tramos[i - 1]`. */
  celdas: string;
  tramos: { desde: number; hasta: number; criticidad: CriticidadZona; puntajeF5: number }[];
}

/** Lo minimo que el motor de criticidad necesita para evaluar F5. */
export interface ZonaParaF5 {
  id: number;
  criticidad: CriticidadZona;
  poligono: Vertice[];
  bboxMinLat: number;
  bboxMaxLat: number;
  bboxMinLng: number;
  bboxMaxLng: number;
}

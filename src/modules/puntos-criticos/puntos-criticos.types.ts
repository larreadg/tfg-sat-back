import { EstadoPuntoCritico, TipoSistemaAgua } from '@prisma/client';

export interface PuntoCriticoListItemDTO {
  id: number;
  latitudCentro: number;
  longitudCentro: number;
  radioMetros: number;
  cantidadReportes: number;
  /** Ciudadanos distintos del grupo (0 en los puntos anteriores a B2.1 que no se volvieron a tocar). */
  cantidadCiudadanos: number;
  /** null: se formo sin agrupar por sistema, o antes de B2.2. */
  tipoSistema: TipoSistemaAgua | null;
  nivel: number;
  estado: EstadoPuntoCritico;
  ventanaInicio: Date;
  ventanaFin: Date;
  fechaCreacion: Date;
  fechaActualizacion: Date;
}

export interface PuntosCriticosListadoDTO {
  items: PuntoCriticoListItemDTO[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Fila cruda del grupo de reportes cercanos (consulta Haversine). */
export interface ReporteEnGrupo {
  id: number;
  latitud: number;
  longitud: number;
  nivel: number | null;
  fecha: Date;
  ciudadanoId: number;
}

/** Fila cruda del punto critico ACTIVO mas cercano (consulta Haversine). */
export interface PuntoCercano {
  id: number;
  nivel: number;
  cantidad: number;
  ciudadanos: number;
  lat: number;
  lng: number;
  inicio: Date;
  fin: Date;
}

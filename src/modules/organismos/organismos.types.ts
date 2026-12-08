export interface OrganismoDTO {
  id: number;
  nombre: string;
  sigla: string;
  descripcion: string | null;
  correoContacto: string | null;
  activo: boolean;
  /** Usuarios del panel que pertenecen al organismo. */
  cantidadUsuarios: number;
  /** Alertas derivadas a este organismo (cualquier estado). */
  cantidadAlertas: number;
  fechaCreacion: Date;
  fechaActualizacion: Date;
}

/** Version corta para listas y etiquetas (alerta, usuario). */
export interface OrganismoResumenDTO {
  id: number;
  nombre: string;
  sigla: string;
}

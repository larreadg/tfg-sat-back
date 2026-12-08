import { Prisma } from '@prisma/client';

/**
 * Autor de la version. Se muestra en el historial del panel para saber quien
 * cambio los parametros del motor (auditoria ERS §4.1).
 */
export const INCLUDE_AUTOR = {
  usuarioCreacion: {
    select: {
      id: true,
      correoElectronico: true,
      persona: { select: { nombres: true, apellidos: true } },
    },
  },
} as const;

export type ConfiguracionConAutor = Prisma.ConfiguracionCriticidadGetPayload<{
  include: typeof INCLUDE_AUTOR;
}>;

export interface AutorDTO {
  id: number;
  nombreCompleto: string;
  correoElectronico: string;
}

export interface ConfiguracionDTO {
  id: number;
  version: number;
  pesos: Prisma.JsonValue;
  puntajes: Prisma.JsonValue;
  umbralesNivel: Prisma.JsonValue;
  radioMetros: number;
  ventanaDias: number;
  minReportes: number;
  agruparPorSistema: boolean;
  picoFactor: number;
  picoMinReportes: number;
  limitesAntiabuso: Prisma.JsonValue;
  bonusVulnerable: number;
  activa: boolean;
  autor: AutorDTO | null;
  fechaCreacion: Date;
}

export interface ListarVersionesParams {
  page?: number;
  limit?: number;
}

export interface ResultadoPaginado<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/**
 * Estado operativo del sistema para el tab "Sistema" del panel: SOLO LECTURA y
 * SOLO datos derivados de `config/env.ts` + DB.
 *
 * ⚠️ Nunca sumar aca `openaiApiKey`, `telegramBotToken`, `telegramWebhookSecret`,
 * `jwtSecret`, `jwtRefreshSecret`, `jwtCiudadanoSecret`, `turnstileSecret` ni
 * `databaseUrl`, tampoco enmascarados. Por eso este DTO enumera campos uno por
 * uno en vez de serializar el objeto `env`: agregar una variable de entorno
 * nueva no la filtra sola.
 */
export interface EstadoSistemaDTO {
  entorno: string;
  version: string;
  canales: {
    web: boolean;
    telegram: boolean;
    whatsapp: boolean;
  };
  /** Canal de salida por correo (Resend). Solo si esta disponible, nunca la API key. */
  correo: {
    habilitado: boolean;
  };
  ia: {
    modelo: string;
    cronExpr: string;
    batchSize: number;
    maxIntentos: number;
  };
  encuestaActiva: {
    id: number;
    version: number;
    nombre: string;
    fotosMin: number;
    fotosMax: number;
  } | null;
  configuracionActiva: {
    id: number;
    version: number;
  } | null;
}

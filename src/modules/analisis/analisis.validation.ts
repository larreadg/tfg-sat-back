import { z } from 'zod';

/** Dias por defecto del periodo cuando no se manda rango. */
export const DIAS_POR_DEFECTO = 30;

/**
 * Periodo maximo. Fuentes y malestar cargan los reportes del periodo en memoria
 * para clasificarlos: sin tope, `desde=2000-01-01` es un volcado de la base.
 * Dos años alcanzan para cualquier comparacion interanual.
 */
export const DIAS_MAXIMOS = 731;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Periodo del resumen. Todo opcional: sin rango, se toman los ultimos
 * `DIAS_POR_DEFECTO` dias. El orden (desde <= hasta) se valida aca para que el
 * servicio no tenga que defenderse de un rango invertido.
 */
export const resumenQuerySchema = z
  .object({
    desde: z.coerce.date().optional(),
    hasta: z.coerce.date().optional(),
  })
  .refine((datos) => !datos.desde || !datos.hasta || datos.desde <= datos.hasta, {
    message: 'El inicio del periodo no puede ser posterior al fin.',
    path: ['desde'],
  })
  .refine(
    // Sin `hasta`, el fin es ahora (mismo criterio que `resolverPeriodo`).
    (datos) => !datos.desde || (datos.hasta ?? new Date()).getTime() - datos.desde.getTime() <= DIAS_MAXIMOS * MS_POR_DIA,
    { message: 'El período no puede superar los dos años.', path: ['desde'] },
  );

export type ResumenQuery = z.infer<typeof resumenQuerySchema>;

/** Recurrencia por zona (B4.2): cuantos meses hacia atras se miran. */
export const recurrenciaQuerySchema = z.object({
  meses: z.coerce.number().int().min(1).max(36).default(12),
});

export type RecurrenciaQuery = z.infer<typeof recurrenciaQuerySchema>;

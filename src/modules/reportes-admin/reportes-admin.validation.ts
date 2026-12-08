import { z } from 'zod';
import { Canal, EstadoEvaluacionIa } from '@prisma/client';

/**
 * Filtros del listado admin de reportes (ERS §8). Todo opcional; `page`/`pageSize`
 * con defaults. `bbox` = "minLng,minLat,maxLng,maxLat" (orden GeoJSON).
 */
export const listarReportesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
  canal: z.nativeEnum(Canal).optional(),
  estado: z.nativeEnum(EstadoEvaluacionIa).optional(),
  // Coincidencia parcial contra el telefono del ciudadano. Es PII: el service
  // solo lo aplica si el solicitante tiene `usuario_ciudadano.ver`.
  telefono: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((valor) => valor || undefined),
  nivel: z.coerce.number().int().min(0).max(3).optional(),
  bbox: z
    .string()
    .optional()
    .transform((valor, ctx) => {
      if (!valor) {
        return undefined;
      }
      const partes = valor.split(',').map((n) => Number(n.trim()));
      if (partes.length !== 4 || partes.some((n) => Number.isNaN(n))) {
        ctx.addIssue({ code: 'custom', message: 'bbox debe ser "minLng,minLat,maxLng,maxLat".' });
        return z.NEVER;
      }
      const [minLng, minLat, maxLng, maxLat] = partes;
      return { minLng, minLat, maxLng, maxLat };
    }),
});

/**
 * Exportacion anonimizada (B4.6). Solo el rango de fechas: los demas filtros del
 * listado (telefono, bbox) no tienen sentido para un volcado de analisis. Sin
 * rango, los ultimos 30 dias (igual que el panel de analisis).
 */
export const exportarReportesQuerySchema = z
  .object({
    desde: z.coerce.date().optional(),
    hasta: z.coerce.date().optional(),
  })
  .refine((q) => !q.desde || !q.hasta || q.desde <= q.hasta, {
    message: '`desde` no puede ser posterior a `hasta`.',
    path: ['desde'],
  });

export const reporteIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type ListarReportesQuery = z.infer<typeof listarReportesQuerySchema>;
export type ExportarReportesQuery = z.infer<typeof exportarReportesQuerySchema>;
export type ReporteIdParam = z.infer<typeof reporteIdParamSchema>;

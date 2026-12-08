import { z } from 'zod';

export const alertaIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const muestraIdParamSchema = z.object({
  muestraId: z.coerce.number().int().positive(),
});

const resultadoSchema = z
  .object({
    parametroId: z.coerce.number().int().positive(),
    // Concentraciones, conteos y pH: nunca negativos.
    valor: z.number().finite().min(0).max(1_000_000).nullable().optional(),
    aceptable: z.boolean().nullable().optional(),
  })
  .refine((r) => (r.valor != null) !== (r.aceptable != null), {
    message: 'Cada resultado lleva un valor numerico o "aceptable", no los dos ni ninguno.',
  });

export const crearMuestraBodySchema = z.object({
  fechaMuestra: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato YYYY-MM-DD')
    .refine((valor) => !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)), 'La fecha no existe.'),
  puntoMuestreo: z.string().trim().min(1, 'Indica donde se tomo la muestra.').max(200),
  laboratorio: z.string().trim().min(1, 'Indica el laboratorio.').max(200),
  observacion: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((valor) => valor || undefined),
  resultados: z
    .array(resultadoSchema)
    .min(1, 'Carga al menos un resultado.')
    .max(50)
    .refine((items) => new Set(items.map((r) => r.parametroId)).size === items.length, {
      message: 'Un parametro aparece dos veces en la misma muestra.',
    }),
});

export type AlertaIdParam = z.infer<typeof alertaIdParamSchema>;
export type MuestraIdParam = z.infer<typeof muestraIdParamSchema>;
export type CrearMuestraBody = z.infer<typeof crearMuestraBodySchema>;

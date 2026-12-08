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
    // Concentraciones, conteos y pH: nunca negativos. Hasta 4 decimales, los de
    // la columna (`Decimal(12, 4)`): con mas, Postgres redondea sin avisar y se
    // guardaria otro numero que el informado (0,00004 quedaba en 0).
    valor: z
      .number()
      .finite()
      .min(0)
      .max(1_000_000)
      // El JSON llega con la representacion mas corta del numero: `0.1234` -> "0.1234".
      .refine((n) => /^\d+(\.\d{1,4})?$/.test(String(n)), 'El valor admite hasta 4 decimales.')
      .nullable()
      .optional(),
    aceptable: z.boolean().nullable().optional(),
  })
  .refine((r) => (r.valor != null) !== (r.aceptable != null), {
    message: 'Cada resultado lleva un valor numerico o "aceptable", no los dos ni ninguno.',
  });

export const crearMuestraBodySchema = z.object({
  fechaMuestra: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato YYYY-MM-DD')
    .refine((valor) => !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)), 'La fecha no existe.')
    // Control de tipeo: el sistema no tiene muestras de antes de 2000. La fecha
    // futura se rechaza en el servicio, contra el dia de hoy en Paraguay.
    .refine((valor) => valor >= '2000-01-01', 'La fecha de la muestra es anterior al 2000.'),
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

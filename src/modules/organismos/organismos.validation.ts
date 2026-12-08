import { z } from 'zod';

const correoContactoSchema = z
  .string()
  .trim()
  .max(200)
  .email('El correo de contacto no es valido.')
  .nullish()
  .or(z.literal('').transform(() => null));

export const crearOrganismoSchema = z.object({
  nombre: z.string().trim().min(1, 'Indica el nombre del organismo.').max(150),
  // La sigla es la clave estable del catalogo de derivacion: se normaliza a mayusculas.
  sigla: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, 'La sigla solo admite letras, numeros, guion y guion bajo.')
    .transform((valor) => valor.toUpperCase()),
  descripcion: z.string().trim().max(500).nullish(),
  correoContacto: correoContactoSchema,
  activo: z.boolean().optional(),
});

export const actualizarOrganismoSchema = crearOrganismoSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'No hay nada para actualizar.' });

export const organismoIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const listarOrganismosQuerySchema = z.object({
  activo: z
    .enum(['true', 'false'])
    .optional()
    .transform((valor) => (valor === undefined ? undefined : valor === 'true')),
});

export type CrearOrganismoBody = z.infer<typeof crearOrganismoSchema>;
export type ActualizarOrganismoBody = z.infer<typeof actualizarOrganismoSchema>;
export type ListarOrganismosQuery = z.infer<typeof listarOrganismosQuerySchema>;

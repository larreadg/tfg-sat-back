import { z } from 'zod';
import { distanciaHaversineMetros } from '../../shared/utils/geo';

/**
 * Cuanto puede moverse el pin respecto del GPS (F2.3). Alcanza para corregir la
 * imprecision del GPS en interiores o marcar la canilla de la esquina; no para
 * reportar desde otro barrio. El front usa el mismo valor.
 */
export const MAX_CORRECCION_PIN_METROS = 500;

const respuestaItemSchema = z.object({
  preguntaId: z.number().int().positive(),
  preguntaOpcionIds: z.array(z.number().int().positive()).optional(),
});

/**
 * El reporte llega como `multipart/form-data` (multer): las fotos van en
 * `req.files` y el resto en campos de texto. `respuestas` viaja como un string
 * JSON que aca se parsea y valida; `latitud`/`longitud` se coaccionan a numero.
 */
export const guardarRespuestasSchema = z
  .object({
  encuestaId: z.coerce.number().int().positive().optional(),
  // Token de Cloudflare Turnstile (RF-29): el envio del reporte tambien pasa
  // por el gate anti-bot, no solo la validacion del telefono.
  turnstileToken: z.string().trim().min(1),
  latitud: z.coerce.number().min(-90).max(90),
  longitud: z.coerce.number().min(-180).max(180),
  // Posicion original del GPS: solo viaja si el ciudadano corrigio el pin.
  latitudGps: z.coerce.number().min(-90).max(90).optional(),
  longitudGps: z.coerce.number().min(-180).max(180).optional(),
  descripcion: z.string().trim().max(1000).optional(),
  respuestas: z
    .string()
    .transform((valor, ctx) => {
      try {
        return JSON.parse(valor) as unknown;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'El campo "respuestas" no es un JSON valido.' });
        return z.NEVER;
      }
    })
    .pipe(z.array(respuestaItemSchema)),
  })
  .superRefine((body, ctx) => {
    const { latitudGps, longitudGps } = body;
    if ((latitudGps === undefined) !== (longitudGps === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitudGps'],
        message: 'La posicion del GPS lleva latitud y longitud.',
      });
      return;
    }
    if (latitudGps === undefined || longitudGps === undefined) {
      return;
    }
    const distancia = distanciaHaversineMetros(latitudGps, longitudGps, body.latitud, body.longitud);
    if (distancia > MAX_CORRECCION_PIN_METROS) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitud'],
        message: `El pin puede moverse hasta ${MAX_CORRECCION_PIN_METROS} m de tu ubicacion.`,
      });
    }
  });

export type GuardarRespuestasBody = z.infer<typeof guardarRespuestasSchema>;

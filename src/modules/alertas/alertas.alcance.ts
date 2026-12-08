import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/prisma';
import { asegurarAlcanceAlerta } from './alertas.service';

/**
 * Barrera de B3.6: un usuario que pertenece a un organismo solo opera las alertas
 * derivadas a ese organismo (detalle, estado y todo el seguimiento). Va DESPUES de
 * `requireAuth`/`requirePermiso`/`validate` en cada ruta que nombra una alerta, o
 * un hijo suyo (adjunto, tarea, muestra de laboratorio) por su propio id.
 *
 * Si el hijo no existe deja pasar: el controller ya responde 404 por su cuenta.
 */
function alcance(resolverAlertaId: (req: Request) => Promise<number | null>) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const alertaId = await resolverAlertaId(req);
      if (alertaId !== null) {
        await asegurarAlcanceAlerta(alertaId, req.usuario!.usuarioId);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Rutas `/admin/alertas/:id/...`. */
// En las subidas corre ANTES de `validate` (para no recibir el archivo): un id
// que no es numero se deja pasar y lo rechaza `validate` con su 400.
export const alcanceAlerta = alcance(async (req) => {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
});

/** Rutas `/admin/adjuntos-alerta/:adjuntoId/...`. */
export const alcanceAdjunto = alcance(async (req) => {
  const adjunto = await prisma.adjuntoAlerta.findUnique({
    where: { id: Number(req.params.adjuntoId) },
    select: { alertaId: true },
  });
  return adjunto?.alertaId ?? null;
});

/** Rutas `/admin/muestras-laboratorio/:muestraId` (Fase 5). */
export const alcanceMuestra = alcance(async (req) => {
  const muestra = await prisma.muestraLaboratorio.findUnique({
    where: { id: Number(req.params.muestraId) },
    select: { alertaId: true },
  });
  return muestra?.alertaId ?? null;
});

/** Rutas `/admin/tareas-alerta/:tareaId`. */
export const alcanceTarea = alcance(async (req) => {
  const tarea = await prisma.tareaAlerta.findUnique({
    where: { id: Number(req.params.tareaId) },
    select: { alertaId: true },
  });
  return tarea?.alertaId ?? null;
});

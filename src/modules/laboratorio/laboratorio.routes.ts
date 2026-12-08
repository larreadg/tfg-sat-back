import { Router } from 'express';
import * as laboratorioController from './laboratorio.controller';
import { requireAuth } from '../auth/auth.middleware';
import { requirePermiso } from '../../shared/middlewares/require-permiso';
import { validate } from '../../shared/middlewares/validate';
import { PERMISOS } from '../../shared/permissions';
import { alcanceAlerta, alcanceMuestra } from '../alertas/alertas.alcance';
import { alertaIdParamSchema, crearMuestraBodySchema, muestraIdParamSchema } from './laboratorio.validation';

/**
 * Montado en `/admin/parametros-calidad`. Catalogo FIJO del Anexo III: solo
 * lectura, no hay POST/PUT/DELETE (es normativa citada, no configuracion).
 */
export const parametrosCalidadRouter = Router();

parametrosCalidadRouter.get(
  '/',
  requireAuth,
  requirePermiso(PERMISOS.MUESTRAS_LABORATORIO_VER),
  laboratorioController.listarParametros,
);

/**
 * Montado en `/admin/alertas/:id/muestras-laboratorio`. `mergeParams` para leer
 * el `:id` de la alerta del punto de montaje. Toda ruta pasa por
 * `alcanceAlerta`: un organismo solo carga y ve muestras de SUS alertas.
 */
export const muestrasDeAlertaRouter = Router({ mergeParams: true });

muestrasDeAlertaRouter.get(
  '/',
  requireAuth,
  requirePermiso(PERMISOS.MUESTRAS_LABORATORIO_VER),
  validate({ params: alertaIdParamSchema }),
  alcanceAlerta,
  laboratorioController.listarMuestras,
);

muestrasDeAlertaRouter.post(
  '/',
  requireAuth,
  requirePermiso(PERMISOS.MUESTRAS_LABORATORIO_CREAR),
  validate({ params: alertaIdParamSchema, body: crearMuestraBodySchema }),
  alcanceAlerta,
  laboratorioController.crearMuestra,
);

/** Montado en `/admin/muestras-laboratorio`: la muestra por su propio id. */
export const muestrasLaboratorioRouter = Router();

muestrasLaboratorioRouter.delete(
  '/:muestraId',
  requireAuth,
  requirePermiso(PERMISOS.MUESTRAS_LABORATORIO_ELIMINAR),
  validate({ params: muestraIdParamSchema }),
  alcanceMuestra,
  laboratorioController.eliminarMuestra,
);

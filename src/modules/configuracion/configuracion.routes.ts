import { Router } from 'express';
import * as configuracionController from './configuracion.controller';
import { requireAuth } from '../auth/auth.middleware';
import { requirePermiso } from '../../shared/middlewares/require-permiso';
import { validate } from '../../shared/middlewares/validate';
import { PERMISOS } from '../../shared/permissions';
import {
  actualizarConfiguracionSchema,
  versionIdParamSchema,
  versionesQuerySchema,
} from './configuracion.validation';

const router = Router();

router.get('/', requireAuth, requirePermiso(PERMISOS.CONFIGURACION_VER), configuracionController.obtener);

router.put(
  '/',
  requireAuth,
  requirePermiso(PERMISOS.CONFIGURACION_EDITAR),
  validate({ body: actualizarConfiguracionSchema }),
  configuracionController.actualizar,
);

// Historial de versiones (solo lectura). El panel usa una version vieja como
// plantilla para crear la siguiente; no existe endpoint para reactivarla, porque
// `DesgloseFactores.configId` asume que el historial avanza siempre hacia adelante.
router.get(
  '/versiones',
  requireAuth,
  requirePermiso(PERMISOS.CONFIGURACION_VER),
  validate({ query: versionesQuerySchema }),
  configuracionController.listarVersiones,
);

router.get(
  '/versiones/:id',
  requireAuth,
  requirePermiso(PERMISOS.CONFIGURACION_VER),
  validate({ params: versionIdParamSchema }),
  configuracionController.obtenerVersion,
);

// Estado operativo del sistema (canales, IA, encuesta activa). Sin secretos.
router.get(
  '/sistema',
  requireAuth,
  requirePermiso(PERMISOS.CONFIGURACION_SISTEMA_VER),
  configuracionController.obtenerSistema,
);

export default router;

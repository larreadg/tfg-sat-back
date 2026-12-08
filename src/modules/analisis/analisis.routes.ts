import { Router } from 'express';
import * as analisisController from './analisis.controller';
import { requireAuth } from '../auth/auth.middleware';
import { requirePermiso } from '../../shared/middlewares/require-permiso';
import { validate } from '../../shared/middlewares/validate';
import { PERMISOS } from '../../shared/permissions';
import { recurrenciaQuerySchema, resumenQuerySchema } from './analisis.validation';

const router = Router();

// Metricas agregadas del panel. Mismo permiso que el listado de reportes
// (`reporte.ver`, ADMIN y ORGANISMO): son los mismos datos, agregados y sin PII.
router.get(
  '/resumen',
  requireAuth,
  requirePermiso(PERMISOS.REPORTES_VER),
  validate({ query: resumenQuerySchema }),
  analisisController.resumen,
);

// Vigilancia (Fase 4). Mismos datos agregados que el resumen, mismo permiso.
// `/zonas` mira una ventana de meses propia (recurrencia), no el periodo diario.
router.get('/fuentes', requireAuth, requirePermiso(PERMISOS.REPORTES_VER), validate({ query: resumenQuerySchema }), analisisController.fuentes);
router.get('/zonas', requireAuth, requirePermiso(PERMISOS.REPORTES_VER), validate({ query: recurrenciaQuerySchema }), analisisController.zonas);
router.get('/malestar', requireAuth, requirePermiso(PERMISOS.REPORTES_VER), validate({ query: resumenQuerySchema }), analisisController.malestar);
router.get('/desempeno', requireAuth, requirePermiso(PERMISOS.REPORTES_VER), validate({ query: resumenQuerySchema }), analisisController.desempeno);
router.get('/picos', requireAuth, requirePermiso(PERMISOS.REPORTES_VER), validate({ query: resumenQuerySchema }), analisisController.picos);

export default router;

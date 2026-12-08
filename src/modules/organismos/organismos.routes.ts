import { Router } from 'express';
import * as organismosController from './organismos.controller';
import { requireAuth } from '../auth/auth.middleware';
import { requirePermiso } from '../../shared/middlewares/require-permiso';
import { validate } from '../../shared/middlewares/validate';
import { PERMISOS } from '../../shared/permissions';
import {
  actualizarOrganismoSchema,
  crearOrganismoSchema,
  listarOrganismosQuerySchema,
  organismoIdParamSchema,
} from './organismos.validation';

const router = Router();

router.get(
  '/',
  requireAuth,
  requirePermiso(PERMISOS.ORGANISMOS_VER),
  validate({ query: listarOrganismosQuerySchema }),
  organismosController.listar,
);

router.get(
  '/:id',
  requireAuth,
  requirePermiso(PERMISOS.ORGANISMOS_VER),
  validate({ params: organismoIdParamSchema }),
  organismosController.obtener,
);

router.post(
  '/',
  requireAuth,
  requirePermiso(PERMISOS.ORGANISMOS_CREAR),
  validate({ body: crearOrganismoSchema }),
  organismosController.crear,
);

router.patch(
  '/:id',
  requireAuth,
  requirePermiso(PERMISOS.ORGANISMOS_EDITAR),
  validate({ params: organismoIdParamSchema, body: actualizarOrganismoSchema }),
  organismosController.actualizar,
);

router.delete(
  '/:id',
  requireAuth,
  requirePermiso(PERMISOS.ORGANISMOS_ELIMINAR),
  validate({ params: organismoIdParamSchema }),
  organismosController.eliminar,
);

export default router;

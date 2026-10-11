import { Request, Response as ExpressResponse, NextFunction } from 'express';
import * as configuracionService from './configuracion.service';
import { Response as ApiResponse } from '../../shared/utils/response';
import {
  ActualizarConfiguracionBody,
  VersionesQuery,
} from './configuracion.validation';

export async function obtener(_req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const config = await configuracionService.obtenerConfiguracionActiva();
    res.status(200).json(ApiResponse.success(200, config, 'Configuracion activa obtenida correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function actualizar(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const input = req.body as ActualizarConfiguracionBody;
    const config = await configuracionService.crearNuevaVersion(input, req.usuario!.usuarioId);
    res.status(201).json(ApiResponse.success(201, config, 'Nueva version de configuracion creada y activada.'));
  } catch (err) {
    next(err);
  }
}

export async function listarVersiones(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const { page, limit } = req.query as unknown as VersionesQuery;
    const resultado = await configuracionService.listarVersiones({ page, limit });
    res
      .status(200)
      .json(
        ApiResponse.success(200, resultado.data, 'Versiones de configuracion obtenidas correctamente.', resultado.meta),
      );
  } catch (err) {
    next(err);
  }
}

export async function obtenerVersion(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const id = Number(req.params.id);
    const config = await configuracionService.obtenerVersion(id);
    res.status(200).json(ApiResponse.success(200, config, 'Version de configuracion obtenida correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function obtenerSistema(_req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const estado = await configuracionService.obtenerEstadoSistema();
    res.status(200).json(ApiResponse.success(200, estado, 'Estado del sistema obtenido correctamente.'));
  } catch (err) {
    next(err);
  }
}

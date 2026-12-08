import { Request, Response as ExpressResponse, NextFunction } from 'express';
import * as laboratorioService from './laboratorio.service';
import { Response as ApiResponse } from '../../shared/utils/response';
import { AlertaIdParam, CrearMuestraBody, MuestraIdParam } from './laboratorio.validation';

export async function listarParametros(_req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const datos = await laboratorioService.listarParametros();
    res.status(200).json(ApiResponse.success(200, datos, 'Parametros de calidad obtenidos correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function listarMuestras(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as unknown as AlertaIdParam;
    const datos = await laboratorioService.listarMuestras(id);
    res.status(200).json(ApiResponse.success(200, datos, 'Muestras de laboratorio obtenidas correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function crearMuestra(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as unknown as AlertaIdParam;
    const body = req.body as CrearMuestraBody;
    const datos = await laboratorioService.crearMuestra(id, req.usuario!.usuarioId, body);
    res.status(201).json(ApiResponse.success(201, datos, 'Muestra de laboratorio cargada correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function eliminarMuestra(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const { muestraId } = req.params as unknown as MuestraIdParam;
    await laboratorioService.eliminarMuestra(muestraId);
    res.status(200).json(ApiResponse.success(200, null, 'Muestra de laboratorio eliminada correctamente.'));
  } catch (err) {
    next(err);
  }
}

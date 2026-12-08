import { Request, Response as ExpressResponse, NextFunction } from 'express';
import * as analisisService from './analisis.service';
import * as vigilanciaService from './analisis.vigilancia.service';
import { Response as ApiResponse } from '../../shared/utils/response';
import { RecurrenciaQuery, ResumenQuery } from './analisis.validation';
import { organismoDelUsuario } from '../alertas/alertas.service';

export async function resumen(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const filtros = req.query as unknown as ResumenQuery;
    // Las metricas de alertas siguen el alcance de la bandeja (organismo).
    const alcance = await organismoDelUsuario(req.usuario!.usuarioId);
    const datos = await analisisService.obtenerResumen(filtros, alcance);

    res.status(200).json(ApiResponse.success(200, datos, 'Resumen de analisis obtenido correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function fuentes(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const filtros = req.query as unknown as ResumenQuery;
    const datos = await vigilanciaService.obtenerPerfilFuentes(filtros);

    res.status(200).json(ApiResponse.success(200, datos, 'Perfil por fuente de agua obtenido correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function zonas(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const filtros = req.query as unknown as RecurrenciaQuery;
    const alcance = await organismoDelUsuario(req.usuario!.usuarioId);
    const datos = await vigilanciaService.obtenerRecurrencia(filtros, alcance);

    res.status(200).json(ApiResponse.success(200, datos, 'Zonas recurrentes obtenidas correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function malestar(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const filtros = req.query as unknown as ResumenQuery;
    const datos = await vigilanciaService.obtenerMalestar(filtros);

    res.status(200).json(ApiResponse.success(200, datos, 'Vigilancia de malestar obtenida correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function desempeno(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const filtros = req.query as unknown as ResumenQuery;
    const alcance = await organismoDelUsuario(req.usuario!.usuarioId);
    const datos = await vigilanciaService.obtenerDesempeno(filtros, alcance);

    res.status(200).json(ApiResponse.success(200, datos, 'Indicadores de desempeno obtenidos correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function picos(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const filtros = req.query as unknown as ResumenQuery;
    const datos = await vigilanciaService.listarPicos(filtros);

    res.status(200).json(ApiResponse.success(200, datos, 'Picos de reportes obtenidos correctamente.'));
  } catch (err) {
    next(err);
  }
}

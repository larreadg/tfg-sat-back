import { Request, Response as ExpressResponse, NextFunction } from 'express';
import * as organismosService from './organismos.service';
import { Response as ApiResponse } from '../../shared/utils/response';
import { ActualizarOrganismoBody, CrearOrganismoBody, ListarOrganismosQuery } from './organismos.validation';

export async function listar(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const organismos = await organismosService.listarOrganismos(req.query as unknown as ListarOrganismosQuery);
    res.status(200).json(ApiResponse.success(200, organismos, 'Organismos obtenidos correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function obtener(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const organismo = await organismosService.obtenerOrganismo(Number(req.params.id));
    res.status(200).json(ApiResponse.success(200, organismo, 'Organismo obtenido correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function crear(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const organismo = await organismosService.crearOrganismo(req.body as CrearOrganismoBody, req.usuario!.usuarioId);
    res.status(201).json(ApiResponse.success(201, organismo, 'Organismo creado correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function actualizar(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    const organismo = await organismosService.actualizarOrganismo(
      Number(req.params.id),
      req.body as ActualizarOrganismoBody,
      req.usuario!.usuarioId,
    );
    res.status(200).json(ApiResponse.success(200, organismo, 'Organismo actualizado correctamente.'));
  } catch (err) {
    next(err);
  }
}

export async function eliminar(req: Request, res: ExpressResponse, next: NextFunction): Promise<void> {
  try {
    await organismosService.eliminarOrganismo(Number(req.params.id));
    res.status(200).json(ApiResponse.success(200, null, 'Organismo eliminado correctamente.'));
  } catch (err) {
    next(err);
  }
}

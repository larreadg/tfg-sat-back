import { Prisma, type Organismo } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/utils/errors';
import { registrarAuditoria } from '../auditoria/auditoria.registro';
import type { OrganismoDTO, OrganismoResumenDTO } from './organismos.types';
import type { ActualizarOrganismoBody, CrearOrganismoBody, ListarOrganismosQuery } from './organismos.validation';

type OrganismoConConteo = Organismo & { _count: { usuarios: number; alertas: number } };

const INCLUIR_CONTEO = { _count: { select: { usuarios: true, alertas: true } } } as const;

function serializar(organismo: OrganismoConConteo): OrganismoDTO {
  return {
    id: organismo.id,
    nombre: organismo.nombre,
    sigla: organismo.sigla,
    descripcion: organismo.descripcion,
    correoContacto: organismo.correoContacto,
    activo: organismo.activo,
    cantidadUsuarios: organismo._count.usuarios,
    cantidadAlertas: organismo._count.alertas,
    fechaCreacion: organismo.fechaCreacion,
    fechaActualizacion: organismo.fechaActualizacion,
  };
}

function resumenAuditoria(organismo: Organismo) {
  return {
    id: organismo.id,
    nombre: organismo.nombre,
    sigla: organismo.sigla,
    descripcion: organismo.descripcion,
    correoContacto: organismo.correoContacto,
    activo: organismo.activo,
  };
}

export function resumenOrganismo(
  organismo: { id: number; nombre: string; sigla: string } | null | undefined,
): OrganismoResumenDTO | null {
  return organismo ? { id: organismo.id, nombre: organismo.nombre, sigla: organismo.sigla } : null;
}

/** La sigla es unica: un P2002 se traduce a un 409 legible en lugar de un 500. */
function siglaDuplicada(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export async function listarOrganismos(filtros: ListarOrganismosQuery): Promise<OrganismoDTO[]> {
  const organismos = await prisma.organismo.findMany({
    where: filtros.activo === undefined ? {} : { activo: filtros.activo },
    include: INCLUIR_CONTEO,
    orderBy: { sigla: 'asc' },
  });
  return organismos.map(serializar);
}

export async function obtenerOrganismo(id: number): Promise<OrganismoDTO> {
  const organismo = await prisma.organismo.findUnique({ where: { id }, include: INCLUIR_CONTEO });
  if (!organismo) {
    throw new NotFoundError('El organismo no existe.');
  }
  return serializar(organismo);
}

export async function crearOrganismo(body: CrearOrganismoBody, usuarioId: number): Promise<OrganismoDTO> {
  let organismo: OrganismoConConteo;
  try {
    organismo = await prisma.organismo.create({
      data: {
        nombre: body.nombre,
        sigla: body.sigla,
        descripcion: body.descripcion ?? null,
        correoContacto: body.correoContacto ?? null,
        activo: body.activo ?? true,
        usuarioCreacionId: usuarioId,
        usuarioActualizacionId: usuarioId,
      },
      include: INCLUIR_CONTEO,
    });
  } catch (err) {
    if (siglaDuplicada(err)) {
      throw new ConflictError(`Ya existe un organismo con la sigla ${body.sigla}.`);
    }
    throw err;
  }

  registrarAuditoria({
    accion: 'ORGANISMO_CREAR',
    entidadId: organismo.id,
    descripcion: `Dio de alta el organismo ${organismo.sigla} (${organismo.nombre})`,
    datosNuevos: resumenAuditoria(organismo),
  });
  return serializar(organismo);
}

export async function actualizarOrganismo(
  id: number,
  body: ActualizarOrganismoBody,
  usuarioId: number,
): Promise<OrganismoDTO> {
  const existente = await prisma.organismo.findUnique({ where: { id } });
  if (!existente) {
    throw new NotFoundError('El organismo no existe.');
  }

  let organismo: OrganismoConConteo;
  try {
    organismo = await prisma.organismo.update({
      where: { id },
      data: {
        ...(body.nombre !== undefined && { nombre: body.nombre }),
        ...(body.sigla !== undefined && { sigla: body.sigla }),
        ...(body.descripcion !== undefined && { descripcion: body.descripcion }),
        ...(body.correoContacto !== undefined && { correoContacto: body.correoContacto }),
        ...(body.activo !== undefined && { activo: body.activo }),
        usuarioActualizacionId: usuarioId,
      },
      include: INCLUIR_CONTEO,
    });
  } catch (err) {
    if (siglaDuplicada(err)) {
      throw new ConflictError(`Ya existe un organismo con la sigla ${body.sigla}.`);
    }
    throw err;
  }

  registrarAuditoria({
    accion: 'ORGANISMO_EDITAR',
    entidadId: id,
    descripcion: `Edito el organismo ${organismo.sigla}`,
    datosPrevios: resumenAuditoria(existente),
    datosNuevos: resumenAuditoria(organismo),
  });
  return serializar(organismo);
}

/**
 * Solo se borra un organismo que nunca se uso. Si tiene usuarios o alertas
 * derivadas, borrarlo dejaria esas alertas sin decir a quien se derivaron (la FK es
 * SET NULL): para sacarlo de circulacion se lo desactiva.
 */
export async function eliminarOrganismo(id: number): Promise<void> {
  const existente = await prisma.organismo.findUnique({
    where: { id },
    include: { _count: { select: { usuarios: true, alertas: true, cambiosEstado: true } } },
  });
  if (!existente) {
    throw new NotFoundError('El organismo no existe.');
  }
  const { usuarios, alertas, cambiosEstado } = existente._count;
  if (usuarios > 0 || alertas > 0 || cambiosEstado > 0) {
    throw new ConflictError(
      `El organismo ${existente.sigla} ya tiene usuarios o alertas derivadas: desactivalo en lugar de eliminarlo.`,
    );
  }

  await prisma.organismo.delete({ where: { id } });
  registrarAuditoria({
    accion: 'ORGANISMO_ELIMINAR',
    entidadId: id,
    descripcion: `Elimino el organismo ${existente.sigla}`,
    datosPrevios: resumenAuditoria(existente),
  });
}

/** Organismo ACTIVO por id, o error 400: para validar una derivacion o un usuario. */
export async function organismoActivo(id: number): Promise<Organismo> {
  const organismo = await prisma.organismo.findUnique({ where: { id } });
  if (!organismo || !organismo.activo) {
    throw new BadRequestError('El organismo elegido no existe o esta inactivo.');
  }
  return organismo;
}

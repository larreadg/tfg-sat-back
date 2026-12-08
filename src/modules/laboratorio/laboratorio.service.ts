import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { registrarAuditoria } from '../auditoria/auditoria.registro';
import { BadRequestError, NotFoundError } from '../../shared/utils/errors';
import { AutorDTO } from '../alertas/alertas.seguimiento.types';
import { cumpleLimite, sugerenciaVerificacion } from './laboratorio.calidad';
import { CrearMuestraBody } from './laboratorio.validation';
import {
  CatalogoParametrosDTO,
  MuestraLaboratorioDTO,
  MuestrasAlertaDTO,
  ParametroCalidadDTO,
  ResumenLaboratorioDTO,
} from './laboratorio.types';

/**
 * Laboratorio y normativa (Fase 5). Muestras de agua analizadas en el marco de
 * una alerta, evaluadas contra el Anexo III del Reglamento de Calidad del
 * ERSSAN (`ParametroCalidad`, catalogo fijo sembrado en la migracion).
 *
 * Permisos y alcance los resuelven las rutas (`muestra_laboratorio.*` y
 * `alcanceAlerta`/`alcanceMuestra`): aca se asume ya autorizado.
 */

const ZONA_HORARIA = 'America/Asuncion';

const SELECT_AUTOR = {
  id: true,
  persona: { select: { nombres: true, apellidos: true } },
} as const;

const INCLUDE_MUESTRA = {
  usuarioCreacion: { select: SELECT_AUTOR },
  resultados: { include: { parametro: true }, orderBy: { parametro: { orden: 'asc' } } },
} satisfies Prisma.MuestraLaboratorioInclude;

type MuestraConRelaciones = Prisma.MuestraLaboratorioGetPayload<{ include: typeof INCLUDE_MUESTRA }>;
type ParametroFila = Prisma.ParametroCalidadGetPayload<object>;

function autorDTO(usuario: { id: number; persona: { nombres: string; apellidos: string } }): AutorDTO {
  return { id: usuario.id, nombreCompleto: `${usuario.persona.nombres} ${usuario.persona.apellidos}`.trim() };
}

function aNumero(valor: Prisma.Decimal | null): number | null {
  return valor === null ? null : Number(valor);
}

function parametroDTO(p: ParametroFila): ParametroCalidadDTO {
  return {
    id: p.id,
    codigo: p.codigo,
    nombre: p.nombre,
    seccion: p.seccion,
    grupo: p.grupo,
    tipo: p.tipo,
    unidad: p.unidad,
    limiteMin: aNumero(p.limiteMin),
    limiteMax: aNumero(p.limiteMax),
    limiteTexto: p.limiteTexto,
    recomendadoTexto: p.recomendadoTexto,
    frecuencia: p.frecuencia,
    observacion: p.observacion,
    cualitativo: p.cualitativo,
    admiteResultado: p.admiteResultado,
  };
}

function muestraDTO(muestra: MuestraConRelaciones): MuestraLaboratorioDTO {
  const resultados = muestra.resultados.map((r) => {
    const valor = aNumero(r.valor);
    return {
      parametroId: r.parametroId,
      codigo: r.parametro.codigo,
      nombre: r.parametro.nombre,
      grupo: r.parametro.grupo,
      unidad: r.parametro.unidad,
      limiteTexto: r.parametro.limiteTexto,
      valor,
      aceptable: r.aceptable,
      cumple: cumpleLimite(
        {
          cualitativo: r.parametro.cualitativo,
          limiteMin: aNumero(r.parametro.limiteMin),
          limiteMax: aNumero(r.parametro.limiteMax),
        },
        { valor, aceptable: r.aceptable },
      ),
    };
  });
  return {
    id: muestra.id,
    alertaId: muestra.alertaId,
    fechaMuestra: muestra.fechaMuestra.toISOString().slice(0, 10),
    puntoMuestreo: muestra.puntoMuestreo,
    laboratorio: muestra.laboratorio,
    observacion: muestra.observacion,
    resultados,
    fueraDeNorma: resultados.filter((r) => r.cumple === false).length,
    cargadaPor: autorDTO(muestra.usuarioCreacion),
    fechaCreacion: muestra.fechaCreacion,
  };
}

function resumir(items: MuestraLaboratorioDTO[]): ResumenLaboratorioDTO {
  const fuera = items.flatMap((m) => m.resultados.filter((r) => r.cumple === false));
  return {
    muestras: items.length,
    fueraDeNorma: fuera.length,
    parametrosFueraDeNorma: [...new Set(fuera.map((r) => r.nombre))],
    sugerenciaResultado: sugerenciaVerificacion(fuera.length),
  };
}

export async function listarParametros(): Promise<CatalogoParametrosDTO> {
  const filas = await prisma.parametroCalidad.findMany({ orderBy: { orden: 'asc' } });
  return { norma: filas[0]?.norma ?? '', items: filas.map(parametroDTO) };
}

async function asegurarAlerta(alertaId: number): Promise<void> {
  const alerta = await prisma.alerta.findUnique({ where: { id: alertaId }, select: { id: true } });
  if (!alerta) {
    throw new NotFoundError('La alerta no existe.');
  }
}

export async function listarMuestras(alertaId: number): Promise<MuestrasAlertaDTO> {
  await asegurarAlerta(alertaId);
  const muestras = await prisma.muestraLaboratorio.findMany({
    where: { alertaId },
    orderBy: [{ fechaMuestra: 'desc' }, { id: 'desc' }],
    include: INCLUDE_MUESTRA,
  });
  const items = muestras.map(muestraDTO);
  return { items, resumen: resumir(items) };
}

/** Solo el resumen (B5.3), para el dialogo de cierre y el detalle de la alerta. */
export async function resumenLaboratorio(alertaId: number): Promise<ResumenLaboratorioDTO> {
  return (await listarMuestras(alertaId)).resumen;
}

function hoyLocal(): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA }).format(new Date());
}

export async function crearMuestra(
  alertaId: number,
  usuarioId: number,
  body: CrearMuestraBody,
): Promise<MuestraLaboratorioDTO> {
  await asegurarAlerta(alertaId);

  if (body.fechaMuestra > hoyLocal()) {
    throw new BadRequestError('La fecha de la muestra no puede ser futura.');
  }

  // El catalogo manda: que exista, que admita un resultado por muestra y que el
  // tipo de dato cargado (numero o aceptable) sea el que corresponde.
  const ids = body.resultados.map((r) => r.parametroId);
  const parametros = await prisma.parametroCalidad.findMany({ where: { id: { in: ids } } });
  const porId = new Map(parametros.map((p) => [p.id, p]));
  for (const resultado of body.resultados) {
    const parametro = porId.get(resultado.parametroId);
    if (!parametro) {
      throw new BadRequestError(`El parametro ${resultado.parametroId} no existe en el catalogo.`);
    }
    if (!parametro.admiteResultado) {
      throw new BadRequestError(
        `"${parametro.nombre}" (${parametro.limiteTexto}) es un criterio anual sobre el conjunto de muestras; no se evalua en una muestra.`,
      );
    }
    if (parametro.cualitativo && resultado.aceptable == null) {
      throw new BadRequestError(`"${parametro.nombre}" se carga como aceptable o no aceptable.`);
    }
    if (!parametro.cualitativo && resultado.valor == null) {
      throw new BadRequestError(`"${parametro.nombre}" necesita un valor numerico.`);
    }
  }

  const muestra = await prisma.muestraLaboratorio.create({
    data: {
      alertaId,
      fechaMuestra: new Date(`${body.fechaMuestra}T00:00:00Z`),
      puntoMuestreo: body.puntoMuestreo,
      laboratorio: body.laboratorio,
      observacion: body.observacion ?? null,
      usuarioCreacionId: usuarioId,
      resultados: {
        create: body.resultados.map((r) => ({
          parametroId: r.parametroId,
          valor: r.valor ?? null,
          aceptable: r.aceptable ?? null,
        })),
      },
    },
    include: INCLUDE_MUESTRA,
  });

  const dto = muestraDTO(muestra);
  registrarAuditoria({
    accion: 'MUESTRA_LABORATORIO_CREAR',
    entidadId: dto.id,
    descripcion: `Cargo una muestra de laboratorio (${dto.resultados.length} parametros, ${dto.fueraDeNorma} fuera de norma) en la alerta #${alertaId}`,
    datosNuevos: {
      id: dto.id,
      fechaMuestra: dto.fechaMuestra,
      puntoMuestreo: dto.puntoMuestreo,
      laboratorio: dto.laboratorio,
      resultados: dto.resultados.map((r) => ({ codigo: r.codigo, valor: r.valor, aceptable: r.aceptable, cumple: r.cumple })),
    },
    metadatos: { alertaId },
  });

  return dto;
}

export async function eliminarMuestra(muestraId: number): Promise<void> {
  const muestra = await prisma.muestraLaboratorio.findUnique({
    where: { id: muestraId },
    include: INCLUDE_MUESTRA,
  });
  if (!muestra) {
    throw new NotFoundError('La muestra no existe.');
  }

  await prisma.muestraLaboratorio.delete({ where: { id: muestraId } });

  const dto = muestraDTO(muestra);
  registrarAuditoria({
    accion: 'MUESTRA_LABORATORIO_ELIMINAR',
    entidadId: muestraId,
    descripcion: `Elimino la muestra de laboratorio del ${dto.fechaMuestra} de la alerta #${dto.alertaId}`,
    datosPrevios: {
      id: dto.id,
      fechaMuestra: dto.fechaMuestra,
      puntoMuestreo: dto.puntoMuestreo,
      laboratorio: dto.laboratorio,
      resultados: dto.resultados.map((r) => ({ codigo: r.codigo, valor: r.valor, aceptable: r.aceptable })),
    },
    metadatos: { alertaId: dto.alertaId },
  });
}

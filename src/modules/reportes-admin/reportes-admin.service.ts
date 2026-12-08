import { distanciaHaversineMetros } from '../../shared/utils/geo';
import { Prisma, TipoPregunta } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../shared/utils/errors';
import { ListarReportesQuery } from './reportes-admin.validation';
import {
  ReporteDetalleDTO,
  ReporteFuenteDTO,
  ReporteListadoDTO,
  ReporteUbicacionDTO,
} from './reportes-admin.types';
import {
  CODIGO_PREGUNTA_FUENTE,
  ETIQUETA_CATEGORIA_JMP,
  ETIQUETA_TIPO_SISTEMA,
  clasificarFuente,
} from '../../shared/fuente-agua';

type DecimalLike = Prisma.Decimal | null;

function aNumero(valor: DecimalLike): number | null {
  return valor == null ? null : Number(valor);
}

/** Campos geo que se leen del `Reporte` para armar el DTO de ubicacion. */
interface CamposGeo {
  pais: string | null;
  departamento: string | null;
  distrito: string | null;
  barrio: string | null;
  calle: string | null;
  direccion: string | null;
  geoFecha: Date | null;
}

/**
 * Devuelve null si el reporte todavia no fue geocodificado o si el proveedor no
 * resolvio ningun campo, para que el front distinga "sin dato" de "vacio".
 */
function aUbicacion(reporte: CamposGeo): ReporteUbicacionDTO | null {
  if (!reporte.geoFecha) {
    return null;
  }

  const ubicacion: ReporteUbicacionDTO = {
    pais: reporte.pais,
    departamento: reporte.departamento,
    distrito: reporte.distrito,
    barrio: reporte.barrio,
    calle: reporte.calle,
    direccion: reporte.direccion,
  };

  return Object.values(ubicacion).some((valor) => valor != null) ? ubicacion : null;
}

function construirWhere(
  filtros: ListarReportesQuery,
  incluirTelefono: boolean,
): Prisma.ReporteWhereInput {
  const where: Prisma.ReporteWhereInput = {};

  // El telefono es PII: quien no puede verlo tampoco puede filtrar por el
  // (si no, el listado se convierte en un oraculo de numeros). Se ignora.
  if (filtros.telefono && incluirTelefono) {
    where.usuarioCiudadano = { telefono: { contains: filtros.telefono, mode: 'insensitive' } };
  }
  if (filtros.canal) {
    where.canal = filtros.canal;
  }
  if (filtros.nivel !== undefined) {
    where.nivelPreliminar = filtros.nivel;
  }
  if (filtros.desde || filtros.hasta) {
    where.fechaCreacion = { gte: filtros.desde, lte: filtros.hasta };
  }
  if (filtros.estado) {
    where.evaluacionIa = { estado: filtros.estado };
  }
  if (filtros.bbox) {
    where.latitud = { gte: filtros.bbox.minLat, lte: filtros.bbox.maxLat };
    where.longitud = { gte: filtros.bbox.minLng, lte: filtros.bbox.maxLng };
  }

  return where;
}

export async function listarReportes(
  filtros: ListarReportesQuery,
  incluirTelefono: boolean,
): Promise<ReporteListadoDTO> {
  const where = construirWhere(filtros, incluirTelefono);
  const { page, pageSize } = filtros;

  const [total, reportes] = await prisma.$transaction([
    prisma.reporte.count({ where }),
    prisma.reporte.findMany({
      where,
      orderBy: { fechaCreacion: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        codigoPublico: true,
        canal: true,
        fechaCreacion: true,
        latitud: true,
        longitud: true,
        pais: true,
        departamento: true,
        distrito: true,
        barrio: true,
        calle: true,
        direccion: true,
        geoFecha: true,
        nivelPreliminar: true,
        criticidad: true,
        evaluacionIa: { select: { estado: true, riesgoScore: true } },
        usuarioCiudadano: { select: { telefono: true } },
        respuestas: {
          where: { archivos: { some: {} } },
          orderBy: { id: 'asc' },
          select: { archivos: { orderBy: { orden: 'asc' }, select: { id: true, url: true } } },
        },
      },
    }),
  ]);

  return {
    items: reportes.map((reporte) => {
      const fotos = reporte.respuestas.flatMap((respuesta) => respuesta.archivos);

      return {
        id: reporte.id,
        codigoPublico: reporte.codigoPublico,
        canal: reporte.canal,
        fecha: reporte.fechaCreacion,
        latitud: reporte.latitud,
        longitud: reporte.longitud,
        ubicacion: aUbicacion(reporte),
        nivelPreliminar: reporte.nivelPreliminar,
        criticidad: aNumero(reporte.criticidad),
        estadoAnalisis: reporte.evaluacionIa?.estado ?? 'PENDIENTE',
        riesgoScore: reporte.evaluacionIa?.riesgoScore ?? null,
        tieneFotos: fotos.length > 0,
        fotos: fotos.map((foto) => ({ id: foto.id, url: foto.url })),
        ...(incluirTelefono ? { telefono: reporte.usuarioCiudadano.telefono } : {}),
      };
    }),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Ventana del "reportante repetido" (B2.3). 365 dias, sin pelear con los bisiestos. */
const DOCE_MESES_MS = 365 * 24 * 60 * 60 * 1000;

export async function obtenerReporteDetalle(
  id: number,
  incluirTelefono: boolean,
): Promise<ReporteDetalleDTO> {
  const reporte = await prisma.reporte.findUnique({
    where: { id },
    include: {
      usuarioCiudadano: { select: { telefono: true } },
      respuestas: {
        orderBy: { id: 'asc' },
        include: {
          pregunta: true,
          opciones: { include: { preguntaOpcion: true } },
          archivos: { orderBy: { orden: 'asc' }, include: { evaluacionFoto: true } },
        },
      },
      evaluacionIa: true,
      desgloseFactores: true,
      encuesta: { select: { version: true } },
    },
  });

  if (!reporte) {
    throw new NotFoundError('No existe un reporte con ese id.');
  }

  const respuestas = reporte.respuestas
    .filter((respuesta) => respuesta.pregunta.tipo !== TipoPregunta.FOTO)
    .map((respuesta) => ({
      preguntaId: respuesta.preguntaId,
      preguntaCodigo: respuesta.pregunta.codigo,
      pregunta: respuesta.pregunta.texto,
      tipo: respuesta.pregunta.tipo,
      opciones: respuesta.opciones.map((opcion) => opcion.preguntaOpcion.texto),
      opcionCodigos: respuesta.opciones.map((opcion) => opcion.preguntaOpcion.codigo),
    }));

  const respuestaFuente = respuestas.find((respuesta) => respuesta.preguntaCodigo === CODIGO_PREGUNTA_FUENTE);
  const fuente: ReporteFuenteDTO | null = respuestaFuente
    ? (() => {
        const opcionCodigo = respuestaFuente.opcionCodigos[0] ?? null;
        const { categoriaJmp, tipoSistema } = clasificarFuente(opcionCodigo);
        return {
          opcionCodigo,
          categoriaJmp,
          categoriaEtiqueta: ETIQUETA_CATEGORIA_JMP[categoriaJmp],
          tipoSistema,
          tipoSistemaEtiqueta: ETIQUETA_TIPO_SISTEMA[tipoSistema],
        };
      })()
    : null;

  const reportesPrevios12Meses = await prisma.reporte.count({
    where: {
      usuarioCiudadanoId: reporte.usuarioCiudadanoId,
      id: { not: reporte.id },
      fechaCreacion: {
        gte: new Date(reporte.fechaCreacion.getTime() - DOCE_MESES_MS),
        lt: reporte.fechaCreacion,
      },
    },
  });

  const preguntasSinDato = await preguntasActivasAusentes(
    new Set(respuestas.map((respuesta) => respuesta.preguntaCodigo).filter((c): c is string => c !== null)),
  );

  const fotos = reporte.respuestas
    .flatMap((respuesta) => respuesta.archivos)
    .map((archivo) => ({
      id: archivo.id,
      url: archivo.url,
      orden: archivo.orden,
      descripcionIa: archivo.evaluacionFoto?.descripcion ?? null,
      riesgoFoto: archivo.evaluacionFoto?.riesgoFoto ?? null,
    }));

  const evaluacion = reporte.evaluacionIa
    ? {
        estado: reporte.evaluacionIa.estado,
        riesgoScore: reporte.evaluacionIa.riesgoScore,
        resumen: reporte.evaluacionIa.resumen,
        justificacion: reporte.evaluacionIa.justificacion,
        recomendacion: reporte.evaluacionIa.recomendacion,
        coherenciaFotos: reporte.evaluacionIa.coherenciaFotos,
        categoriaProbable: reporte.evaluacionIa.categoriaProbable,
        modelo: reporte.evaluacionIa.modelo,
        promptVersion: reporte.evaluacionIa.promptVersion,
        intentos: reporte.evaluacionIa.intentos,
        errorMensaje: reporte.evaluacionIa.errorMensaje,
      }
    : null;

  const desglose = reporte.desgloseFactores
    ? {
        f1: aNumero(reporte.desgloseFactores.f1),
        f2: aNumero(reporte.desgloseFactores.f2),
        f3: aNumero(reporte.desgloseFactores.f3),
        f4: aNumero(reporte.desgloseFactores.f4),
        f5: aNumero(reporte.desgloseFactores.f5),
        bonusVulnerabilidad: Number(reporte.desgloseFactores.bonusVulnerabilidad),
        configId: reporte.desgloseFactores.configId,
      }
    : null;

  return {
    id: reporte.id,
    codigoPublico: reporte.codigoPublico,
    canal: reporte.canal,
    fecha: reporte.fechaCreacion,
    latitud: reporte.latitud,
    longitud: reporte.longitud,
    ubicacion: aUbicacion(reporte),
    descripcion: reporte.descripcion,
    nivelPreliminar: reporte.nivelPreliminar,
    criticidad: aNumero(reporte.criticidad),
    ...(incluirTelefono ? { telefono: reporte.usuarioCiudadano.telefono } : {}),
    respuestas,
    fuente,
    ubicacionGps:
      reporte.latitudGps != null && reporte.longitudGps != null
        ? {
            latitud: reporte.latitudGps,
            longitud: reporte.longitudGps,
            distanciaMetros: Math.round(
              distanciaHaversineMetros(reporte.latitudGps, reporte.longitudGps, reporte.latitud, reporte.longitud),
            ),
          }
        : null,
    reportante: { reportesPrevios12Meses, esRepetido: reportesPrevios12Meses > 0 },
    encuestaVersion: reporte.encuesta.version,
    preguntasSinDato,
    fotos,
    evaluacion,
    desglose,
  };
}

/**
 * Textos de las preguntas de la encuesta activa cuyo codigo no esta entre los
 * respondidos. Las de fotos no cuentan (no son una respuesta de opcion).
 */
async function preguntasActivasAusentes(codigosRespondidos: Set<string>): Promise<string[]> {
  const activa = await prisma.encuesta.findFirst({
    where: { activo: true },
    orderBy: { version: 'desc' },
    select: {
      preguntas: {
        where: { pregunta: { activo: true, tipo: { not: TipoPregunta.FOTO } } },
        orderBy: { orden: 'asc' },
        select: { pregunta: { select: { codigo: true, texto: true } } },
      },
    },
  });
  if (!activa) {
    return [];
  }
  return activa.preguntas
    .map(({ pregunta }) => pregunta)
    .filter((pregunta) => pregunta.codigo !== null && !codigosRespondidos.has(pregunta.codigo))
    .map((pregunta) => pregunta.texto);
}

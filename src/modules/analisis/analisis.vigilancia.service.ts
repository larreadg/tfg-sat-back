import { EstadoAlerta, ResultadoVerificacion } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { OPCIONES_NEUTRAS, RespuestaCodificada } from '../../shared/agrupamiento';
import { CODIGO_PREGUNTA_FUENTE, ETIQUETA_CATEGORIA_JMP, clasificarFuente } from '../../shared/fuente-agua';
import { aClaveDia, clavesDelRango, resolverPeriodo } from './analisis.service';
import {
  DesempenoDTO,
  DistritoMalestarDTO,
  GrupoPerfilDTO,
  MalestarDTO,
  PerfilFuentesDTO,
  PicoDTO,
  RecurrenciaDTO,
  TiempoDTO,
} from './analisis.types';
import { RecurrenciaQuery, ResumenQuery } from './analisis.validation';
import { AlcanceAlertas, sqlAlcanceAlertas, whereAlcanceAlertas } from './analisis.alcance';
import { FilaPerfil, PREGUNTA_POR_SENAL, agruparPerfil, porcentaje, redondear, senalesDe } from './analisis.vigilancia';

/**
 * Consultas de la Fase 4 (vigilancia para salud publica). Las reglas viven en
 * `analisis.vigilancia.ts` (puro, con tests); aca solo se cargan los datos.
 *
 * Mismo criterio de fechas que `analisis.service.ts`: en SQL crudo, el ISO string
 * casteado a `::timestamp`, y los dias/semanas cortados en la zona de la sesion.
 */

const MS_POR_DIA = 24 * 60 * 60 * 1000;
const CODIGO_MALESTAR = PREGUNTA_POR_SENAL.malestar;
const PREGUNTAS_PERFIL = [CODIGO_PREGUNTA_FUENTE, ...Object.values(PREGUNTA_POR_SENAL)];

/**
 * Respuestas codificadas por reporte, de los reportes creados en el rango y
 * limitadas a las preguntas pedidas. Filtra por la fecha del reporte (un JOIN)
 * y no por una lista de ids: con un periodo largo, un `IN` de decenas de miles
 * de ids se acerca al limite de parametros de Postgres.
 */
async function respuestasCodificadas(
  rango: { gte: Date; lte: Date },
  preguntas: readonly string[],
): Promise<Map<number, RespuestaCodificada[]>> {
  const porReporte = new Map<number, RespuestaCodificada[]>();
  const respuestas = await prisma.respuesta.findMany({
    where: { reporte: { fechaCreacion: rango }, pregunta: { codigo: { in: [...preguntas] } } },
    select: {
      reporteId: true,
      pregunta: { select: { codigo: true } },
      opciones: { select: { preguntaOpcion: { select: { codigo: true } } } },
    },
  });
  for (const r of respuestas) {
    const lista = porReporte.get(r.reporteId) ?? [];
    lista.push({ preguntaCodigo: r.pregunta.codigo, opcionCodigos: r.opciones.map((o) => o.preguntaOpcion.codigo) });
    porReporte.set(r.reporteId, lista);
  }
  return porReporte;
}

/** Texto visible de cada opcion de la fuente, por codigo (la ultima version gana). */
async function etiquetasFuente(): Promise<Map<string, string>> {
  const opciones = await prisma.preguntaOpcion.findMany({
    where: { pregunta: { codigo: CODIGO_PREGUNTA_FUENTE }, codigo: { not: null } },
    select: { codigo: true, texto: true },
    orderBy: { id: 'asc' },
  });
  return new Map(opciones.map((o) => [o.codigo as string, o.texto]));
}

// --- B4.1 Perfil por fuente --------------------------------------------------

export async function obtenerPerfilFuentes(filtros: ResumenQuery): Promise<PerfilFuentesDTO> {
  const { desde, hasta } = resolverPeriodo(filtros);
  const reportes = await prisma.reporte.findMany({
    where: { fechaCreacion: { gte: desde, lte: hasta } },
    select: { id: true, criticidad: true },
  });
  const [respuestas, etiquetas] = await Promise.all([
    respuestasCodificadas({ gte: desde, lte: hasta }, PREGUNTAS_PERFIL),
    etiquetasFuente(),
  ]);

  const filas: FilaPerfil[] = reportes.map((reporte) => {
    const lista = respuestas.get(reporte.id) ?? [];
    const fuenteCodigo = lista.find((r) => r.preguntaCodigo === CODIGO_PREGUNTA_FUENTE)?.opcionCodigos[0] ?? null;
    return {
      fuenteCodigo,
      categoria: clasificarFuente(fuenteCodigo).categoriaJmp,
      criticidad: reporte.criticidad == null ? null : Number(reporte.criticidad),
      senales: senalesDe(lista, OPCIONES_NEUTRAS),
    };
  });

  const porFuente: GrupoPerfilDTO[] = agruparPerfil(filas, (f) => f.fuenteCodigo ?? 'SIN_DATO').map((g) => ({
    ...g,
    etiqueta: g.clave === 'SIN_DATO' ? 'Sin responder' : (etiquetas.get(g.clave) ?? g.clave),
  }));
  const porCategoria: GrupoPerfilDTO[] = agruparPerfil(filas, (f) => f.categoria).map((g) => ({
    ...g,
    etiqueta: ETIQUETA_CATEGORIA_JMP[g.clave as keyof typeof ETIQUETA_CATEGORIA_JMP] ?? g.clave,
  }));

  return { periodo: { desde, hasta }, totalReportes: reportes.length, porFuente, porCategoria };
}

// --- B4.2 Recurrencia por zona -----------------------------------------------

export async function obtenerRecurrencia(filtros: RecurrenciaQuery, alcance: AlcanceAlertas): Promise<RecurrenciaDTO> {
  const ahora = new Date();
  const desde = new Date(ahora.getFullYear(), ahora.getMonth() - (filtros.meses - 1), 1);
  const desdeIso = desde.toISOString();

  const [zonas, alertas, sinUbicacion] = await Promise.all([
    prisma.$queryRaw<
      {
        departamento: string | null;
        distrito: string;
        barrio: string | null;
        reportes: number;
        meses: number;
        personas: number;
        ultimo: Date;
      }[]
    >`
      SELECT departamento, distrito, barrio,
             COUNT(*)::int AS reportes,
             COUNT(DISTINCT date_trunc('month', "fechaCreacion" AT TIME ZONE 'UTC' AT TIME ZONE current_setting('TimeZone')))::int AS meses,
             COUNT(DISTINCT "usuarioCiudadanoId")::int AS personas,
             MAX("fechaCreacion") AS ultimo
      FROM "Reporte"
      WHERE distrito IS NOT NULL AND "fechaCreacion" >= ${desdeIso}::timestamp
      GROUP BY departamento, distrito, barrio
      ORDER BY meses DESC, reportes DESC
      LIMIT 100
    `,
    // Solo las alertas que nacen de un reporte: un punto critico no guarda barrio.
    prisma.$queryRaw<{ departamento: string | null; distrito: string; barrio: string | null; alertas: number }[]>`
      SELECT r.departamento, r.distrito, r.barrio, COUNT(a.id)::int AS alertas
      FROM "Alerta" a
      JOIN "Reporte" r ON r.id = a."reporteId"
      WHERE r.distrito IS NOT NULL AND a."fechaCreacion" >= ${desdeIso}::timestamp
        ${sqlAlcanceAlertas(alcance)}
      GROUP BY r.departamento, r.distrito, r.barrio
    `,
    prisma.reporte.count({ where: { distrito: null, fechaCreacion: { gte: desde } } }),
  ]);

  const clave = (z: { departamento: string | null; distrito: string; barrio: string | null }) =>
    `${z.departamento ?? ''}|${z.distrito}|${z.barrio ?? ''}`;
  const alertasPorZona = new Map(alertas.map((a) => [clave(a), Number(a.alertas)]));

  return {
    meses: filtros.meses,
    desde,
    reportesSinUbicacion: sinUbicacion,
    zonas: zonas.map((z) => ({
      departamento: z.departamento,
      distrito: z.distrito,
      barrio: z.barrio,
      reportes: Number(z.reportes),
      mesesConReportes: Number(z.meses),
      personas: Number(z.personas),
      alertas: alertasPorZona.get(clave(z)) ?? 0,
      ultimoReporte: z.ultimo,
    })),
  };
}

// --- B4.3 Vigilancia de malestar ---------------------------------------------

export async function obtenerMalestar(filtros: ResumenQuery): Promise<MalestarDTO> {
  const { desde, hasta } = resolverPeriodo(filtros);

  const reportes = await prisma.$queryRaw<
    { id: number; dia: Date; departamento: string | null; distrito: string | null }[]
  >`
    SELECT id,
           date_trunc('day', "fechaCreacion" AT TIME ZONE 'UTC' AT TIME ZONE current_setting('TimeZone')) AS dia,
           departamento, distrito
    FROM "Reporte"
    WHERE "fechaCreacion" >= ${desde.toISOString()}::timestamp
      AND "fechaCreacion" <= ${hasta.toISOString()}::timestamp
  `;
  const respuestas = await respuestasCodificadas({ gte: desde, lte: hasta }, [CODIGO_MALESTAR]);

  const porDia = new Map<string, { reportes: number; conMalestar: number }>();
  const porDistrito = new Map<string, DistritoMalestarDTO>();
  let respondieron = 0;
  let conMalestar = 0;

  for (const reporte of reportes) {
    const senal = senalesDe(respuestas.get(reporte.id) ?? [], OPCIONES_NEUTRAS).malestar;
    const tiene = senal === true;
    if (senal !== null) respondieron++;
    if (tiene) conMalestar++;

    const dia = aClaveDia(reporte.dia);
    const fila = porDia.get(dia) ?? { reportes: 0, conMalestar: 0 };
    fila.reportes++;
    if (tiene) fila.conMalestar++;
    porDia.set(dia, fila);

    const claveDistrito = `${reporte.departamento ?? ''}|${reporte.distrito ?? ''}`;
    const distrito = porDistrito.get(claveDistrito) ?? {
      departamento: reporte.departamento,
      distrito: reporte.distrito,
      reportes: 0,
      conMalestar: 0,
      porcentaje: null,
    };
    distrito.reportes++;
    if (tiene) distrito.conMalestar++;
    porDistrito.set(claveDistrito, distrito);
  }

  return {
    periodo: { desde, hasta },
    totalReportes: reportes.length,
    respondieron,
    conMalestar,
    serie: clavesDelRango(desde, hasta).map((fecha) => ({
      fecha,
      reportes: porDia.get(fecha)?.reportes ?? 0,
      conMalestar: porDia.get(fecha)?.conMalestar ?? 0,
    })),
    porDistrito: [...porDistrito.values()]
      .map((d) => ({ ...d, porcentaje: porcentaje(d.conMalestar, d.reportes) }))
      .sort((a, b) => b.conMalestar - a.conMalestar || b.reportes - a.reportes),
  };
}

// --- B4.4 Desempeño del sistema ----------------------------------------------

const RESULTADOS_CONFIRMADOS: ResultadoVerificacion[] = [
  ResultadoVerificacion.CONFIRMADO_INSPECCION,
  ResultadoVerificacion.CONFIRMADO_LABORATORIO,
];
const RESULTADOS_NO_CONFIRMADOS: ResultadoVerificacion[] = [
  ResultadoVerificacion.NO_CONFIRMADO,
  ResultadoVerificacion.REPORTE_NO_VALIDO,
];

function tiempo(fila: { promedio: number | null; mediana: number | null; casos: number } | undefined): TiempoDTO {
  return {
    promedio: fila?.promedio == null ? null : redondear(Number(fila.promedio), 1),
    mediana: fila?.mediana == null ? null : redondear(Number(fila.mediana), 1),
    casos: Number(fila?.casos ?? 0),
  };
}

export async function obtenerDesempeno(filtros: ResumenQuery, alcance: AlcanceAlertas): Promise<DesempenoDTO> {
  const { desde, hasta } = resolverPeriodo(filtros);
  const desdeIso = desde.toISOString();
  const hastaIso = hasta.toISOString();
  const rango = { gte: desde, lte: hasta };

  type FilaTiempo = { promedio: number | null; mediana: number | null; casos: number };

  const [cobertura, reporteAAlerta, gestion, porResultado, alertas, sostenibilidad, semanas] = await Promise.all([
    prisma.$queryRaw<{ reportes: number; con_distrito: number; distritos: number; barrios: number }[]>`
      SELECT COUNT(*)::int AS reportes,
             COUNT(*) FILTER (WHERE distrito IS NOT NULL)::int AS con_distrito,
             COUNT(DISTINCT (departamento, distrito)) FILTER (WHERE distrito IS NOT NULL)::int AS distritos,
             COUNT(DISTINCT (departamento, distrito, barrio)) FILTER (WHERE barrio IS NOT NULL)::int AS barrios
      FROM "Reporte"
      WHERE "fechaCreacion" >= ${desdeIso}::timestamp AND "fechaCreacion" <= ${hastaIso}::timestamp
    `,
    // Incluye la espera del analisis de IA: la alerta nace recien cuando la IA asienta.
    prisma.$queryRaw<FilaTiempo[]>`
      SELECT AVG(m)::float AS promedio,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY m)::float AS mediana,
             COUNT(*)::int AS casos
      FROM (
        SELECT EXTRACT(EPOCH FROM (a."fechaCreacion" - r."fechaCreacion")) / 60 AS m
        FROM "Alerta" a JOIN "Reporte" r ON r.id = a."reporteId"
        WHERE a."fechaCreacion" >= ${desdeIso}::timestamp AND a."fechaCreacion" <= ${hastaIso}::timestamp
          ${sqlAlcanceAlertas(alcance)}
      ) t
    `,
    prisma.$queryRaw<
      {
        rev_promedio: number | null;
        rev_mediana: number | null;
        rev_casos: number;
        cie_promedio: number | null;
        cie_mediana: number | null;
        cie_casos: number;
      }[]
    >`
      WITH hitos AS (
        SELECT a.id, a."fechaCreacion" AS nacimiento,
               MIN(c."fechaCreacion") FILTER (WHERE c."estadoNuevo" = 'EN_REVISION') AS revision,
               MIN(c."fechaCreacion") FILTER (WHERE c."estadoNuevo" IN ('CERRADA', 'DESCARTADA')) AS cierre
        FROM "Alerta" a
        JOIN "CambioEstadoAlerta" c ON c."alertaId" = a.id
        WHERE a."fechaCreacion" >= ${desdeIso}::timestamp AND a."fechaCreacion" <= ${hastaIso}::timestamp
          ${sqlAlcanceAlertas(alcance)}
        GROUP BY a.id, a."fechaCreacion"
      ), minutos AS (
        SELECT EXTRACT(EPOCH FROM (revision - nacimiento)) / 60 AS rev,
               EXTRACT(EPOCH FROM (cierre - nacimiento)) / 60 AS cie
        FROM hitos
      )
      SELECT AVG(rev)::float AS rev_promedio,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY rev)::float AS rev_mediana,
             COUNT(rev)::int AS rev_casos,
             AVG(cie)::float AS cie_promedio,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY cie)::float AS cie_mediana,
             COUNT(cie)::int AS cie_casos
      FROM minutos
    `,
    prisma.alerta.groupBy({
      by: ['resultadoVerificacion'],
      where: {
        ...whereAlcanceAlertas(alcance),
        fechaCreacion: rango,
        estado: { in: [EstadoAlerta.CERRADA, EstadoAlerta.DESCARTADA] },
        resultadoVerificacion: { not: null },
      },
      _count: { _all: true },
    }),
    prisma.alerta.count({ where: { ...whereAlcanceAlertas(alcance), fechaCreacion: rango } }),
    prisma.$queryRaw<{ reportantes: number; repetidos: number }[]>`
      SELECT COUNT(*)::int AS reportantes, COUNT(*) FILTER (WHERE n >= 2)::int AS repetidos
      FROM (
        SELECT "usuarioCiudadanoId", COUNT(*) AS n
        FROM "Reporte"
        WHERE "fechaCreacion" >= ${desdeIso}::timestamp AND "fechaCreacion" <= ${hastaIso}::timestamp
        GROUP BY "usuarioCiudadanoId"
      ) t
    `,
    prisma.$queryRaw<{ semana: Date; reportes: number; reportantes: number }[]>`
      SELECT date_trunc('week', "fechaCreacion" AT TIME ZONE 'UTC' AT TIME ZONE current_setting('TimeZone')) AS semana,
             COUNT(*)::int AS reportes,
             COUNT(DISTINCT "usuarioCiudadanoId")::int AS reportantes
      FROM "Reporte"
      WHERE "fechaCreacion" >= ${desdeIso}::timestamp AND "fechaCreacion" <= ${hastaIso}::timestamp
      GROUP BY semana
      ORDER BY semana ASC
    `,
  ]);

  const c = cobertura[0];
  const g = gestion[0];
  const resultados = porResultado.map((fila) => ({
    resultado: fila.resultadoVerificacion as string,
    cantidad: fila._count._all,
  }));
  const suma = (lista: ResultadoVerificacion[]) =>
    porResultado
      .filter((fila) => fila.resultadoVerificacion && lista.includes(fila.resultadoVerificacion))
      .reduce((total, fila) => total + fila._count._all, 0);
  const confirmadas = suma(RESULTADOS_CONFIRMADOS);
  const noConfirmadas = suma(RESULTADOS_NO_CONFIRMADOS);

  return {
    periodo: { desde, hasta },
    cobertura: {
      reportes: Number(c?.reportes ?? 0),
      conDistrito: Number(c?.con_distrito ?? 0),
      porcentajeUbicado: porcentaje(Number(c?.con_distrito ?? 0), Number(c?.reportes ?? 0)),
      distritos: Number(c?.distritos ?? 0),
      barrios: Number(c?.barrios ?? 0),
    },
    oportunidad: {
      reporteAAlerta: tiempo(reporteAAlerta[0]),
      alertaARevision: tiempo({ promedio: g?.rev_promedio ?? null, mediana: g?.rev_mediana ?? null, casos: g?.rev_casos ?? 0 }),
      alertaACierre: tiempo({ promedio: g?.cie_promedio ?? null, mediana: g?.cie_mediana ?? null, casos: g?.cie_casos ?? 0 }),
    },
    ocurrencia: {
      alertas,
      porResultado: resultados.sort((a, b) => b.cantidad - a.cantidad),
      verificadas: resultados.reduce((total, r) => total + r.cantidad, 0),
      confirmadas,
      tasaConfirmacion: porcentaje(confirmadas, confirmadas + noConfirmadas),
    },
    sostenibilidad: {
      reportantes: Number(sostenibilidad[0]?.reportantes ?? 0),
      reportantesRepetidos: Number(sostenibilidad[0]?.repetidos ?? 0),
      semanas: semanas.map((s) => ({
        semana: aClaveDia(s.semana),
        reportes: Number(s.reportes),
        reportantes: Number(s.reportantes),
      })),
    },
  };
}

// --- B4.5 Picos detectados ---------------------------------------------------

export async function listarPicos(filtros: ResumenQuery): Promise<PicoDTO[]> {
  const { desde, hasta } = resolverPeriodo(filtros);
  // Un pico de la semana pasada sigue importando aunque el periodo empiece hoy:
  // se amplia una semana hacia atras.
  const picos = await prisma.picoReportes.findMany({
    where: { fechaCreacion: { gte: new Date(desde.getTime() - 7 * MS_POR_DIA), lte: hasta } },
    orderBy: { fechaCreacion: 'desc' },
    include: { reporte: { select: { codigoPublico: true } } },
  });
  return picos.map((p) => ({
    id: p.id,
    departamento: p.departamento || null,
    distrito: p.distrito,
    semana: p.semana.toISOString().slice(0, 10),
    reportesVentana: p.reportesVentana,
    mediaBase: Number(p.mediaBase),
    factorUmbral: Number(p.factorUmbral),
    minReportes: p.minReportes,
    reporteCodigoPublico: p.reporte?.codigoPublico ?? null,
    fechaCreacion: p.fechaCreacion,
  }));
}

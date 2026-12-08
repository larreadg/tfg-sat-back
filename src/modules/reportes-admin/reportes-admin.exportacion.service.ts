import { TipoPregunta } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { BadRequestError } from '../../shared/utils/errors';
import { registrarAuditoria } from '../auditoria/auditoria.registro';
import { CODIGO_PREGUNTA_FUENTE, clasificarFuente } from '../../shared/fuente-agua';
import { filaCsv, redondear } from '../analisis/analisis.vigilancia';
import { resolverPeriodo } from '../analisis/analisis.service';
import { claveSeudonimo, fechaAHora, idFilaExportacion, seudonimoReportante } from './reportes-admin.seudonimo';
import { ExportarReportesQuery } from './reportes-admin.validation';

/**
 * Tope de filas de una exportacion. Mas que eso es un volcado de la base, no un
 * analisis, y se arma entero en memoria: se pide acotar el rango.
 */
export const MAX_FILAS_EXPORTACION = 20_000;

/** 3 decimales ~ 110 m: ubica la cuadra, no la casa (B4.6). */
const DECIMALES_COORDENADA = 3;

export interface ArchivoCsv {
  nombre: string;
  contenido: string;
  filas: number;
}

/**
 * CSV de reportes para analisis externo (epidemiologia, tesis, ONG), sin PII.
 *
 * Lo que NO sale, a proposito:
 *   - el telefono, ni el id del ciudadano: va un seudonimo estable (HMAC);
 *   - el `codigoPublico` (va una clave de fila HMAC) ni la hora exacta (va a la
 *     hora): los dos permiten volver al reporte desde el panel o la bitacora;
 *   - la `descripcion`: es texto libre y la gente escribe su nombre, su
 *     direccion o la del vecino. No hay forma segura de limpiarlo;
 *   - la calle y la direccion geocodificadas, y la coordenada GPS cruda;
 *   - las fotos.
 * Lo que si: la coordenada redondeada, distrito y barrio, y las respuestas como
 * CODIGOS de opcion (estables entre versiones; el texto se puede reescribir).
 */
export async function exportarReportesCsv(filtros: ExportarReportesQuery): Promise<ArchivoCsv> {
  // Mismo periodo por defecto que el panel de analisis (ultimos 30 dias): el
  // boton exporta "lo que se esta mirando", y sin rango la pantalla dice
  // "Ultimos 30 dias". Antes, sin rango, salia todo el historico.
  const { desde, hasta } = resolverPeriodo(filtros);
  const where = { fechaCreacion: { gte: desde, lte: hasta } };

  const total = await prisma.reporte.count({ where });
  if (total > MAX_FILAS_EXPORTACION) {
    throw new BadRequestError(
      `El periodo tiene ${total} reportes; el maximo por exportacion es ${MAX_FILAS_EXPORTACION}. Acota el rango de fechas.`,
    );
  }

  const reportes = await prisma.reporte.findMany({
    where,
    orderBy: { fechaCreacion: 'asc' },
    select: {
      id: true,
      canal: true,
      fechaCreacion: true,
      latitud: true,
      longitud: true,
      departamento: true,
      distrito: true,
      barrio: true,
      nivelPreliminar: true,
      criticidad: true,
      usuarioCiudadanoId: true,
      encuesta: { select: { version: true } },
      evaluacionIa: {
        select: { estado: true, riesgoScore: true, categoriaProbable: true, coherenciaFotos: true },
      },
      respuestas: {
        where: { pregunta: { tipo: { not: TipoPregunta.FOTO } } },
        select: {
          preguntaId: true,
          pregunta: { select: { codigo: true } },
          opciones: { select: { preguntaOpcion: { select: { id: true, codigo: true, orden: true } } } },
        },
      },
    },
  });

  // Una columna por pregunta respondida en el periodo, por codigo. Las preguntas
  // sin codigo (v1) se nombran por id para no perderlas.
  const columnaDe = (respuesta: { preguntaId: number; pregunta: { codigo: string | null } }) =>
    respuesta.pregunta.codigo ?? `PREGUNTA_${respuesta.preguntaId}`;
  const columnasPreguntas = [
    ...new Set(reportes.flatMap((reporte) => reporte.respuestas.map(columnaDe))),
  ].sort();

  const encabezado = [
    'fila',
    'fecha_hora_utc',
    'canal',
    'encuesta_version',
    'reportante',
    'departamento',
    'distrito',
    'barrio',
    'latitud_aprox',
    'longitud_aprox',
    'nivel_preliminar',
    'criticidad',
    'ia_estado',
    'ia_riesgo',
    'ia_categoria',
    'ia_coherencia_fotos',
    'fuente',
    'tipo_sistema',
    'categoria_jmp',
    ...columnasPreguntas.map((codigo) => codigo.toLowerCase()),
  ];

  const clave = claveSeudonimo(env.jwtSecret);
  const lineas = [filaCsv(encabezado)];

  for (const reporte of reportes) {
    const porColumna = new Map<string, string>();
    for (const respuesta of reporte.respuestas) {
      const codigos = respuesta.opciones
        .map(({ preguntaOpcion }) => preguntaOpcion)
        .sort((a, b) => a.orden - b.orden)
        .map((opcion) => opcion.codigo ?? `OPCION_${opcion.id}`);
      porColumna.set(columnaDe(respuesta), codigos.join('|'));
    }

    const fuenteCodigo = porColumna.get(CODIGO_PREGUNTA_FUENTE)?.split('|')[0] ?? null;
    const fuente = fuenteCodigo ? clasificarFuente(fuenteCodigo) : null;
    const ia = reporte.evaluacionIa;

    lineas.push(
      filaCsv([
        idFilaExportacion(reporte.id, clave),
        fechaAHora(reporte.fechaCreacion),
        reporte.canal,
        reporte.encuesta.version,
        seudonimoReportante(reporte.usuarioCiudadanoId, clave),
        reporte.departamento,
        reporte.distrito,
        reporte.barrio,
        redondear(reporte.latitud, DECIMALES_COORDENADA),
        redondear(reporte.longitud, DECIMALES_COORDENADA),
        reporte.nivelPreliminar,
        reporte.criticidad == null ? null : Number(reporte.criticidad),
        ia?.estado ?? 'PENDIENTE',
        ia?.riesgoScore ?? null,
        ia?.categoriaProbable ?? null,
        ia?.coherenciaFotos ?? null,
        fuenteCodigo,
        fuente?.tipoSistema ?? null,
        fuente?.categoriaJmp ?? null,
        ...columnasPreguntas.map((columna) => porColumna.get(columna) ?? null),
      ]),
    );
  }

  const nombre = `aguard-reportes-${diaLocal(desde)}-${diaLocal(hasta)}.csv`;

  // Una LECTURA que se audita: saca datos del sistema en bloque. Quien se llevo
  // que periodo es justo lo que un auditor viene a preguntar.
  registrarAuditoria({
    accion: 'REPORTE_EXPORTAR',
    descripcion: `Exporto ${reportes.length} reportes anonimizados (${nombre})`,
    metadatos: {
      desde: desde.toISOString(),
      hasta: hasta.toISOString(),
      filas: reportes.length,
      columnas: encabezado.length,
    },
  });

  // BOM para que Excel abra el UTF-8 con tildes; CRLF como pide RFC 4180.
  return { nombre, contenido: `﻿${lineas.join('\r\n')}\r\n`, filas: reportes.length };
}

/**
 * `YYYYMMDD` en la hora local del servidor (la de Paraguay en Docker), no en UTC:
 * el front manda el fin del dia local (23:59 -03), que en UTC ya es el dia
 * siguiente y daba un nombre de archivo corrido un dia.
 */
function diaLocal(fecha: Date): string {
  const mes = `${fecha.getMonth() + 1}`.padStart(2, '0');
  const dia = `${fecha.getDate()}`.padStart(2, '0');
  return `${fecha.getFullYear()}${mes}${dia}`;
}

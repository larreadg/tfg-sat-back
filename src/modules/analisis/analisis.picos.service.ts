import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { emitir } from '../webhooks/webhooks.despachador';
import { contextoPicoReportes } from '../webhooks/webhooks.payloads';
import { SEMANAS_BASE, evaluarPico, lunesDeLaSemana } from './analisis.vigilancia';

/**
 * Deteccion de picos por distrito (B4.5, NHMRC / caso Milwaukee): corre en el
 * pipeline post-reporte, apenas el reporte queda geocodificado.
 *
 * Ventana = los 7 dias previos a ahora; base = las 8 semanas anteriores a la
 * ventana. Se cuentan REPORTES (no personas): un pico de volumen es justamente
 * lo que se busca, y el antiabuso ya limita cuantos manda una misma persona.
 *
 * Se registra (y se avisa) UNA vez por distrito y semana: la restriccion unica
 * de `PicoReportes` es la que deduplica, asi que dos reportes simultaneos no
 * pueden mandar dos avisos. Ademas se salta si el distrito ya tuvo un pico en
 * los ultimos 7 dias: la ventana es movil y la semana es de calendario, asi que
 * sin eso una suba que se detecta el domingo se volvia a avisar el lunes (misma
 * ventana, semana nueva).
 *
 * Nunca tira: un fallo aca no puede afectar el envio del ciudadano.
 */

const MS_POR_DIA = 24 * 60 * 60 * 1000;
const ZONA_HORARIA = 'America/Asuncion';
const DEFAULTS = { factor: 2, minimo: 5 };

/** `YYYY-MM-DD` de una fecha en la hora local de Paraguay. */
function fechaLocal(fecha: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA }).format(fecha);
}

async function parametrosPico(): Promise<{ factor: number; minimo: number }> {
  const config = await prisma.configuracionCriticidad.findFirst({
    where: { activa: true },
    select: { picoFactor: true, picoMinReportes: true },
  });
  return {
    factor: config ? Number(config.picoFactor) : DEFAULTS.factor,
    minimo: config?.picoMinReportes ?? DEFAULTS.minimo,
  };
}

export async function evaluarPicoDeReporte(reporteId: number): Promise<void> {
  try {
    const reporte = await prisma.reporte.findUnique({
      where: { id: reporteId },
      select: { departamento: true, distrito: true },
    });
    if (!reporte?.distrito) {
      return;
    }
    const departamento = reporte.departamento ?? '';
    const ahora = new Date();
    const semana = lunesDeLaSemana(fechaLocal(ahora));
    const inicioVentana = new Date(ahora.getTime() - 7 * MS_POR_DIA);

    // Barato: si ya hubo pico esta semana, o en los ultimos 7 dias (la misma
    // suba vista desde la semana siguiente), no hace falta contar nada.
    const yaRegistrado = await prisma.picoReportes.findFirst({
      where: {
        departamento,
        distrito: reporte.distrito,
        OR: [{ semana: new Date(`${semana}T00:00:00Z`) }, { fechaCreacion: { gte: inicioVentana } }],
      },
      select: { id: true },
    });
    if (yaRegistrado) {
      return;
    }

    const inicioBase = new Date(inicioVentana.getTime() - SEMANAS_BASE * 7 * MS_POR_DIA);
    const zona = { departamento: reporte.departamento, distrito: reporte.distrito };

    const [ventana, base, params] = await Promise.all([
      prisma.reporte.count({ where: { ...zona, fechaCreacion: { gte: inicioVentana, lte: ahora } } }),
      prisma.reporte.count({ where: { ...zona, fechaCreacion: { gte: inicioBase, lt: inicioVentana } } }),
      parametrosPico(),
    ]);

    const evaluacion = evaluarPico(ventana, base, params.factor, params.minimo);
    if (!evaluacion.esPico) {
      return;
    }

    let pico;
    try {
      pico = await prisma.picoReportes.create({
        data: {
          departamento,
          distrito: reporte.distrito,
          semana: new Date(`${semana}T00:00:00Z`),
          reportesVentana: ventana,
          mediaBase: evaluacion.mediaBase,
          factorUmbral: params.factor,
          minReportes: params.minimo,
          reporteId,
        },
      });
    } catch (err) {
      // Otro reporte del mismo distrito lo registro en paralelo: ya se aviso.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return;
      }
      throw err;
    }

    void emitir(
      contextoPicoReportes({
        id: pico.id,
        departamento: reporte.departamento,
        distrito: reporte.distrito,
        semana,
        reportesVentana: ventana,
        mediaBase: evaluacion.mediaBase,
        razon: evaluacion.razon,
        factorUmbral: params.factor,
        minReportes: params.minimo,
      }),
    );
  } catch (err) {
    console.error(`[picos] Error evaluando el pico del reporte ${reporteId}`, err);
  }
}

import { EstadoAlerta, EstadoEvaluacionIa, Prisma, ResultadoVerificacion, TipoSistemaAgua } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { distanciaHaversineMetros } from '../../shared/utils/geo';
import { ParametrosGeo, obtenerParametrosGeo } from '../../shared/services/config-geo.service';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/utils/errors';
import {
  esResultadoValido,
  esTransicionValida,
  etiquetaEstado,
  etiquetaResultado,
  requiereResultado,
} from './alertas.estado';
import {
  AlertaDetalleDTO,
  AlertaListItemDTO,
  AlertaReporteDTO,
  AlertasListadoDTO,
  DerivacionSugeridaDTO,
  OrigenAlerta,
  UbicacionAlerta,
} from './alertas.types';
import { ListarAlertasQuery } from './alertas.validation';
import { resumirSeguimiento } from './alertas.seguimiento.service';
import { emitir } from '../webhooks/webhooks.despachador';
import { registrarAuditoria } from '../auditoria/auditoria.registro';
import { organismoActivo, resumenOrganismo } from '../organismos/organismos.service';
import { ReporteParaDerivar, sugerirDerivacion } from '../organismos/organismos.derivacion';
import { CODIGO_PREGUNTA_FUENTE } from '../../shared/fuente-agua';
import { perteneceAlGrupo } from '../../shared/agrupamiento';
import { clasificarReportes } from '../../shared/services/agrupamiento.service';
import {
  contextoAlertaCreada,
  contextoAlertaEscalada,
  contextoAlertaEstadoCambiado,
  DatosAlerta,
} from '../webhooks/webhooks.payloads';

/** Nivel a partir del cual un reporte/punto genera alerta (ERS §5.3, §5.4). */
export const NIVEL_MINIMO_ALERTA = 2;

const ESTADOS_ACTIVOS: EstadoAlerta[] = [EstadoAlerta.NUEVA, EstadoAlerta.EN_REVISION];

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Pasa una alerta (+ el contexto que trae el llamador) a los datos del webhook. */
function datosWebhook(
  alerta: { id: number; nivel: number; motivo: string; estado: EstadoAlerta },
  u: UbicacionAlerta,
): DatosAlerta {
  return {
    id: alerta.id,
    nivel: alerta.nivel,
    motivo: alerta.motivo,
    estado: alerta.estado,
    latitud: u.latitud,
    longitud: u.longitud,
    origen: u.puntoCriticoId != null ? 'PUNTO_CRITICO' : 'REPORTE',
    reporteCodigoPublico: u.reporteCodigoPublico ?? null,
    puntoCriticoId: u.puntoCriticoId ?? null,
    ubicacion: u.ubicacionLegible ?? null,
  };
}

/**
 * Crea una alerta para una ubicacion o, si ya hay una alerta ACTIVA dentro del
 * radio y la ventana (ERS §5.4, deduplicacion), la actualiza (nivel = maximo,
 * motivo) sin duplicar. Si la ubicacion corresponde a un punto critico y la
 * alerta encontrada aun no lo referencia, se consolida el vinculo hacia el punto.
 * No lanza: se ejecuta en el pipeline post-reporte y no debe romperlo.
 */
/** Etiqueta del actor SISTEMA para todo lo que escribe el pipeline post-reporte. */
const ACTOR_PIPELINE = 'pipeline-criticidad';

export async function sincronizarAlerta(u: UbicacionAlerta, params: ParametrosGeo): Promise<void> {
  try {
    const existente = await buscarAlertaActivaCercana(
      u.latitud,
      u.longitud,
      params.radioMetros,
      params.ventanaDias,
      u.puntoCriticoId ?? null,
    );

    if (existente) {
      const consolidarPunto = u.puntoCriticoId != null && existente.puntoCriticoId == null;
      const nivelNuevo = Math.max(existente.nivel, u.nivel);
      const actualizada = await prisma.alerta.update({
        where: { id: existente.id },
        data: {
          nivel: nivelNuevo,
          motivo: u.motivo,
          ...(consolidarPunto ? { puntoCriticoId: u.puntoCriticoId, reporteId: null } : {}),
        },
      });

      // Solo si realmente ESCALO. La deduplicacion tambien entra por aca cuando
      // llega otro reporte del mismo nivel o menor, y avisar en ese caso seria
      // ruido: nada empeoro.
      if (nivelNuevo > existente.nivel) {
        void emitir(contextoAlertaEscalada(datosWebhook(actualizada, u), existente.nivel));
        // Solo la escalada se audita, con el mismo criterio que el webhook: la
        // deduplicacion que no sube el nivel es el caso NORMAL (llega otro reporte
        // de la misma cuadra) y anotarla llenaria la bitacora de filas donde no
        // cambio nada.
        registrarAuditoria({
          accion: 'ALERTA_ESCALAR',
          entidadId: actualizada.id,
          descripcion: `La alerta #${actualizada.id} escalo de nivel ${existente.nivel} a ${nivelNuevo}`,
          actor: { tipo: 'SISTEMA', etiqueta: ACTOR_PIPELINE },
          datosPrevios: { nivel: existente.nivel, motivo: existente.motivo },
          datosNuevos: { nivel: nivelNuevo, motivo: actualizada.motivo },
          metadatos: { reporteCodigoPublico: u.reporteCodigoPublico ?? null },
        });
      }
      return;
    }

    const creada = await prisma.alerta.create({
      data: {
        // reporteId XOR puntoCriticoId (ERS §4.4): si viene punto, prevalece.
        reporteId: u.puntoCriticoId != null ? null : u.reporteId ?? null,
        puntoCriticoId: u.puntoCriticoId ?? null,
        nivel: u.nivel,
        estado: EstadoAlerta.NUEVA,
        motivo: u.motivo,
      },
    });

    // `void`: no se espera la entrega. Un proveedor de correo lento o una URL caida no pueden
    // sumarse al tiempo del pipeline post-reporte, y `emitir` nunca tira.
    void emitir(contextoAlertaCreada(datosWebhook(creada, u)));

    // Actor SISTEMA: la alerta la genera el pipeline post-reporte, no una persona.
    // El reporte que la disparo queda en los metadatos por `codigoPublico`, que no
    // es PII (el telefono si lo seria).
    registrarAuditoria({
      accion: 'ALERTA_CREAR',
      entidadId: creada.id,
      descripcion: `Se genero la alerta #${creada.id} de nivel ${creada.nivel}`,
      actor: { tipo: 'SISTEMA', etiqueta: ACTOR_PIPELINE },
      datosNuevos: {
        id: creada.id,
        nivel: creada.nivel,
        estado: creada.estado,
        motivo: creada.motivo,
        origen: u.puntoCriticoId != null ? 'PUNTO_CRITICO' : 'REPORTE',
        reporteCodigoPublico: u.reporteCodigoPublico ?? null,
        puntoCriticoId: u.puntoCriticoId ?? null,
        ubicacion: u.ubicacionLegible ?? null,
      },
    });
  } catch (err) {
    console.error('[alertas] Error sincronizando alerta', err);
  }
}

/**
 * Genera (o deduplica) una alerta a partir de un reporte que alcanzo Nivel >= 2.
 * El motivo no incluye PII (usa `codigoPublico`, no el telefono).
 */
export async function generarAlertaDeReporte(reporteId: number, params: ParametrosGeo): Promise<void> {
  try {
    const reporte = await prisma.reporte.findUnique({
      where: { id: reporteId },
      select: {
        id: true,
        codigoPublico: true,
        latitud: true,
        longitud: true,
        nivelPreliminar: true,
        criticidad: true,
        // Solo para el payload del webhook: el aviso es mucho mas util con la
        // ubicacion legible que con un par de coordenadas.
        departamento: true,
        distrito: true,
        barrio: true,
      },
    });

    if (!reporte || reporte.nivelPreliminar == null || reporte.nivelPreliminar < NIVEL_MINIMO_ALERTA) {
      return;
    }

    const criticidadTexto =
      reporte.criticidad != null ? ` (criticidad ${Number(reporte.criticidad).toFixed(2)})` : '';
    const motivo = `Reporte ${reporte.codigoPublico} alcanzo Nivel ${reporte.nivelPreliminar}${criticidadTexto}.`;

    const ubicacionLegible =
      [reporte.barrio, reporte.distrito, reporte.departamento].filter(Boolean).join(', ') || null;

    await sincronizarAlerta(
      {
        latitud: reporte.latitud,
        longitud: reporte.longitud,
        nivel: reporte.nivelPreliminar,
        motivo,
        reporteId: reporte.id,
        reporteCodigoPublico: reporte.codigoPublico,
        ubicacionLegible,
      },
      params,
    );
  } catch (err) {
    console.error(`[alertas] Error generando alerta del reporte ${reporteId}`, err);
  }
}

/**
 * Transiciona el estado de una alerta validando la maquina de estados (ERS §5.4)
 * y registrando un `CambioEstadoAlerta` (auditoria). A diferencia del pipeline
 * automatico, esta operacion es a pedido de un usuario: LANZA ante entradas
 * invalidas para que el controller devuelva 4xx.
 */
export async function cambiarEstadoAlerta(
  alertaId: number,
  estadoNuevo: EstadoAlerta,
  usuarioId: number,
  observacion?: string,
  resultadoVerificacion?: ResultadoVerificacion,
  organismoId?: number,
) {
  const alerta = await prisma.alerta.findUnique({ where: { id: alertaId } });
  if (!alerta) {
    throw new NotFoundError('No encontramos esa alerta.');
  }
  if (alerta.estado === estadoNuevo) {
    throw new BadRequestError('La alerta ya se encuentra en ese estado.');
  }
  if (!esTransicionValida(alerta.estado, estadoNuevo)) {
    throw new ConflictError(
      `Una alerta en "${etiquetaEstado(alerta.estado)}" no puede pasar a "${etiquetaEstado(estadoNuevo)}".`,
    );
  }
  // Despues de la maquina de estados: una transicion invalida es un 409 aunque
  // ademas falte el resultado.
  if (requiereResultado(estadoNuevo)) {
    if (!resultadoVerificacion) {
      throw new BadRequestError(
        `Para pasar la alerta a "${etiquetaEstado(estadoNuevo)}" indica el resultado de la verificacion.`,
      );
    }
    if (!esResultadoValido(estadoNuevo, resultadoVerificacion)) {
      throw new BadRequestError(
        `"${etiquetaResultado(resultadoVerificacion)}" no es un resultado valido para una alerta "${etiquetaEstado(estadoNuevo)}".`,
      );
    }
  } else if (resultadoVerificacion) {
    throw new BadRequestError('El resultado de la verificacion solo se indica al cerrar o descartar la alerta.');
  }
  // Derivar es derivar A ALGUIEN (B3.3): sin organismo la alerta quedaria
  // "derivada" sin que nadie la tenga, y el organismo no la veria (B3.6).
  let organismo: { id: number; nombre: string; sigla: string } | null = null;
  if (estadoNuevo === EstadoAlerta.DERIVADA) {
    if (!organismoId) {
      throw new BadRequestError('Para derivar la alerta indica a que organismo.');
    }
    organismo = await organismoActivo(organismoId);
  } else if (organismoId) {
    throw new BadRequestError('El organismo solo se indica al derivar la alerta.');
  }

  const actualizada = await prisma.$transaction(async (tx) => {
    // Condicionado al estado que se valido arriba: si otra persona la movio
    // entretanto (dos cierres a la vez), no se pisa su resultado ni se duplica el
    // historial. `updateMany` porque `update` no admite condiciones que no sean unicas.
    const { count } = await tx.alerta.updateMany({
      where: { id: alertaId, estado: alerta.estado },
      data: {
        estado: estadoNuevo,
        resultadoVerificacion: resultadoVerificacion ?? null,
        // Solo DERIVADA lo cambia. En los demas estados se conserva: una alerta
        // derivada a DIGESA y despues cerrada sigue siendo "de DIGESA".
        ...(organismo && { organismoId: organismo.id }),
      },
    });
    if (count === 0) {
      throw new ConflictError('Otra persona cambio el estado de esta alerta recien. Actualiza y volve a intentar.');
    }
    const resultado = await tx.alerta.findUniqueOrThrow({ where: { id: alertaId } });
    await tx.cambioEstadoAlerta.create({
      data: {
        alertaId,
        estadoAnterior: alerta.estado,
        estadoNuevo,
        usuarioId,
        observacion: observacion ?? null,
        resultadoVerificacion: resultadoVerificacion ?? null,
        organismoId: organismo?.id ?? null,
      },
    });
    return resultado;
  });

  // Fuera de la transaccion: el aviso no debe poder abortar el cambio de estado ni
  // mantener la transaccion abierta mientras se habla con el proveedor de correo o una URL.
  void notificarCambioEstado(actualizada, alerta.estado, usuarioId, observacion ?? null);

  // El `CambioEstadoAlerta` de la transaccion es la trazabilidad del DOMINIO (lo
  // que el panel muestra en la linea de tiempo de la alerta). Esta entrada es la
  // de AUDITORIA: suma IP, user-agent y actor, y vive en la misma bitacora que
  // todo lo demas. Son dos cosas distintas con la misma fuente, no un duplicado.
  registrarAuditoria({
    accion: 'ALERTA_ESTADO_CAMBIAR',
    entidadId: alertaId,
    descripcion: `Paso la alerta #${alertaId} de "${etiquetaEstado(alerta.estado)}" a "${etiquetaEstado(estadoNuevo)}"`,
    datosPrevios: { estado: alerta.estado },
    datosNuevos: {
      estado: estadoNuevo,
      resultadoVerificacion: resultadoVerificacion ?? null,
      ...(organismo && { organismoId: organismo.id, organismo: organismo.sigla }),
    },
    // La observacion es texto libre que escribio el analista: es parte de la
    // decision y por eso se guarda, saneada como todo lo demas.
    metadatos: { observacion: observacion ?? null, nivel: alerta.nivel },
  });

  return actualizada;
}

/**
 * Emision del evento de cambio de estado. Necesita datos que el update no devuelve
 * (el nombre del analista, la ubicacion del reporte de origen), asi que consulta por
 * su cuenta. Separada en su propia funcion para no ensuciar la operacion de dominio
 * y porque, al ir con `void`, cualquier error suyo tiene que morir aca adentro.
 */
async function notificarCambioEstado(
  alerta: {
    id: number;
    nivel: number;
    motivo: string;
    estado: EstadoAlerta;
    resultadoVerificacion: ResultadoVerificacion | null;
    reporteId: number | null;
    puntoCriticoId: number | null;
    organismoId: number | null;
  },
  estadoAnterior: EstadoAlerta,
  usuarioId: number,
  observacion: string | null,
): Promise<void> {
  try {
    const [usuario, reporte, punto, organismo] = await Promise.all([
      prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: { persona: { select: { nombres: true, apellidos: true } } },
      }),
      alerta.reporteId
        ? prisma.reporte.findUnique({
            where: { id: alerta.reporteId },
            select: {
              codigoPublico: true,
              latitud: true,
              longitud: true,
              departamento: true,
              distrito: true,
              barrio: true,
            },
          })
        : Promise.resolve(null),
      alerta.puntoCriticoId
        ? prisma.puntoCritico.findUnique({
            where: { id: alerta.puntoCriticoId },
            select: { latitudCentro: true, longitudCentro: true },
          })
        : Promise.resolve(null),
      alerta.organismoId
        ? prisma.organismo.findUnique({
            where: { id: alerta.organismoId },
            select: { id: true, nombre: true, sigla: true, correoContacto: true },
          })
        : Promise.resolve(null),
    ]);

    const analista = usuario
      ? `${usuario.persona.nombres} ${usuario.persona.apellidos}`.trim()
      : 'usuario desconocido';

    void emitir(
      contextoAlertaEstadoCambiado(
        {
          id: alerta.id,
          nivel: alerta.nivel,
          motivo: alerta.motivo,
          estado: alerta.estado,
          latitud: reporte?.latitud ?? punto?.latitudCentro ?? 0,
          longitud: reporte?.longitud ?? punto?.longitudCentro ?? 0,
          origen: alerta.puntoCriticoId != null ? 'PUNTO_CRITICO' : 'REPORTE',
          reporteCodigoPublico: reporte?.codigoPublico ?? null,
          puntoCriticoId: alerta.puntoCriticoId,
          ubicacion:
            [reporte?.barrio, reporte?.distrito, reporte?.departamento].filter(Boolean).join(', ') || null,
        },
        {
          estadoAnterior,
          estadoNuevo: alerta.estado,
          observacion,
          analista,
          resultadoVerificacion: alerta.resultadoVerificacion,
          organismo,
        },
      ),
    );
  } catch (err) {
    console.error(`[alertas] Error notificando el cambio de estado de la alerta ${alerta.id}`, err);
  }
}

/**
 * `organismoDelUsuario`: el organismo al que pertenece quien consulta. Con valor,
 * solo ve lo derivado a ese organismo y el filtro `organismoId` de la query no
 * puede ampliarlo (B3.6).
 */
export async function listarAlertas(
  filtros: ListarAlertasQuery,
  organismoDelUsuario: number | null = null,
): Promise<AlertasListadoDTO> {
  const where: Prisma.AlertaWhereInput = {};
  if (organismoDelUsuario !== null) {
    where.organismoId = organismoDelUsuario;
  } else if (filtros.organismoId !== undefined) {
    where.organismoId = filtros.organismoId;
  }
  if (filtros.estado) {
    where.estado = filtros.estado;
  } else if (filtros.activas) {
    where.estado = { in: ESTADOS_ACTIVOS };
  }
  if (filtros.nivel !== undefined) {
    where.nivel = filtros.nivel;
  }
  if (filtros.desde || filtros.hasta) {
    where.fechaCreacion = { gte: filtros.desde, lte: filtros.hasta };
  }

  const { page, pageSize } = filtros;
  const [total, alertas] = await prisma.$transaction([
    prisma.alerta.count({ where }),
    prisma.alerta.findMany({
      where,
      orderBy: [{ nivel: 'desc' }, { fechaCreacion: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        reporte: { select: { id: true, codigoPublico: true, latitud: true, longitud: true } },
        puntoCritico: {
          select: { id: true, latitudCentro: true, longitudCentro: true, cantidadReportes: true },
        },
        organismo: { select: { id: true, nombre: true, sigla: true } },
      },
    }),
  ]);

  const items: AlertaListItemDTO[] = alertas.map((a) => ({
    id: a.id,
    nivel: a.nivel,
    estado: a.estado,
    resultadoVerificacion: a.resultadoVerificacion,
    motivo: a.motivo,
    fechaCreacion: a.fechaCreacion,
    fechaActualizacion: a.fechaActualizacion,
    reporte: a.reporte,
    organismo: resumenOrganismo(a.organismo),
    puntoCritico: a.puntoCritico,
  }));

  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/**
 * Detalle de una alerta con los reportes que la componen (RF-17). El grupo son
 * los reportes dentro del area y la ventana de la alerta:
 *
 *  - Origen PUNTO_CRITICO: centro/radio/ventana son los del propio `PuntoCritico`,
 *    es decir exactamente el grupo que lo consolido (ERS §5.5).
 *  - Origen REPORTE: centro = el reporte, radio/ventana = los parametros geo
 *    vigentes. Incluye a los vecinos porque la alerta pudo deduplicar reportes
 *    posteriores dentro de ese mismo radio (ERS §5.4), y el analista necesita
 *    verlos para decidir.
 *
 * Los reportes se numeran 1..N por fecha ascendente (`orden`): ese numero es el
 * pin del mapa y no cambia entre llamadas mientras no entren reportes nuevos.
 */
export async function obtenerAlertaDetalle(alertaId: number): Promise<AlertaDetalleDTO> {
  const alerta = await prisma.alerta.findUnique({
    where: { id: alertaId },
    include: {
      reporte: { select: { id: true, codigoPublico: true, latitud: true, longitud: true, fechaCreacion: true } },
      puntoCritico: true,
      organismo: { select: { id: true, nombre: true, sigla: true } },
    },
  });

  if (!alerta) {
    throw new NotFoundError('No encontramos esa alerta.');
  }

  const { origen, centro, radioMetros, ventanaInicio, ventanaFin } = areaDeAlerta(
    alerta,
    await obtenerParametrosGeo(),
  );

  const delArea =
    centro && ventanaInicio && ventanaFin
      ? await reportesDelArea(centro, radioMetros, ventanaInicio, ventanaFin, alerta.reporteId)
      : [];
  const reportes = alerta.puntoCritico ? await soloDelPunto(delArea, alerta.puntoCritico.tipoSistema) : delArea;

  // Contadores de las pestañas del modal (comentarios, archivos, tareas). Van
  // aca para que abrir una alerta siga siendo UNA request.
  const seguimiento = await resumirSeguimiento(alertaId);

  return {
    id: alerta.id,
    nivel: alerta.nivel,
    estado: alerta.estado,
    resultadoVerificacion: alerta.resultadoVerificacion,
    motivo: alerta.motivo,
    fechaCreacion: alerta.fechaCreacion,
    fechaActualizacion: alerta.fechaActualizacion,
    seguimiento,
    organismo: resumenOrganismo(alerta.organismo),
    origen,
    centro,
    radioMetros,
    ventanaInicio,
    ventanaFin,
    reporte: alerta.reporte
      ? {
          id: alerta.reporte.id,
          codigoPublico: alerta.reporte.codigoPublico,
          latitud: alerta.reporte.latitud,
          longitud: alerta.reporte.longitud,
        }
      : null,
    puntoCritico: alerta.puntoCritico
      ? {
          id: alerta.puntoCritico.id,
          latitudCentro: alerta.puntoCritico.latitudCentro,
          longitudCentro: alerta.puntoCritico.longitudCentro,
          radioMetros: alerta.puntoCritico.radioMetros,
          cantidadReportes: alerta.puntoCritico.cantidadReportes,
          cantidadCiudadanos: alerta.puntoCritico.cantidadCiudadanos,
          tipoSistema: alerta.puntoCritico.tipoSistema,
          nivel: alerta.puntoCritico.nivel,
          estado: alerta.puntoCritico.estado,
          ventanaInicio: alerta.puntoCritico.ventanaInicio,
          ventanaFin: alerta.puntoCritico.ventanaFin,
        }
      : null,
    reportes,
  };
}

interface AreaAlerta {
  origen: OrigenAlerta | null;
  centro: { latitud: number; longitud: number } | null;
  radioMetros: number;
  ventanaInicio: Date | null;
  ventanaFin: Date | null;
}

/**
 * Centro, radio y ventana del grupo de una alerta:
 *  - Origen PUNTO_CRITICO: los del propio punto (el grupo que lo consolido).
 *  - Origen REPORTE: el reporte y los parametros geo vigentes.
 */
function areaDeAlerta(
  alerta: {
    fechaActualizacion: Date;
    reporte: { latitud: number; longitud: number; fechaCreacion: Date } | null;
    puntoCritico: {
      latitudCentro: number;
      longitudCentro: number;
      radioMetros: number;
      ventanaInicio: Date;
      ventanaFin: Date;
    } | null;
  },
  params: ParametrosGeo,
): AreaAlerta {
  if (alerta.puntoCritico) {
    return {
      origen: 'PUNTO_CRITICO',
      centro: { latitud: alerta.puntoCritico.latitudCentro, longitud: alerta.puntoCritico.longitudCentro },
      radioMetros: alerta.puntoCritico.radioMetros,
      ventanaInicio: alerta.puntoCritico.ventanaInicio,
      ventanaFin: alerta.puntoCritico.ventanaFin,
    };
  }
  if (alerta.reporte) {
    return {
      origen: 'REPORTE',
      centro: { latitud: alerta.reporte.latitud, longitud: alerta.reporte.longitud },
      radioMetros: params.radioMetros,
      ventanaInicio: new Date(alerta.reporte.fechaCreacion.getTime() - params.ventanaDias * MS_POR_DIA),
      // Hasta la ultima vez que la alerta se toco: la deduplicacion la actualiza.
      ventanaFin: alerta.fechaActualizacion,
    };
  }
  return { origen: null, centro: null, radioMetros: params.radioMetros, ventanaInicio: null, ventanaFin: null };
}

/**
 * A que organismo conviene derivar la alerta (B3.4). Es una SUGERENCIA para
 * preseleccionar el selector; la decision es del analista.
 *
 * Que reportes se miran: si la alerta nace de un reporte, solo ese (los vecinos
 * que ve el detalle pueden ser de otro sistema); si nace de un punto critico, el
 * grupo que lo consolido.
 */
export async function sugerirDerivacionAlerta(alertaId: number): Promise<DerivacionSugeridaDTO> {
  const alerta = await prisma.alerta.findUnique({
    where: { id: alertaId },
    include: {
      reporte: { select: { latitud: true, longitud: true, fechaCreacion: true } },
      puntoCritico: true,
    },
  });
  if (!alerta) {
    throw new NotFoundError('No encontramos esa alerta.');
  }

  let reporteIds: number[] = [];
  if (alerta.puntoCritico) {
    const area = areaDeAlerta(alerta, await obtenerParametrosGeo());
    if (area.centro && area.ventanaInicio && area.ventanaFin) {
      const delArea = await reportesDelArea(area.centro, area.radioMetros, area.ventanaInicio, area.ventanaFin, null);
      reporteIds = (await soloDelPunto(delArea, alerta.puntoCritico.tipoSistema)).map((r) => r.id);
    }
  } else if (alerta.reporteId) {
    reporteIds = [alerta.reporteId];
  }

  const sugerencia = sugerirDerivacion(await datosParaDerivar(reporteIds));
  const organismo = await prisma.organismo.findFirst({
    where: { sigla: sugerencia.sigla, activo: true },
    select: { id: true, nombre: true, sigla: true },
  });

  return {
    sigla: sugerencia.sigla,
    organismo: resumenOrganismo(organismo),
    motivo: sugerencia.motivo,
    reportesAnalizados: reporteIds.length,
  };
}

/**
 * De los reportes del area de un punto critico, los que forman su grupo (con
 * señal y del mismo tipo de sistema, `shared/agrupamiento.ts`). Sin esto el
 * detalle de la alerta de un punto de la red mostraba tambien los pozos de al
 * lado y los reportes sin señal, y la derivacion sugerida los contaba. Renumera
 * `orden`, que es el numero de cada pin en el mapa.
 */
async function soloDelPunto(
  reportes: AlertaReporteDTO[],
  tipoSistema: TipoSistemaAgua | null,
): Promise<AlertaReporteDTO[]> {
  const clasificacion = await clasificarReportes(reportes.map((r) => r.id));
  return reportes
    .filter((r) => {
      const c = clasificacion.get(r.id);
      return c !== undefined && perteneceAlGrupo(c, tipoSistema);
    })
    .map((r, indice) => ({ ...r, orden: indice + 1 }));
}

const CODIGO_PREGUNTA_MALESTAR = 'AGUA_MALESTAR';

/** Fuente (P-01) y malestar (P-07) de cada reporte, en una sola consulta. */
async function datosParaDerivar(reporteIds: readonly number[]): Promise<ReporteParaDerivar[]> {
  if (reporteIds.length === 0) {
    return [];
  }
  const respuestas = await prisma.respuesta.findMany({
    where: {
      reporteId: { in: [...reporteIds] },
      pregunta: { codigo: { in: [CODIGO_PREGUNTA_FUENTE, CODIGO_PREGUNTA_MALESTAR] } },
    },
    select: {
      reporteId: true,
      pregunta: { select: { codigo: true } },
      opciones: { select: { preguntaOpcion: { select: { codigo: true } } } },
    },
  });

  const porReporte = new Map<number, ReporteParaDerivar>(
    reporteIds.map((id) => [id, { fuenteCodigo: null, malestar: false }]),
  );
  for (const r of respuestas) {
    const datos = porReporte.get(r.reporteId);
    if (!datos) continue;
    const codigos = r.opciones.map((o) => o.preguntaOpcion.codigo);
    if (r.pregunta.codigo === CODIGO_PREGUNTA_FUENTE) {
      datos.fuenteCodigo = codigos[0] ?? null;
    } else if (codigos.includes('SI')) {
      datos.malestar = true;
    }
  }
  return [...porReporte.values()];
}

/**
 * Id que no existe (los ids empiezan en 1): filtrar por el es "ninguna alerta".
 * Es el alcance de un usuario ORGANISMO sin organismo asignado.
 */
const ALCANCE_VACIO = 0;

/**
 * Alcance por organismo (B3.6): si el usuario pertenece a un organismo, solo puede
 * abrir alertas derivadas a ese organismo. Se lee de la DB y no del token, para
 * que reasignar a alguien de organismo rija desde la proxima request.
 *
 * Falla CERRADO: un usuario con el rol ORGANISMO y sin organismo (por ejemplo, uno
 * cargado antes de exigirlo) no ve ninguna alerta, en lugar de verlas todas.
 * `null` = sin restriccion (ADMIN y cualquier otro usuario sin organismo).
 */
export async function organismoDelUsuario(usuarioId: number): Promise<number | null> {
  const usuario = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { organismoId: true, roles: { select: { rol: { select: { nombre: true } } } } },
  });
  if (!usuario) {
    return ALCANCE_VACIO;
  }
  if (usuario.organismoId !== null) {
    return usuario.organismoId;
  }
  return usuario.roles.some(({ rol }) => rol.nombre === 'ORGANISMO') ? ALCANCE_VACIO : null;
}

/**
 * Tira 404 (y no 403) si la alerta no es del organismo del usuario: para quien
 * no la puede ver, la alerta no existe. Sin organismo, no restringe.
 */
export async function asegurarAlcanceAlerta(alertaId: number, usuarioId: number): Promise<void> {
  const organismoId = await organismoDelUsuario(usuarioId);
  if (organismoId === null) {
    return;
  }
  const alerta = await prisma.alerta.findUnique({ where: { id: alertaId }, select: { organismoId: true } });
  if (!alerta || alerta.organismoId !== organismoId) {
    throw new NotFoundError('No encontramos esa alerta.');
  }
}

/**
 * Reportes dentro del circulo (Haversine en SQL, ERS §4.6) y de la ventana.
 *
 * OJO con el reparto de responsabilidades: el SQL crudo hace SOLO el filtro
 * geografico y la distancia. La ventana temporal la filtra Prisma a proposito:
 * pasar un `Date` como parametro de `$queryRaw` contra una columna `timestamp`
 * (sin zona) lo desplaza segun el timezone de la sesion de Postgres
 * (America/Asuncion) y recorta el grupo; el query builder de Prisma no. Mover
 * el `fechaCreacion` de vuelta al SQL crudo reintroduce ese bug.
 */
async function reportesDelArea(
  centro: { latitud: number; longitud: number },
  radioMetros: number,
  ventanaInicio: Date,
  ventanaFin: Date,
  reporteOrigenId: number | null,
): Promise<AlertaReporteDTO[]> {
  const filas = await prisma.$queryRaw<{ id: number; distancia: number }[]>`
    SELECT id,
           ROUND((6371000 * 2 * ASIN(SQRT(
             POWER(SIN(RADIANS(latitud - ${centro.latitud}) / 2), 2) +
             COS(RADIANS(${centro.latitud})) * COS(RADIANS(latitud)) *
             POWER(SIN(RADIANS(longitud - ${centro.longitud}) / 2), 2)
           )))::numeric)::int AS distancia
    FROM "Reporte"
    WHERE 6371000 * 2 * ASIN(SQRT(
            POWER(SIN(RADIANS(latitud - ${centro.latitud}) / 2), 2) +
            COS(RADIANS(${centro.latitud})) * COS(RADIANS(latitud)) *
            POWER(SIN(RADIANS(longitud - ${centro.longitud}) / 2), 2)
          )) <= ${radioMetros}
  `;

  if (filas.length === 0) {
    return [];
  }

  const distanciaPorId = new Map(filas.map((f) => [f.id, Number(f.distancia)]));

  // Orden por fecha ascendente: define la numeracion de los pines (`orden`).
  const reportes = await prisma.reporte.findMany({
    where: {
      id: { in: filas.map((f) => f.id) },
      fechaCreacion: { gte: ventanaInicio, lte: ventanaFin },
    },
    orderBy: { fechaCreacion: 'asc' },
    select: {
      id: true,
      codigoPublico: true,
      canal: true,
      fechaCreacion: true,
      latitud: true,
      longitud: true,
      nivelPreliminar: true,
      criticidad: true,
      evaluacionIa: { select: { estado: true, riesgoScore: true, resumen: true } },
      respuestas: { where: { archivos: { some: {} } }, take: 1, select: { id: true } },
    },
  });

  return reportes.map((reporte, indice) => {
    const evaluacion = reporte.evaluacionIa;
    return {
      orden: indice + 1,
      id: reporte.id,
      codigoPublico: reporte.codigoPublico,
      canal: reporte.canal,
      fecha: reporte.fechaCreacion,
      latitud: reporte.latitud,
      longitud: reporte.longitud,
      nivelPreliminar: reporte.nivelPreliminar,
      criticidad: reporte.criticidad == null ? null : Number(reporte.criticidad),
      estadoAnalisis: evaluacion?.estado ?? EstadoEvaluacionIa.PENDIENTE,
      riesgoScore: evaluacion?.riesgoScore ?? null,
      // El resumen solo tiene sentido con el analisis cerrado.
      resumenIa: evaluacion?.estado === EstadoEvaluacionIa.COMPLETADO ? evaluacion.resumen : null,
      tieneFotos: reporte.respuestas.length > 0,
      distanciaMetros: distanciaPorId.get(reporte.id) ?? 0,
      esOrigen: reporte.id === reporteOrigenId,
    };
  });
}

async function buscarAlertaActivaCercana(
  latitud: number,
  longitud: number,
  radioMetros: number,
  ventanaDias: number,
  puntoCriticoId: number | null,
) {
  const include = {
    reporte: { select: { latitud: true, longitud: true } },
    puntoCritico: { select: { latitudCentro: true, longitudCentro: true } },
  } as const;

  // La alerta de un punto critico es la de ESE punto: primero se busca por el
  // vinculo, sin ventana (el punto puede llevar mas dias activo que la ventana).
  if (puntoCriticoId != null) {
    const propia = await prisma.alerta.findFirst({
      where: { puntoCriticoId, estado: { in: ESTADOS_ACTIVOS } },
      orderBy: { fechaCreacion: 'desc' },
      include,
    });
    if (propia) {
      return propia;
    }
  }

  const desde = new Date(Date.now() - ventanaDias * 24 * 60 * 60 * 1000);
  const activas = await prisma.alerta.findMany({
    where: {
      estado: { in: ESTADOS_ACTIVOS },
      fechaCreacion: { gte: desde },
      // Un punto critico no absorbe la alerta de OTRO punto. Con
      // `agruparPorSistema` puede haber un punto de pozo y otro de red dentro del
      // radio: no comparten causa, asi que tampoco comparten alerta (si no, la de
      // la red tomaba el nivel y el motivo del pozo y seguia apuntando a la red).
      ...(puntoCriticoId != null && { puntoCriticoId: null }),
    },
    include,
  });

  for (const alerta of activas) {
    const loc = alerta.reporte
      ? { lat: alerta.reporte.latitud, lng: alerta.reporte.longitud }
      : alerta.puntoCritico
        ? { lat: alerta.puntoCritico.latitudCentro, lng: alerta.puntoCritico.longitudCentro }
        : null;

    if (loc && distanciaHaversineMetros(latitud, longitud, loc.lat, loc.lng) <= radioMetros) {
      return alerta;
    }
  }

  return null;
}

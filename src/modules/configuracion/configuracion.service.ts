import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { BadRequestError, NotFoundError } from '../../shared/utils/errors';
import { ActualizarConfiguracionBody } from './configuracion.validation';
import { correoDisponible } from '../../shared/services/email.service';
import { FactorCuestionario, PuntajesConfig } from '../criticidad/criticidad.types';
import { registrarAuditoria } from '../auditoria/auditoria.registro';
import {
  alcanceDeFactor,
  CRITICIDAD_MAX,
  type TipoPreguntaPuntuable,
} from '../criticidad/criticidad.engine';
import {
  ConfiguracionConAutor,
  ConfiguracionDTO,
  EstadoSistemaDTO,
  INCLUDE_AUTOR,
  ListarVersionesParams,
  ResultadoPaginado,
} from './configuracion.types';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function serializar(config: ConfiguracionConAutor): ConfiguracionDTO {
  const autor = config.usuarioCreacion;

  return {
    id: config.id,
    version: config.version,
    pesos: config.pesos,
    puntajes: config.puntajes,
    umbralesNivel: config.umbralesNivel,
    radioMetros: config.radioMetros,
    ventanaDias: config.ventanaDias,
    minReportes: config.minReportes,
    agruparPorSistema: config.agruparPorSistema,
    picoFactor: Number(config.picoFactor),
    picoMinReportes: config.picoMinReportes,
    limitesAntiabuso: config.limitesAntiabuso,
    bonusVulnerable: Number(config.bonusVulnerable),
    activa: config.activa,
    autor: autor
      ? {
          id: autor.id,
          nombreCompleto: `${autor.persona.nombres} ${autor.persona.apellidos}`.trim(),
          correoElectronico: autor.correoElectronico,
        }
      : null,
    fechaCreacion: config.fechaCreacion,
  };
}

export async function obtenerConfiguracionActiva(): Promise<ConfiguracionDTO> {
  const config = await prisma.configuracionCriticidad.findFirst({
    where: { activa: true },
    orderBy: { version: 'desc' },
    include: INCLUDE_AUTOR,
  });

  if (!config) {
    throw new NotFoundError('No hay una configuracion de criticidad activa.');
  }

  return serializar(config);
}

/**
 * Historial de versiones, de la mas nueva a la mas vieja. Es solo lectura: no
 * hay endpoint para reactivar una version vieja a proposito (ver
 * `crearNuevaVersion`), el panel la usa como plantilla para crear la siguiente.
 */
export async function listarVersiones(
  params: ListarVersionesParams,
): Promise<ResultadoPaginado<ConfiguracionDTO>> {
  const page = params.page && params.page > 0 ? Math.floor(params.page) : 1;
  const limit = params.limit && params.limit > 0 ? Math.min(Math.floor(params.limit), MAX_LIMIT) : DEFAULT_LIMIT;

  const [versiones, total] = await prisma.$transaction([
    prisma.configuracionCriticidad.findMany({
      orderBy: { version: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: INCLUDE_AUTOR,
    }),
    prisma.configuracionCriticidad.count(),
  ]);

  return {
    data: versiones.map(serializar),
    meta: { page, limit, total, totalPages: Math.max(Math.ceil(total / limit), 1) },
  };
}

export async function obtenerVersion(id: number): Promise<ConfiguracionDTO> {
  const config = await prisma.configuracionCriticidad.findUnique({
    where: { id },
    include: INCLUDE_AUTOR,
  });

  if (!config) {
    throw new NotFoundError('No encontramos esa version de la configuracion.');
  }

  return serializar(config);
}

/** Lo que la encuesta activa ofrece de una pregunta, en lo que le importa al motor. */
interface PreguntaDisponible {
  /** `ELECCION_MULTIPLE` permite marcar varias opciones, y entonces los puntajes suman. */
  tipo: TipoPreguntaPuntuable;
  opciones: Set<string>;
}

/**
 * Preguntas y opciones que ofrece la encuesta activa, para validar contra ellas las
 * reglas del motor. El `tipo` viene porque el alcance de un factor depende de el:
 * en `ELECCION_UNICA` la pregunta aporta su opcion mas alta, en `ELECCION_MULTIPLE`
 * la suma de todas.
 */
async function codigosDeEncuestaActiva(): Promise<Map<string, PreguntaDisponible> | null> {
  const encuesta = await prisma.encuesta.findFirst({
    where: { activo: true },
    orderBy: { version: 'desc' },
    select: {
      preguntas: {
        select: {
          pregunta: {
            select: { codigo: true, tipo: true, opciones: { select: { codigo: true } } },
          },
        },
      },
    },
  });

  if (!encuesta) {
    return null;
  }

  const mapa = new Map<string, PreguntaDisponible>();
  for (const { pregunta } of encuesta.preguntas) {
    if (!pregunta.codigo || pregunta.tipo === 'FOTO') {
      continue;
    }
    const opciones = new Set(
      pregunta.opciones.map((opcion) => opcion.codigo).filter((codigo): codigo is string => codigo !== null),
    );
    mapa.set(pregunta.codigo, { tipo: pregunta.tipo, opciones });
  }
  return mapa;
}

/**
 * Las reglas tienen que apuntar a preguntas y opciones que EXISTAN en la encuesta
 * activa. Una regla colgada no falla en runtime: el factor se queda sin aporte, se
 * renormaliza, y la criticidad baja sin que nadie se entere. Por eso se rechaza al
 * guardar, que es el unico momento en que hay alguien mirando.
 *
 * Si no hay encuesta activa no hay contra que validar y se deja pasar: el sistema
 * en ese estado tampoco puede recibir reportes.
 */
async function validarReglasContraEncuestaActiva(puntajes: PuntajesConfig): Promise<void> {
  const disponibles = await codigosDeEncuestaActiva();
  if (!disponibles) {
    return;
  }

  const problemas: string[] = [];

  const revisarPregunta = (preguntaCodigo: string, donde: string): PreguntaDisponible | null => {
    const pregunta = disponibles.get(preguntaCodigo);
    if (!pregunta) {
      problemas.push(`${donde}: la encuesta activa no tiene ninguna pregunta con codigo ${preguntaCodigo}.`);
      return null;
    }
    return pregunta;
  };

  for (const regla of puntajes.reglas) {
    const pregunta = revisarPregunta(regla.preguntaCodigo, `regla de ${regla.factor.toUpperCase()}`);
    if (!pregunta) {
      continue;
    }
    const { opciones } = pregunta;
    const desconocidas = Object.keys(regla.opciones).filter((codigo) => !opciones.has(codigo));
    if (desconocidas.length > 0) {
      problemas.push(
        `regla de ${regla.factor.toUpperCase()} (${regla.preguntaCodigo}): la pregunta no tiene las opciones ${desconocidas.join(', ')}.`,
      );
    }
  }

  for (const regla of puntajes.reglasEspeciales ?? []) {
    const donde = `regla especial "${regla.nombre}"`;
    const pregunta = revisarPregunta(regla.preguntaCodigo, donde);
    if (!pregunta) {
      continue;
    }
    const desconocidas = regla.opcionCodigos.filter((codigo) => !pregunta.opciones.has(codigo));
    if (desconocidas.length > 0) {
      problemas.push(
        `${donde} (${regla.preguntaCodigo}): la pregunta no tiene las opciones ${desconocidas.join(', ')}.`,
      );
    }
  }

  if (problemas.length > 0) {
    throw new BadRequestError(
      `La configuracion no coincide con la encuesta activa. ${problemas.join(' ')}`,
    );
  }

  // Recien con las referencias sanas tiene sentido medir el alcance: con una regla
  // colgada el numero no significaria nada.
  validarAlcanceDeFactores(puntajes, disponibles);
}

/**
 * Cada factor de cuestionario tiene que poder LLEGAR a `CRITICIDAD_MAX` con alguna
 * respuesta posible. Si su peor caso da 3, ese factor entra a la media ponderada con
 * su peso completo pero nunca puede llevar el reporte al rojo: el peso configurado
 * deja de significar lo que dice y el reporte mas grave posible queda subclasificado.
 * Nada falla en runtime, por eso se rechaza al guardar.
 *
 * Un factor SIN reglas no es un error: `evaluarReglas` lo deja en `null` y
 * `combinarFactores` renormaliza (es el estado de F5 hoy).
 */
function validarAlcanceDeFactores(
  puntajes: PuntajesConfig,
  disponibles: Map<string, PreguntaDisponible>,
): void {
  const tipos = new Map<string, TipoPreguntaPuntuable>(
    [...disponibles].map(([codigo, pregunta]) => [codigo, pregunta.tipo]),
  );

  // Los factores que aparecen en las reglas: los que no, estan apagados y no se
  // validan.
  const factores = [...new Set(puntajes.reglas.map((regla) => regla.factor))];
  const problemas: string[] = [];

  for (const factor of factores) {
    const reglas = puntajes.reglas.filter((regla) => regla.factor === factor);
    const modo = puntajes.factores?.[factor as FactorCuestionario]?.modo ?? 'suma';
    const alcance = alcanceDeFactor(reglas, modo, tipos);

    if (alcance !== null && alcance < CRITICIDAD_MAX) {
      problemas.push(
        `${factor.toUpperCase()} como maximo llega a ${alcance} de ${CRITICIDAD_MAX}: con esos puntajes ningun reporte puede alcanzar el tope del factor.`,
      );
    }
  }

  if (problemas.length > 0) {
    throw new BadRequestError(
      `Hay factores que no pueden llegar al maximo de la escala. ${problemas.join(' ')}`,
    );
  }
}

/**
 * Crea una NUEVA version de la configuracion (versionado inmutable, ERS §4.4):
 * desactiva las anteriores y activa la nueva, en una transaccion.
 */
export async function crearNuevaVersion(
  input: ActualizarConfiguracionBody,
  usuarioId: number,
): Promise<ConfiguracionDTO> {
  await validarReglasContraEncuestaActiva(input.puntajes as unknown as PuntajesConfig);

  const creada = await prisma.$transaction(async (tx) => {
    const ultima = await tx.configuracionCriticidad.findFirst({
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const nuevaVersion = (ultima?.version ?? 0) + 1;

    await tx.configuracionCriticidad.updateMany({ where: { activa: true }, data: { activa: false } });

    return tx.configuracionCriticidad.create({
      data: {
        version: nuevaVersion,
        pesos: input.pesos,
        puntajes: input.puntajes as Prisma.InputJsonValue,
        umbralesNivel: input.umbralesNivel,
        radioMetros: input.radioMetros,
        ventanaDias: input.ventanaDias,
        minReportes: input.minReportes,
        agruparPorSistema: input.agruparPorSistema,
        picoFactor: input.picoFactor,
        picoMinReportes: input.picoMinReportes,
        limitesAntiabuso: input.limitesAntiabuso,
        bonusVulnerable: input.bonusVulnerable,
        activa: true,
        usuarioCreacionId: usuarioId,
        usuarioActualizacionId: usuarioId,
      },
      include: INCLUDE_AUTOR,
    });
  });

  const dto = serializar(creada);

  registrarAuditoria({
    accion: 'CONFIGURACION_CRITICIDAD_VERSION_CREAR',
    entidadId: dto.id,
    descripcion: `Publico la version ${dto.version} de los parametros de criticidad`,
    // No hay `datosPrevios`: la version anterior NO se modifica (el versionado es
    // inmutable), sigue en la base y el panel la puede abrir por su propio id. Lo
    // que se guarda es que version quedo activa y cual dejo de estarlo.
    datosNuevos: {
      version: dto.version,
      pesos: dto.pesos,
      umbralesNivel: dto.umbralesNivel,
      radioMetros: dto.radioMetros,
      ventanaDias: dto.ventanaDias,
      minReportes: dto.minReportes,
      agruparPorSistema: dto.agruparPorSistema,
      picoFactor: dto.picoFactor,
      picoMinReportes: dto.picoMinReportes,
      limitesAntiabuso: dto.limitesAntiabuso,
      bonusVulnerable: dto.bonusVulnerable,
    },
    metadatos: { versionAnterior: dto.version - 1 || null },
  });

  return dto;
}

/**
 * Estado operativo del sistema (solo lectura). Ver el aviso de `EstadoSistemaDTO`:
 * se enumeran campos uno por uno justamente para no filtrar secretos de `env`.
 */
export async function obtenerEstadoSistema(): Promise<EstadoSistemaDTO> {
  const [encuestaActiva, configActiva] = await prisma.$transaction([
    prisma.encuesta.findFirst({
      where: { activo: true },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, nombre: true, fotosMin: true, fotosMax: true },
    }),
    prisma.configuracionCriticidad.findFirst({
      where: { activa: true },
      orderBy: { version: 'desc' },
      select: { id: true, version: true },
    }),
  ]);

  return {
    entorno: env.nodeEnv,
    // Lo setea npm al correr `npm run dev` / `npm start`; si se arranca node a
    // mano no existe, y no vale la pena leer package.json en runtime por esto.
    version: process.env.npm_package_version ?? 'desconocida',
    canales: {
      // WEB siempre esta habilitado: es el formulario del propio panel publico.
      web: true,
      telegram: env.telegramEnabled,
      // El enum `Canal` ya contempla WHATSAPP pero todavia no hay integracion.
      whatsapp: false,
    },
    correo: {
      habilitado: correoDisponible(),
    },
    ia: {
      modelo: env.openaiModel,
      cronExpr: env.evaluacionIaCronExpr,
      batchSize: env.evaluacionIaBatchSize,
      maxIntentos: env.evaluacionIaMaxIntentos,
    },
    encuestaActiva,
    configuracionActiva: configActiva,
  };
}

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const ENCUESTA = {
  nombre: 'Aguard Encuesta',
  descripcion: 'Cuestionario de alerta temprana - Calidad de agua',
};

/**
 * `codigo` es la identidad ESTABLE de cada pregunta y opcion: las reglas de
 * `ConfiguracionCriticidad.puntajes` (ver `seed-config-criticidad.ts`) se clavan a
 * el, no al texto. Si el seed no lo escribe, en una base nueva las preguntas
 * quedan con `codigo` NULL y el motor no encuentra ninguna regla: F2/F3 y las
 * reglas especiales se apagan sin error. Los valores son los mismos que asigno el
 * backfill de la migracion `20260926120000_encuesta_codigos_criticidad`, asi que
 * correr este seed sobre una base ya migrada no cambia nada.
 */
const PREGUNTAS = [
  {
    codigo: 'AGUA_FUENTE',
    texto: '¿De dónde proviene el agua que estás reportando?',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'POZO_PROPIO', texto: 'Pozo propio' },
      { codigo: 'JUNTA_SANEAMIENTO', texto: 'Junta de Saneamiento' },
      { codigo: 'AGUATERIA_PRIVADA', texto: 'Aguatería privada' },
      { codigo: 'ESSAP', texto: 'ESSAP (red pública)' },
      { codigo: 'EMBOTELLADA', texto: 'Agua embotellada o de bidón' },
      { codigo: 'NO_SABE', texto: 'No sé' },
    ],
  },
  {
    codigo: 'LUGAR_REPORTE',
    texto: '¿Cuál es el lugar de reporte?',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'VIVIENDA', texto: 'Vivienda' },
      { codigo: 'OFICINA', texto: 'Oficina laboral' },
      { codigo: 'ESCUELA', texto: 'Escuela' },
      { codigo: 'HOSPITAL', texto: 'Hospital/puesto de salud' },
      { codigo: 'EMPRESA', texto: 'Empresa' },
      { codigo: 'CLUB', texto: 'Club' },
    ],
  },
  {
    codigo: 'AGUA_ANTIGUEDAD',
    texto: '¿Desde cuándo observa el problema?',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'AHORA', texto: 'Ahora' },
      { codigo: 'HOY', texto: 'Hoy' },
      { codigo: 'VARIOS_DIAS', texto: 'Hace varios días' },
      { codigo: 'SEMANAS', texto: 'Hace semanas' },
      { codigo: 'RECURRENTE', texto: 'Es recurrente' },
      { codigo: 'NO_SABE', texto: 'No sabe' },
    ],
  },
  {
    codigo: 'AGUA_COLOR',
    texto: '¿Qué color o aspecto tiene el agua?',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'NORMAL', texto: 'Normal / sin cambios' },
      { codigo: 'AMARILLA_MARRON', texto: 'Amarilla o marrón (hierro o sedimento)' },
      { codigo: 'VERDE_ALGAS', texto: 'Verde (algas)' },
      { codigo: 'OSCURA', texto: 'Oscura, negra o gris (manganeso o sulfuros)' },
      { codigo: 'BLANQUECINA', texto: 'Blanquecina o lechosa (turbidez o aire)' },
      { codigo: 'OTRO', texto: 'Otro' },
    ],
  },
  {
    codigo: 'AGUA_PARTICULAS',
    texto: 'A simple vista, ¿se observan partículas, sedimentos o material en suspensión en el agua?',
    tipo: 'ELECCION_UNICA',
    // "Si" sin tilde a proposito: es el texto oficial del cuestionario v1
    // (ERS §6, "Versión 1"; el archivo oficial ya tiene la v2). La v2 lo corrige: ver `seed-cuestionario-v2.ts`.
    opciones: [
      { codigo: 'SI', texto: 'Si' },
      { codigo: 'NO', texto: 'No' },
    ],
  },
  {
    codigo: 'AGUA_SABOR',
    texto: '¿Notaste que el sabor del agua sea distinto al habitual?',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'SABOR_RARO', texto: 'Sí, sabor raro' },
      { codigo: 'SABOR_SALADO', texto: 'Sí, sabor salado' },
      { codigo: 'IGUAL', texto: 'No, igual que siempre' },
      { codigo: 'NO_PROBE', texto: 'No lo probé' },
    ],
  },
  {
    codigo: 'AGUA_MALESTAR',
    texto: '¿Alguien reportó malestar luego del contacto o consumo?',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'SI', texto: 'Sí' },
      { codigo: 'NO', texto: 'No' },
      { codigo: 'NO_SABE', texto: 'No sabe' },
    ],
  },
  {
    codigo: 'FOTOS',
    texto: 'Fotos (hasta 3)',
    tipo: 'FOTO',
    opciones: [],
  },
];

function mostrarAyuda() {
  console.log(`
Uso:
  node --env-file=.env --experimental-strip-types prisma/seed-encuesta-agua.ts

Opciones:
  --correo-admin   Opcional. Correo del usuario que se registrara como creador/actualizador de los registros.

Ejemplo:
  node --env-file=.env --experimental-strip-types prisma/seed-encuesta-agua.ts --correo-admin="admin@sat.local"
`);
}

function obtenerArgumento(nombre) {
  const prefijo = `--${nombre}=`;
  const argumentoConValor = process.argv.find((argumento) => argumento.startsWith(prefijo));

  if (argumentoConValor) {
    return argumentoConValor.slice(prefijo.length).trim();
  }

  const indice = process.argv.findIndex((argumento) => argumento === `--${nombre}`);
  if (indice >= 0) {
    return process.argv[indice + 1]?.trim();
  }

  return undefined;
}

async function obtenerUsuarioId(tx) {
  if (process.argv.includes('--ayuda') || process.argv.includes('--help')) {
    mostrarAyuda();
    process.exit(0);
  }

  const correoAdmin = obtenerArgumento('correo-admin');
  if (!correoAdmin) {
    return null;
  }

  const usuario = await tx.usuario.findUnique({ where: { correoElectronico: correoAdmin } });
  if (!usuario) {
    throw new Error(`No existe un usuario con el correo ${correoAdmin}.`);
  }

  return usuario.id;
}

async function sembrarEncuesta(tx, usuarioId) {
  let encuesta = await tx.encuesta.findFirst({ where: { nombre: ENCUESTA.nombre } });

  if (encuesta) {
    encuesta = await tx.encuesta.update({
      where: { id: encuesta.id },
      data: {
        descripcion: ENCUESTA.descripcion,
        usuarioActualizacionId: usuarioId,
      },
    });
  } else {
    const maxima = await tx.encuesta.aggregate({ _max: { version: true } });
    encuesta = await tx.encuesta.create({
      data: {
        version: (maxima._max.version ?? 0) + 1,
        nombre: ENCUESTA.nombre,
        descripcion: ENCUESTA.descripcion,
        usuarioCreacionId: usuarioId,
        usuarioActualizacionId: usuarioId,
      },
    });
  }

  return encuesta;
}

/**
 * Busca la pregunta DENTRO de la encuesta v1. Antes buscaba por texto en toda la
 * base, y la v2 (`seed-cuestionario-v2.ts`) repite textos ("¿Desde cuándo observa
 * el problema?"): volver a correr este seed habria enganchado a la v1 una pregunta
 * de la v2.
 */
async function sembrarPregunta(tx, definicionPregunta, usuarioId, encuestaId) {
  let pregunta = await tx.pregunta.findFirst({
    where: { texto: definicionPregunta.texto, encuestas: { some: { encuestaId } } },
  });

  if (pregunta) {
    pregunta = await tx.pregunta.update({
      where: { id: pregunta.id },
      data: {
        codigo: definicionPregunta.codigo,
        tipo: definicionPregunta.tipo,
        usuarioActualizacionId: usuarioId,
      },
    });
  } else {
    pregunta = await tx.pregunta.create({
      data: {
        codigo: definicionPregunta.codigo,
        texto: definicionPregunta.texto,
        tipo: definicionPregunta.tipo,
        usuarioCreacionId: usuarioId,
        usuarioActualizacionId: usuarioId,
      },
    });
  }

  return pregunta;
}

async function sembrarOpciones(tx, preguntaId, opciones, usuarioId) {
  for (const [indice, opcion] of opciones.entries()) {
    const opcionExistente = await tx.preguntaOpcion.findFirst({
      where: { preguntaId, texto: opcion.texto },
    });

    if (opcionExistente) {
      await tx.preguntaOpcion.update({
        where: { id: opcionExistente.id },
        data: {
          codigo: opcion.codigo,
          orden: indice,
          usuarioActualizacionId: usuarioId,
        },
      });
    } else {
      await tx.preguntaOpcion.create({
        data: {
          preguntaId,
          codigo: opcion.codigo,
          texto: opcion.texto,
          orden: indice,
          usuarioCreacionId: usuarioId,
          usuarioActualizacionId: usuarioId,
        },
      });
    }
  }
}

async function sembrarEncuestaPregunta(tx, encuestaId, preguntaId, orden) {
  await tx.encuestaPregunta.upsert({
    where: {
      encuestaId_preguntaId: {
        encuestaId,
        preguntaId,
      },
    },
    update: { orden },
    create: { encuestaId, preguntaId, orden },
  });
}

async function eliminarPreguntasObsoletas(tx, encuestaId, preguntaIdsVigentes) {
  const relacionesObsoletas = await tx.encuestaPregunta.findMany({
    where: { encuestaId, preguntaId: { notIn: preguntaIdsVigentes } },
  });

  await tx.encuestaPregunta.deleteMany({
    where: { encuestaId, preguntaId: { notIn: preguntaIdsVigentes } },
  });

  for (const relacion of relacionesObsoletas) {
    const usadaEnOtraEncuesta = await tx.encuestaPregunta.findFirst({
      where: { preguntaId: relacion.preguntaId },
    });
    if (usadaEnOtraEncuesta) {
      continue;
    }

    const tieneRespuestas = await tx.respuesta.findFirst({ where: { preguntaId: relacion.preguntaId } });
    if (tieneRespuestas) {
      console.warn(`Pregunta id ${relacion.preguntaId} tiene respuestas registradas, no se elimina.`);
      continue;
    }

    await tx.preguntaOpcion.deleteMany({ where: { preguntaId: relacion.preguntaId } });
    await tx.pregunta.delete({ where: { id: relacion.preguntaId } });
  }
}

async function main() {
  const resultado = await prisma.$transaction(async (tx) => {
    const usuarioId = await obtenerUsuarioId(tx);
    const encuesta = await sembrarEncuesta(tx, usuarioId);

    const preguntaIdsVigentes = [];
    for (const [indice, definicionPregunta] of PREGUNTAS.entries()) {
      const pregunta = await sembrarPregunta(tx, definicionPregunta, usuarioId, encuesta.id);
      await sembrarOpciones(tx, pregunta.id, definicionPregunta.opciones, usuarioId);
      await sembrarEncuestaPregunta(tx, encuesta.id, pregunta.id, indice);
      preguntaIdsVigentes.push(pregunta.id);
    }

    await eliminarPreguntasObsoletas(tx, encuesta.id, preguntaIdsVigentes);

    return { encuesta, totalPreguntas: PREGUNTAS.length };
  });

  console.log('Seed de encuesta ejecutado correctamente.');
  console.log(`Encuesta: ${resultado.encuesta.nombre} (id: ${resultado.encuesta.id})`);
  console.log(`Preguntas aseguradas: ${resultado.totalPreguntas}`);
}

module.exports = {
  ENCUESTA,
  PREGUNTAS,
  sembrarEncuesta,
  sembrarPregunta,
  sembrarOpciones,
  sembrarEncuestaPregunta,
  eliminarPreguntasObsoletas,
};

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('Error ejecutando el seed de encuesta.');
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

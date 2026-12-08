const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

/**
 * Cuestionario v2 + configuracion de criticidad v2 (plan de comentarios de
 * expertas, Fase 1: secciones 4 y 5, decisiones D1-D7 del 08/12/2026).
 *
 * Por que un seed aparte y no `seed-encuesta-agua.ts`: ese seed sostiene la v1,
 * que ya tiene reportes y no se edita. La v2 es OTRA version (`Encuesta.version`),
 * con filas de pregunta propias, igual que las que crea el panel con
 * `crearVersionDesde`.
 *
 * Por que encuesta y configuracion en la MISMA transaccion: se necesitan una a la
 * otra. La configuracion v2 puntua `AGUA_OLOR` y `AGUA_SERVICIO`, que la encuesta
 * v1 no tiene (el panel la rechazaria contra la encuesta activa); y la encuesta v2
 * activa con la configuracion v1 dejaria esas dos preguntas sin puntuar. Activarlas
 * juntas evita un intervalo con el motor desalineado.
 *
 * Reglas del cambio (seccion 4 del plan):
 *  - Los codigos v1 se conservan: las series historicas siguen comparables (D7).
 *  - Solo se agregan opciones y preguntas, y se corrigen textos.
 *  - Lo que la v2 trae nuevo de verdad son `AGUA_OLOR` (P-08) y `AGUA_SERVICIO` (P-09).
 *
 * Idempotente: correrlo dos veces no crea una v3. Si la v2 ya tiene reportes, no
 * toca su contenido. Y si despues de la v2 ya hay versiones posteriores (de la
 * encuesta o de la configuracion, creadas desde el panel), no activa nada ni crea
 * otra configuracion: volver a correrlo no puede deshacer lo que se cambio despues.
 * Es la misma guarda que tiene `seed-config-criticidad.ts` con la v1.
 *
 * Uso:
 *   npm run seed:v2 -- [--correo-admin=admin@sat.local] [--sin-activar]
 */

const NOMBRE_ENCUESTA_V1 = 'Aguard Encuesta';

const ENCUESTA_V2 = {
  nombre: 'Aguard Encuesta v2',
  descripcion:
    'Cuestionario de alerta temprana - Calidad de agua. Versión 2: suma olor (P-08) y servicio (P-09), ' +
    'y amplía sabor, fuente y lugar según los comentarios de las expertas.',
  fotosMin: 1,
  fotosMax: 3,
};

/**
 * Orden de presentacion = orden del array (seccion 4 del plan): el olor va antes
 * que el sabor porque se nota sin probar el agua (D2), y el malestar queda al
 * final. Los identificadores P-0x NO se renumeran: van en el comentario.
 */
const PREGUNTAS_V2 = [
  {
    // P-01
    codigo: 'AGUA_FUENTE',
    texto: '¿De dónde proviene el agua que estás reportando?',
    ayuda: 'Si no estás seguro, elegí «No sé».',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'ESSAP', texto: 'ESSAP (red pública)' },
      { codigo: 'JUNTA_SANEAMIENTO', texto: 'Junta de Saneamiento' },
      { codigo: 'AGUATERIA_PRIVADA', texto: 'Aguatería privada' },
      { codigo: 'POZO_PROPIO', texto: 'Pozo propio' },
      // Nueva: el peldaño mas bajo de la escalera del JMP (agua superficial).
      { codigo: 'SUPERFICIAL', texto: 'Naciente, arroyo o tajamar' },
      { codigo: 'EMBOTELLADA', texto: 'Agua embotellada o de bidón' },
      { codigo: 'NO_SABE', texto: 'No sé' },
    ],
  },
  {
    // P-02
    codigo: 'LUGAR_REPORTE',
    texto: '¿Cuál es el lugar de reporte?',
    ayuda: null,
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'VIVIENDA', texto: 'Vivienda' },
      { codigo: 'OFICINA', texto: 'Oficina laboral' },
      { codigo: 'ESCUELA', texto: 'Escuela' },
      { codigo: 'HOSPITAL', texto: 'Hospital/puesto de salud' },
      { codigo: 'EMPRESA', texto: 'Empresa' },
      { codigo: 'CLUB', texto: 'Club' },
      // Nueva [R-Ana].
      { codigo: 'ESPACIO_PUBLICO', texto: 'Espacio público con canilla (plaza, cancha, parque)' },
    ],
  },
  {
    // P-03
    codigo: 'AGUA_ANTIGUEDAD',
    texto: '¿Desde cuándo observa el problema?',
    ayuda: 'Desde cuándo notás el cambio en el agua de ese lugar.',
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
    // P-04
    codigo: 'AGUA_COLOR',
    texto: '¿Qué color o aspecto tiene el agua?',
    ayuda: 'Compará con cómo viene siempre el agua en ese lugar. Alcanza con mirarla en un vaso transparente.',
    tipo: 'ELECCION_UNICA',
    opciones: [
      // Texto corregido [R-Claudia]: "normal" no dice respecto de que.
      { codigo: 'NORMAL', texto: 'Sin cambios (como viene siempre)' },
      { codigo: 'AMARILLA_MARRON', texto: 'Amarilla o marrón (hierro o sedimento)' },
      { codigo: 'VERDE_ALGAS', texto: 'Verde (algas)' },
      { codigo: 'OSCURA', texto: 'Oscura, negra o gris (manganeso o sulfuros)' },
      { codigo: 'BLANQUECINA', texto: 'Blanquecina o lechosa (turbidez o aire)' },
      { codigo: 'OTRO', texto: 'Otro' },
    ],
  },
  {
    // P-05
    codigo: 'AGUA_PARTICULAS',
    texto: 'A simple vista, ¿se observan partículas, sedimentos o material en suspensión en el agua?',
    ayuda: 'Mirala a contraluz en un vaso transparente. No hace falta tocarla.',
    tipo: 'ELECCION_UNICA',
    opciones: [
      // En la v1 era "Si" sin tilde (texto oficial). En la v2 se corrige: el
      // motor se clava al codigo, asi que el cambio de texto es seguro.
      { codigo: 'SI', texto: 'Sí' },
      { codigo: 'NO', texto: 'No' },
    ],
  },
  {
    // P-08 (nueva) [R-Claudia], [Doc-Ana]; DWI, OMS cap. 10, CrowdWater.
    codigo: 'AGUA_OLOR',
    texto: '¿Notaste que el agua tenga un olor distinto al habitual?',
    ayuda: 'Contá solo lo que notaste al usarla. No hace falta acercarse a olerla: «No lo noté» es una respuesta válida.',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'OLOR_CLORO', texto: 'Sí, a cloro o lavandina' },
      { codigo: 'OLOR_HUEVO', texto: 'Sí, a huevo podrido' },
      { codigo: 'OLOR_COMBUSTIBLE', texto: 'Sí, a combustible (nafta, gasoil, kerosén)' },
      { codigo: 'OLOR_QUIMICO', texto: 'Sí, a pintura, solvente o químico' },
      { codigo: 'OLOR_CLOACA', texto: 'Sí, a cloaca o desagüe' },
      { codigo: 'OLOR_TIERRA', texto: 'Sí, a tierra, humedad o moho' },
      { codigo: 'OLOR_OTRO', texto: 'Sí, otro olor' },
      { codigo: 'IGUAL', texto: 'No, igual que siempre' },
      { codigo: 'NO_NOTO', texto: 'No lo noté' },
    ],
  },
  {
    // P-06 [R-Ana]; terroso: [Doc-Ana] y DWI.
    codigo: 'AGUA_SABOR',
    texto: '¿Notaste que el sabor del agua sea distinto al habitual?',
    ayuda: 'Respondé solo si ya la habías tomado antes de reportar. No la pruebes para contestar: «No lo probé» es una respuesta válida y esperada.',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'SABOR_CLORO', texto: 'Sí, a cloro o lavandina' },
      { codigo: 'SABOR_METALICO', texto: 'Sí, metálico (a hierro u óxido)' },
      { codigo: 'SABOR_SALADO', texto: 'Sí, salado' },
      { codigo: 'SABOR_TIERRA', texto: 'Sí, a tierra o humedad' },
      { codigo: 'SABOR_RARO', texto: 'Sí, otro sabor raro' },
      { codigo: 'IGUAL', texto: 'No, igual que siempre' },
      { codigo: 'NO_PROBE', texto: 'No lo probé' },
    ],
  },
  {
    // P-09 (nueva) [Doc-Ana]; Alabama, OMS §4.1.5, NHMRC, ERSSAN Anexos II y VI.
    codigo: 'AGUA_SERVICIO',
    texto: 'En los últimos 7 días, ¿hubo cortes de agua o baja presión en ese lugar?',
    ayuda: 'Pensá en el mismo lugar que estás reportando.',
    tipo: 'ELECCION_UNICA',
    opciones: [
      { codigo: 'NO', texto: 'No' },
      { codigo: 'BAJA_PRESION', texto: 'Sí, baja presión' },
      { codigo: 'CORTES', texto: 'Sí, cortes de agua' },
      { codigo: 'AMBOS', texto: 'Sí, las dos cosas' },
      { codigo: 'NO_APLICA', texto: 'No aplica (pozo propio o bidón)' },
      { codigo: 'NO_SABE', texto: 'No sabe' },
    ],
  },
  {
    // P-07. Sin tipificar (D7: no se separa).
    codigo: 'AGUA_MALESTAR',
    texto: '¿Alguien reportó malestar luego del contacto o consumo?',
    ayuda: 'Por ejemplo diarrea, vómitos, dolor de estómago o irritación en la piel o los ojos. Si alguien se siente mal, consultá a un servicio de salud.',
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
    ayuda: 'Sacá las fotos con el agua en un vaso o recipiente transparente, con buena luz.',
    tipo: 'FOTO',
    opciones: [],
  },
];

// --- Configuracion de criticidad v2 (seccion 5 del plan) ---

/**
 * F2 pasa a ser la triada organoleptica de la OMS (aspecto, olor, sabor) en modo
 * `max`: refleja la señal MAS grave en vez de sumar, asi un problema tipico de red
 * (marron + particulas + metalico) no satura igual que un olor a cloaca. F3 queda
 * como contexto y salud (desde cuando, servicio, malestar), en `suma`.
 */
const FACTORES_V2 = {
  f2: { modo: 'max', tope: 5 },
  f3: { modo: 'suma', tope: 5 },
};

const REGLAS_V2 = [
  {
    preguntaCodigo: 'AGUA_COLOR',
    factor: 'f2',
    opciones: { NORMAL: 0, OTRO: 1, BLANQUECINA: 1, AMARILLA_MARRON: 3, VERDE_ALGAS: 4, OSCURA: 4 },
    justificacion:
      'Blanquecina suele ser aire: sin relevancia sanitaria por sí sola (baja de 2 a 1). Amarilla o marrón: ' +
      'hierro, manganeso o aluminio movilizados en la red. Verde: cianobacterias, algunas productoras de toxinas. ' +
      'Oscura sin olor suele ser manganeso (baja de 5 a 4): el 5 se reserva para cloaca y combustible.',
    fuente: 'OMS GDWQ 4.ª ed. cap. 10 (10.1) y §8.5.1; DWI, Drinking water 2025 (Consumer contacts).',
  },
  {
    preguntaCodigo: 'AGUA_PARTICULAS',
    factor: 'f2',
    opciones: { SI: 1, NO: 0 },
    justificacion: 'Partículas o sedimentos: categoría propia de reclamo; suelen ser incrustaciones o arrastre de la red.',
    fuente: 'DWI, Drinking water 2025 (Consumer contacts); ADEM (citado por Ana).',
  },
  {
    preguntaCodigo: 'AGUA_OLOR',
    factor: 'f2',
    opciones: {
      IGUAL: 0,
      NO_NOTO: 0,
      OLOR_CLORO: 1,
      OLOR_TIERRA: 1,
      OLOR_OTRO: 2,
      OLOR_HUEVO: 3,
      OLOR_QUIMICO: 4,
      OLOR_COMBUSTIBLE: 5,
      OLOR_CLOACA: 5,
    },
    justificacion:
      'Cloro: indica desinfectante presente. Tierra o moho: geosmina y MIB, solo aceptabilidad. Huevo podrido: ' +
      'sulfuro de hidrógeno, agua estancada. Químico: solventes con umbral de olor bajo. Combustible: ' +
      'hidrocarburos con valores guía sanitarios. Cloaca: posible ingreso de agua residual (riesgo microbiológico).',
    fuente: 'OMS GDWQ cap. 10 y §4.1.5; DWI (categoría petróleo/diésel); Blanco-Ramírez et al. 2025 (CrowdWater).',
  },
  {
    preguntaCodigo: 'AGUA_SABOR',
    factor: 'f2',
    opciones: {
      IGUAL: 0,
      NO_PROBE: 0,
      SABOR_CLORO: 1,
      SABOR_SALADO: 1,
      SABOR_TIERRA: 1,
      SABOR_METALICO: 2,
      SABOR_RARO: 2,
    },
    justificacion:
      'El sabor pasa de F3 a F2 (señal organoléptica). Cloro, salado y tierra son de aceptabilidad. Metálico: ' +
      'hierro sobre 0,3 mg/l, cobre o zinc. "No lo probé" vale 0: nunca se induce a probar el agua.',
    fuente: 'OMS GDWQ cap. 10; Reglamento de Calidad ERSSAN, Anexo III-A (sabor y olor: aceptable para la mayoría).',
  },
  {
    preguntaCodigo: 'AGUA_ANTIGUEDAD',
    factor: 'f3',
    opciones: { AHORA: 2, HOY: 2, VARIOS_DIAS: 2, SEMANAS: 1, RECURRENTE: 1, NO_SABE: 0 },
    justificacion:
      'Opción B (D6): para la alerta temprana la señal es el cambio súbito. Lo crónico refleja disgusto general ' +
      'y un problema estructural: se deriva, no se urge.',
    fuente: 'OMS GDWQ §1.1.6 y cap. 10; NHMRC ADWG 9.5.1 (caso Milwaukee); Wedgworth et al. 2014 (Alabama).',
  },
  {
    preguntaCodigo: 'AGUA_SERVICIO',
    factor: 'f3',
    opciones: { NO: 0, NO_APLICA: 0, NO_SABE: 0, BAJA_PRESION: 2, CORTES: 2, AMBOS: 3 },
    justificacion:
      'La baja presión y la intermitencia son factores de riesgo de intrusión en la red y señales confiables ' +
      'para el ciudadano. Las dos juntas suman más.',
    fuente:
      'Wedgworth et al. 2014; OMS GDWQ §4.1.5; Hunter et al. 2005; NHMRC ADWG; Reglamento de Calidad ERSSAN, ' +
      'Anexos II (presión mínima) y VI (continuidad).',
  },
  {
    preguntaCodigo: 'AGUA_MALESTAR',
    factor: 'f3',
    opciones: { SI: 3, NO: 0, NO_SABE: 0 },
    justificacion: 'La enfermedad asociada al agua merece atención particular (sube de 2 a 3).',
    fuente: 'NHMRC ADWG 9.5.1; DWI (categoría enfermedad); USEPA, Public Health Surveillance Primer (2015).',
  },
];

const REGLAS_ESPECIALES_V2 = [
  {
    nombre: 'RN-11: piso de nivel por malestar reportado',
    preguntaCodigo: 'AGUA_MALESTAR',
    opcionCodigos: ['SI'],
    efecto: 'nivelMinimo',
    // Antes 1: todo malestar genera alerta y lo revisa una persona.
    valor: 2,
    justificacion:
      'Todo reporte con malestar genera una alerta para que lo revise una persona. Costo aceptado: más alertas ' +
      'que terminan descartadas.',
    fuente: 'NHMRC ADWG 9.5.1 (derivación a salud); USEPA, Public Health Surveillance Primer (2015).',
  },
  {
    nombre: 'RN-12: suma por lugar sensible',
    preguntaCodigo: 'LUGAR_REPORTE',
    // ESPACIO_PUBLICO no suma: el consumo ahi es ocasional.
    opcionCodigos: ['ESCUELA', 'HOSPITAL'],
    efecto: 'sumarCriticidad',
    valor: 0.5,
    justificacion: 'Población vulnerable y exposición diaria. El espacio público no suma: el consumo ahí es ocasional.',
    fuente: 'JMP, WASH in schools 2015–2025 (UNICEF y OMS, 2026).',
  },
  {
    nombre: 'RN-15: olor a cloaca, combustible o químico',
    preguntaCodigo: 'AGUA_OLOR',
    opcionCodigos: ['OLOR_CLOACA', 'OLOR_COMBUSTIBLE', 'OLOR_QUIMICO'],
    efecto: 'nivelMinimo',
    valor: 2,
    justificacion: 'Olores asociados a contaminación con efecto sanitario: siempre generan alerta.',
    fuente: 'OMS GDWQ cap. 10 y §8.7.1; DWI (categoría petróleo/diésel).',
  },
  {
    nombre: 'RN-16: olor a huevo podrido',
    preguntaCodigo: 'AGUA_OLOR',
    opcionCodigos: ['OLOR_HUEVO'],
    efecto: 'nivelMinimo',
    valor: 1,
    justificacion: 'Sulfuro de hidrógeno: la OMS pide acción correctiva inmediata.',
    fuente: 'OMS GDWQ cap. 10 (sulfuro de hidrógeno).',
  },
];

/**
 * Arma los `puntajes` v2 sobre la configuracion activa: F1, F4 y F5 (y sus reglas)
 * se heredan tal cual, asi lo que se haya ajustado desde el panel no se pierde.
 * Solo se reemplazan F2, F3 y las reglas especiales, que es lo que decidio la
 * seccion 5 del plan.
 */
function construirPuntajesV2(base) {
  const codigosV2 = new Set(REGLAS_V2.map((regla) => `${regla.factor}:${regla.preguntaCodigo}`));
  const reglasHeredadas = (base.reglas ?? []).filter(
    (regla) => regla.factor === 'f5' && !codigosV2.has(`${regla.factor}:${regla.preguntaCodigo}`),
  );

  return {
    f1: base.f1,
    f4: base.f4,
    factores: {
      ...base.factores,
      ...FACTORES_V2,
    },
    reglas: [...REGLAS_V2, ...reglasHeredadas],
    reglasEspeciales: REGLAS_ESPECIALES_V2,
  };
}

// --- Ejecucion ---

/**
 * JSON con las claves ordenadas. Hace falta para comparar `puntajes`: Postgres
 * guarda el `jsonb` con sus propias reglas de orden de claves, asi que el
 * `JSON.stringify` de lo leido no coincide con el de lo que se escribio.
 */
function jsonEstable(valor) {
  if (Array.isArray(valor)) {
    return `[${valor.map(jsonEstable).join(',')}]`;
  }
  if (valor && typeof valor === 'object') {
    return `{${Object.keys(valor)
      .sort()
      .map((clave) => `${JSON.stringify(clave)}:${jsonEstable(valor[clave])}`)
      .join(',')}}`;
  }
  return JSON.stringify(valor);
}

/**
 * Si unos `puntajes` son los de la v2: mismas reglas F2/F3, mismos modos y mismas
 * reglas especiales. F1, F4 y F5 no cuentan, porque se heredan de la base.
 */
function esConfiguracionV2(puntajes) {
  if (!puntajes || typeof puntajes !== 'object') {
    return false;
  }
  const reglas = (puntajes.reglas ?? []).filter((regla) => regla.factor === 'f2' || regla.factor === 'f3');
  const factores = { f2: puntajes.factores?.f2, f3: puntajes.factores?.f3 };
  return (
    jsonEstable(reglas) === jsonEstable(REGLAS_V2) &&
    jsonEstable(factores) === jsonEstable(FACTORES_V2) &&
    jsonEstable(puntajes.reglasEspeciales ?? []) === jsonEstable(REGLAS_ESPECIALES_V2)
  );
}

function obtenerArgumento(nombre) {
  const prefijo = `--${nombre}=`;
  const conValor = process.argv.find((argumento) => argumento.startsWith(prefijo));
  if (conValor) {
    return conValor.slice(prefijo.length).trim();
  }
  const indice = process.argv.findIndex((argumento) => argumento === `--${nombre}`);
  if (indice >= 0) {
    return process.argv[indice + 1]?.trim();
  }
  return undefined;
}

async function obtenerUsuarioId(tx) {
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

/** Desarma el contenido de un borrador de v2 para volver a sembrarlo. */
async function vaciarBorrador(tx, encuestaId) {
  const relaciones = await tx.encuestaPregunta.findMany({ where: { encuestaId }, select: { preguntaId: true } });
  const preguntaIds = relaciones.map((relacion) => relacion.preguntaId);
  await tx.encuestaPregunta.deleteMany({ where: { encuestaId } });

  // Solo las que quedaron huerfanas y sin respuestas (igual que el panel).
  const huerfanas = await tx.pregunta.findMany({
    where: { id: { in: preguntaIds }, encuestas: { none: {} }, respuestas: { none: {} } },
    select: { id: true },
  });
  const ids = huerfanas.map((pregunta) => pregunta.id);
  if (ids.length > 0) {
    await tx.preguntaOpcion.deleteMany({ where: { preguntaId: { in: ids } } });
    await tx.pregunta.deleteMany({ where: { id: { in: ids } } });
  }
}

async function sembrarContenido(tx, encuestaId, usuarioId) {
  for (const [orden, definicion] of PREGUNTAS_V2.entries()) {
    const pregunta = await tx.pregunta.create({
      data: {
        codigo: definicion.codigo,
        texto: definicion.texto,
        ayuda: definicion.ayuda,
        tipo: definicion.tipo,
        usuarioCreacionId: usuarioId,
        usuarioActualizacionId: usuarioId,
      },
    });
    if (definicion.opciones.length > 0) {
      await tx.preguntaOpcion.createMany({
        data: definicion.opciones.map((opcion, indice) => ({
          preguntaId: pregunta.id,
          codigo: opcion.codigo,
          texto: opcion.texto,
          orden: indice,
          usuarioCreacionId: usuarioId,
          usuarioActualizacionId: usuarioId,
        })),
      });
    }
    await tx.encuestaPregunta.create({ data: { encuestaId, preguntaId: pregunta.id, orden } });
  }
}

/** Hay una version de la encuesta posterior a la v2 (creada desde el panel). */
async function hayEncuestaPosterior(tx, encuesta) {
  const posterior = await tx.encuesta.findFirst({ where: { version: { gt: encuesta.version } }, select: { id: true } });
  return posterior !== null;
}

async function sembrarEncuestaV2(tx, usuarioId) {
  const existente = await tx.encuesta.findFirst({
    where: { nombre: ENCUESTA_V2.nombre },
    include: { _count: { select: { reportes: true } } },
  });

  if (existente && existente._count.reportes > 0) {
    console.log(`La encuesta "${ENCUESTA_V2.nombre}" ya tiene reportes: no se toca su contenido.`);
    return existente;
  }

  if (existente) {
    await vaciarBorrador(tx, existente.id);
    await tx.encuesta.update({
      where: { id: existente.id },
      data: {
        descripcion: ENCUESTA_V2.descripcion,
        fotosMin: ENCUESTA_V2.fotosMin,
        fotosMax: ENCUESTA_V2.fotosMax,
        usuarioActualizacionId: usuarioId,
      },
    });
    await sembrarContenido(tx, existente.id, usuarioId);
    return existente;
  }

  const origen = await tx.encuesta.findFirst({ where: { nombre: NOMBRE_ENCUESTA_V1 }, select: { id: true } });
  const maxima = await tx.encuesta.aggregate({ _max: { version: true } });
  const creada = await tx.encuesta.create({
    data: {
      version: (maxima._max.version ?? 0) + 1,
      origenId: origen?.id ?? null,
      nombre: ENCUESTA_V2.nombre,
      descripcion: ENCUESTA_V2.descripcion,
      activo: false,
      fotosMin: ENCUESTA_V2.fotosMin,
      fotosMax: ENCUESTA_V2.fotosMax,
      usuarioCreacionId: usuarioId,
      usuarioActualizacionId: usuarioId,
    },
  });
  await sembrarContenido(tx, creada.id, usuarioId);
  return creada;
}

/**
 * Busca la configuracion v2 ya sembrada (la mas nueva con esos puntajes) y si hay
 * versiones posteriores a ella. `existente` es null la primera vez.
 */
async function buscarConfiguracionV2(tx) {
  const versiones = await tx.configuracionCriticidad.findMany({ orderBy: { version: 'desc' } });
  const existente = versiones.find((version) => esConfiguracionV2(version.puntajes)) ?? null;
  const posterior = existente !== null && versiones[0].id !== existente.id;
  return { existente, posterior };
}

/**
 * Crea la configuracion v2 como version nueva (las versiones son inmutables).
 * Si ya existe, no crea otra: a lo sumo la activa (p. ej. si la primera corrida
 * fue con `--sin-activar`).
 */
async function sembrarConfiguracionV2(tx, usuarioId, activar, existente) {
  if (existente) {
    if (activar && !existente.activa) {
      await tx.configuracionCriticidad.updateMany({ where: { id: { not: existente.id } }, data: { activa: false } });
      await tx.configuracionCriticidad.update({ where: { id: existente.id }, data: { activa: true } });
    }
    console.log(`La configuracion v2 del cuestionario ya existe (v${existente.version}): no se crea otra.`);
    return existente;
  }

  const activa = await tx.configuracionCriticidad.findFirst({ where: { activa: true }, orderBy: { version: 'desc' } });
  if (!activa) {
    throw new Error('No hay configuracion de criticidad activa: corré primero `npm run seed:config`.');
  }

  const puntajes = construirPuntajesV2(activa.puntajes);

  const maxima = await tx.configuracionCriticidad.aggregate({ _max: { version: true } });
  const creada = await tx.configuracionCriticidad.create({
    data: {
      version: (maxima._max.version ?? 0) + 1,
      pesos: activa.pesos,
      puntajes,
      umbralesNivel: activa.umbralesNivel,
      radioMetros: activa.radioMetros,
      ventanaDias: activa.ventanaDias,
      minReportes: activa.minReportes,
      agruparPorSistema: activa.agruparPorSistema,
      limitesAntiabuso: activa.limitesAntiabuso,
      bonusVulnerable: activa.bonusVulnerable,
      activa: false,
      usuarioCreacionId: usuarioId,
      usuarioActualizacionId: usuarioId,
    },
  });

  if (activar) {
    await tx.configuracionCriticidad.updateMany({ where: { id: { not: creada.id } }, data: { activa: false } });
    await tx.configuracionCriticidad.update({ where: { id: creada.id }, data: { activa: true } });
  }
  return creada;
}

async function main() {
  const pidioActivar = !process.argv.includes('--sin-activar');

  const resultado = await prisma.$transaction(
    async (tx) => {
      const usuarioId = await obtenerUsuarioId(tx);
      const encuesta = await sembrarEncuestaV2(tx, usuarioId);
      const config = await buscarConfiguracionV2(tx);

      // Encuesta y configuracion se activan juntas o ninguna (ver arriba): si
      // cualquiera de las dos ya tiene una version posterior, no se activa nada.
      const posterior = config.posterior || (await hayEncuestaPosterior(tx, encuesta));
      const activar = pidioActivar && !posterior;
      if (pidioActivar && posterior) {
        console.log('Hay versiones posteriores a la v2 (encuesta o configuracion): no se reactiva la v2.');
      }

      const configuracion = await sembrarConfiguracionV2(tx, usuarioId, activar, config.existente);

      if (activar) {
        await tx.encuesta.updateMany({ where: { id: { not: encuesta.id }, activo: true }, data: { activo: false } });
        await tx.encuesta.update({ where: { id: encuesta.id }, data: { activo: true } });
      }
      return { encuesta, configuracion, activar };
    },
    // Son ~60 inserts: el default de 5 s queda justo contra una base remota.
    { timeout: 30000 },
  );

  console.log(`Encuesta "${resultado.encuesta.nombre}" (version ${resultado.encuesta.version}, id ${resultado.encuesta.id}).`);
  console.log(`Configuracion de criticidad v${resultado.configuracion.version} (id ${resultado.configuracion.id}).`);
  if (resultado.activar) {
    console.log('Las dos quedaron ACTIVAS.');
    console.log('Los ciudadanos que tenian la pantalla de reporte abierta tienen que recargarla.');
  } else {
    console.log('No se activo nada: lo que este activo sigue igual.');
  }
}

module.exports = {
  ENCUESTA_V2,
  PREGUNTAS_V2,
  FACTORES_V2,
  REGLAS_V2,
  REGLAS_ESPECIALES_V2,
  construirPuntajesV2,
  esConfiguracionV2,
};

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('Error sembrando el cuestionario v2.');
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  alcanceDeFactor,
  CRITICIDAD_MAX,
  evaluarReglas,
  evaluarReglasEspeciales,
  type MapaRespuestas,
} from '../modules/criticidad/criticidad.engine.ts';
import type { PuntajesConfig, ReglaPuntaje } from '../modules/criticidad/criticidad.types.ts';
import { clasificarFuente, OPCIONES_FUENTE_CLASIFICADAS } from './fuente-agua.ts';

/**
 * Red de seguridad del cuestionario v2 y de su configuracion de criticidad
 * (plan de comentarios de expertas, Fase 1: B1.1, B1.2, B1.5 y B1.6).
 *
 * Lo que protege:
 *  - Que la v2 conserve TODOS los codigos de la v1 (D7: las series siguen
 *    comparables y las reglas viejas no quedan huerfanas).
 *  - Que cada regla de la configuracion v2 apunte a una pregunta y opciones que la
 *    v2 crea (si no, el factor se apaga en silencio).
 *  - El comportamiento que decidio la matriz v2: F2 en modo `max`, F3 en `suma`, y
 *    las reglas especiales RN-11, RN-15 y RN-16.
 *
 * `createRequire` porque los seeds son CommonJS (igual que encuesta-codigos.test.ts).
 */
const require_ = createRequire(import.meta.url);

interface OpcionSeed {
  codigo: string;
  texto: string;
}
interface PreguntaSeed {
  codigo: string;
  texto: string;
  ayuda?: string | null;
  tipo: string;
  opciones: OpcionSeed[];
}

const { PREGUNTAS: PREGUNTAS_V1 } = require_('../../prisma/seed-encuesta-agua.ts') as { PREGUNTAS: PreguntaSeed[] };
const { CONFIG_V1 } = require_('../../prisma/seed-config-criticidad.ts') as { CONFIG_V1: { puntajes: PuntajesConfig } };
const { PREGUNTAS_V2, REGLAS_V2, REGLAS_ESPECIALES_V2, construirPuntajesV2, esConfiguracionV2 } = require_(
  '../../prisma/seed-cuestionario-v2.ts',
) as {
  PREGUNTAS_V2: PreguntaSeed[];
  REGLAS_V2: ReglaPuntaje[];
  REGLAS_ESPECIALES_V2: PuntajesConfig['reglasEspeciales'];
  construirPuntajesV2: (base: PuntajesConfig) => PuntajesConfig;
  esConfiguracionV2: (puntajes: unknown) => boolean;
};

const PUNTAJES_V2 = construirPuntajesV2(CONFIG_V1.puntajes);

function preguntaV2(codigo: string): PreguntaSeed {
  const pregunta = PREGUNTAS_V2.find((p) => p.codigo === codigo);
  assert.ok(pregunta, `La v2 no tiene la pregunta ${codigo}`);
  return pregunta;
}

/** Arma las respuestas del motor: `{ AGUA_OLOR: 'OLOR_CLOACA', ... }`. */
function respuestas(elegidas: Record<string, string>): MapaRespuestas {
  return new Map(Object.entries(elegidas).map(([pregunta, opcion]) => [pregunta, new Set([opcion])]));
}

// --- Encuesta ---

test('v2: codigos no vacios y sin repetidos (preguntas, y opciones dentro de cada pregunta)', () => {
  const codigos = PREGUNTAS_V2.map((p) => p.codigo);
  assert.equal(new Set(codigos).size, codigos.length, 'Hay codigos de pregunta repetidos');
  for (const pregunta of PREGUNTAS_V2) {
    assert.match(pregunta.codigo, /^[A-Z][A-Z0-9_]*$/);
    const opciones = pregunta.opciones.map((o) => o.codigo);
    assert.equal(new Set(opciones).size, opciones.length, `Opciones repetidas en ${pregunta.codigo}`);
    for (const codigo of opciones) {
      assert.match(codigo, /^[A-Z][A-Z0-9_]*$/);
    }
  }
});

test('v2 conserva todos los codigos de la v1 (D7: series comparables)', () => {
  for (const preguntaV1 of PREGUNTAS_V1) {
    const v2 = preguntaV2(preguntaV1.codigo);
    const opcionesV2 = new Set(v2.opciones.map((o) => o.codigo));
    for (const opcion of preguntaV1.opciones) {
      assert.ok(opcionesV2.has(opcion.codigo), `La v2 perdio la opcion ${preguntaV1.codigo}.${opcion.codigo}`);
    }
  }
});

test('v2 suma olor (P-08) y servicio (P-09), y la ayuda de olor y sabor no induce a probar ni oler', () => {
  preguntaV2('AGUA_OLOR');
  preguntaV2('AGUA_SERVICIO');
  assert.ok(preguntaV2('AGUA_OLOR').opciones.some((o) => o.codigo === 'NO_NOTO'));
  assert.ok(preguntaV2('AGUA_SABOR').opciones.some((o) => o.codigo === 'NO_PROBE'));
  assert.match(preguntaV2('AGUA_OLOR').ayuda ?? '', /No hace falta acercarse/);
  assert.match(preguntaV2('AGUA_SABOR').ayuda ?? '', /No la pruebes/);
});

test('v2 ningun texto ni ayuda afirma potabilidad o seguridad del agua (RNF-14)', () => {
  const prohibidas = /\b(potable|apta|segura|no contaminada)\b/i;
  for (const pregunta of PREGUNTAS_V2) {
    const textos = [pregunta.texto, pregunta.ayuda ?? '', ...pregunta.opciones.map((o) => o.texto)];
    for (const texto of textos) {
      assert.doesNotMatch(texto, prohibidas, `Texto con termino prohibido: "${texto}"`);
    }
  }
});

test('toda opcion de AGUA_FUENTE de la v2 esta en la clasificacion JMP (B1.5)', () => {
  const clasificadas = new Set(OPCIONES_FUENTE_CLASIFICADAS);
  for (const opcion of preguntaV2('AGUA_FUENTE').opciones) {
    assert.ok(clasificadas.has(opcion.codigo), `AGUA_FUENTE.${opcion.codigo} no tiene clasificacion JMP`);
  }
  assert.deepEqual(clasificarFuente('POZO_PROPIO'), { categoriaJmp: 'DESCONOCIDA', tipoSistema: 'POZO' });
  assert.deepEqual(clasificarFuente('SUPERFICIAL'), { categoriaJmp: 'NO_MEJORADA', tipoSistema: 'SUPERFICIAL' });
  assert.deepEqual(clasificarFuente('OPCION_INVENTADA'), { categoriaJmp: 'DESCONOCIDA', tipoSistema: 'DESCONOCIDO' });
});

// --- Configuracion v2 ---

test('config v2: toda regla apunta a una pregunta y opciones que la v2 crea', () => {
  for (const regla of PUNTAJES_V2.reglas) {
    const opciones = new Set(preguntaV2(regla.preguntaCodigo).opciones.map((o) => o.codigo));
    for (const codigo of Object.keys(regla.opciones)) {
      assert.ok(opciones.has(codigo), `Regla ${regla.factor}:${regla.preguntaCodigo} usa la opcion ${codigo}, que no existe`);
    }
  }
  for (const regla of PUNTAJES_V2.reglasEspeciales) {
    const opciones = new Set(preguntaV2(regla.preguntaCodigo).opciones.map((o) => o.codigo));
    for (const codigo of regla.opcionCodigos) {
      assert.ok(opciones.has(codigo), `Regla especial "${regla.nombre}" usa la opcion ${codigo}, que no existe`);
    }
  }
});

test('config v2: toda opcion de una pregunta puntuada tiene puntaje (no hay respuestas que se pierdan)', () => {
  for (const regla of REGLAS_V2) {
    for (const opcion of preguntaV2(regla.preguntaCodigo).opciones) {
      assert.ok(
        opcion.codigo in regla.opciones,
        `${regla.preguntaCodigo}.${opcion.codigo} no tiene puntaje: el factor la ignoraria`,
      );
    }
  }
});

test('config v2: cada regla y regla especial trae justificacion y fuente (D5)', () => {
  for (const regla of [...REGLAS_V2, ...REGLAS_ESPECIALES_V2]) {
    assert.ok(regla.justificacion && regla.justificacion.length > 10, `Sin justificacion: ${regla.preguntaCodigo}`);
    assert.ok(regla.fuente && regla.fuente.length > 5, `Sin fuente: ${regla.preguntaCodigo}`);
  }
});

test('config v2: puntajes en 0-5 y niveles minimos enteros 0-3', () => {
  for (const regla of PUNTAJES_V2.reglas) {
    for (const valor of Object.values(regla.opciones)) {
      assert.ok(valor >= 0 && valor <= CRITICIDAD_MAX);
    }
  }
  for (const regla of PUNTAJES_V2.reglasEspeciales) {
    if (regla.efecto === 'nivelMinimo') {
      assert.ok(Number.isInteger(regla.valor) && regla.valor >= 0 && regla.valor <= 3);
    }
  }
});

test('config v2: hereda F1, F4 y F5 de la base y reemplaza F2/F3', () => {
  assert.deepEqual(PUNTAJES_V2.f1, CONFIG_V1.puntajes.f1);
  assert.deepEqual(PUNTAJES_V2.f4, CONFIG_V1.puntajes.f4);
  assert.deepEqual(PUNTAJES_V2.factores.f5, CONFIG_V1.puntajes.factores.f5);
  assert.equal(PUNTAJES_V2.factores.f2.modo, 'max');
  assert.equal(PUNTAJES_V2.factores.f3.modo, 'suma');
  // El sabor paso de F3 a F2.
  assert.ok(PUNTAJES_V2.reglas.some((r) => r.preguntaCodigo === 'AGUA_SABOR' && r.factor === 'f2'));
  assert.ok(!PUNTAJES_V2.reglas.some((r) => r.preguntaCodigo === 'AGUA_SABOR' && r.factor === 'f3'));
});

test('config v2: F2 y F3 pueden llegar a 5 (alcanceDeFactor)', () => {
  const tipos = new Map(PREGUNTAS_V2.map((p) => [p.codigo, 'ELECCION_UNICA' as const]));
  for (const factor of ['f2', 'f3'] as const) {
    const reglas = PUNTAJES_V2.reglas.filter((r) => r.factor === factor);
    const alcance = alcanceDeFactor(reglas, PUNTAJES_V2.factores[factor].modo, tipos);
    assert.ok(alcance !== null && alcance >= CRITICIDAD_MAX, `${factor} no llega a ${CRITICIDAD_MAX}: ${alcance}`);
  }
});

// --- Motor con la configuracion v2 (B1.6) ---

test('F2 en modo max: marron + particulas + metalico no satura (problema tipico de red)', () => {
  const { f2 } = evaluarReglas(
    respuestas({ AGUA_COLOR: 'AMARILLA_MARRON', AGUA_PARTICULAS: 'SI', AGUA_SABOR: 'SABOR_METALICO', AGUA_OLOR: 'IGUAL' }),
    PUNTAJES_V2,
  );
  assert.equal(f2, 3);
});

test('F2 en modo max: olor a cloaca lleva F2 a 5 aunque el aspecto sea normal', () => {
  const { f2 } = evaluarReglas(
    respuestas({ AGUA_COLOR: 'NORMAL', AGUA_PARTICULAS: 'NO', AGUA_OLOR: 'OLOR_CLOACA', AGUA_SABOR: 'NO_PROBE' }),
    PUNTAJES_V2,
  );
  assert.equal(f2, 5);
});

test('"No lo probé" y "No lo noté" valen 0: no se penaliza no exponerse', () => {
  const { f2 } = evaluarReglas(
    respuestas({ AGUA_COLOR: 'NORMAL', AGUA_PARTICULAS: 'NO', AGUA_OLOR: 'NO_NOTO', AGUA_SABOR: 'NO_PROBE' }),
    PUNTAJES_V2,
  );
  assert.equal(f2, 0);
});

test('F3 en suma: cambio reciente + cortes y baja presion + malestar satura en 5 (D6 opcion B)', () => {
  const { f3 } = evaluarReglas(
    respuestas({ AGUA_ANTIGUEDAD: 'HOY', AGUA_SERVICIO: 'AMBOS', AGUA_MALESTAR: 'SI' }),
    PUNTAJES_V2,
  );
  assert.equal(f3, 5); // 2 + 3 + 3 = 8, tope 5
});

test('D6 opcion B: lo reciente pesa mas que lo recurrente', () => {
  const reciente = evaluarReglas(respuestas({ AGUA_ANTIGUEDAD: 'AHORA' }), PUNTAJES_V2).f3;
  const recurrente = evaluarReglas(respuestas({ AGUA_ANTIGUEDAD: 'RECURRENTE' }), PUNTAJES_V2).f3;
  assert.ok(reciente !== null && recurrente !== null && reciente > recurrente);
});

test('un reporte v1 (sin olor ni servicio) se sigue puntuando con la config v2', () => {
  const { f2, f3 } = evaluarReglas(
    respuestas({ AGUA_COLOR: 'VERDE_ALGAS', AGUA_PARTICULAS: 'NO', AGUA_SABOR: 'IGUAL', AGUA_ANTIGUEDAD: 'SEMANAS', AGUA_MALESTAR: 'NO' }),
    PUNTAJES_V2,
  );
  assert.equal(f2, 4);
  assert.equal(f3, 1);
});

test('RN-11: malestar fuerza nivel minimo 2', () => {
  const efectos = evaluarReglasEspeciales(respuestas({ AGUA_MALESTAR: 'SI' }), PUNTAJES_V2.reglasEspeciales);
  assert.equal(efectos.nivelMinimo, 2);
});

test('RN-15: olor a cloaca, combustible o quimico fuerza nivel minimo 2', () => {
  for (const olor of ['OLOR_CLOACA', 'OLOR_COMBUSTIBLE', 'OLOR_QUIMICO']) {
    const efectos = evaluarReglasEspeciales(respuestas({ AGUA_OLOR: olor }), PUNTAJES_V2.reglasEspeciales);
    assert.equal(efectos.nivelMinimo, 2, olor);
  }
});

test('RN-16: olor a huevo podrido fuerza nivel minimo 1', () => {
  const efectos = evaluarReglasEspeciales(respuestas({ AGUA_OLOR: 'OLOR_HUEVO' }), PUNTAJES_V2.reglasEspeciales);
  assert.equal(efectos.nivelMinimo, 1);
});

test('RN-12: escuela suma 0,5 y el espacio publico no suma', () => {
  const escuela = evaluarReglasEspeciales(respuestas({ LUGAR_REPORTE: 'ESCUELA' }), PUNTAJES_V2.reglasEspeciales);
  const plaza = evaluarReglasEspeciales(respuestas({ LUGAR_REPORTE: 'ESPACIO_PUBLICO' }), PUNTAJES_V2.reglasEspeciales);
  assert.equal(escuela.sumaCriticidad, 0.5);
  assert.equal(plaza.sumaCriticidad, 0);
});

test('seed v2: reconoce su propia configuracion para no crear ni reactivar otra', () => {
  assert.ok(esConfiguracionV2(PUNTAJES_V2));
  // Una copia que pasa por JSON (como sale del jsonb) se sigue reconociendo.
  assert.ok(esConfiguracionV2(JSON.parse(JSON.stringify(PUNTAJES_V2))));
  // Los cambios en F1, F4 o F5 no la vuelven otra: se heredan de la base.
  assert.ok(esConfiguracionV2({ ...PUNTAJES_V2, f1: { tabla: [{ max: null, valor: 5 }] } }));

  assert.equal(esConfiguracionV2(CONFIG_V1.puntajes), false);
  assert.equal(esConfiguracionV2(null), false);
  // Un puntaje de F2 cambiado desde el panel es una version distinta (posterior).
  const ajustada = structuredClone(PUNTAJES_V2);
  const color = ajustada.reglas.find((regla) => regla.preguntaCodigo === 'AGUA_COLOR');
  assert.ok(color);
  color.opciones.OSCURA = 5;
  assert.equal(esConfiguracionV2(ajustada), false);
});

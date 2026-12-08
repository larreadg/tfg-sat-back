import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/**
 * Red de seguridad para el vinculo encuesta <-> motor de criticidad, que es por
 * `codigo` (ver `Pregunta.codigo` en schema.prisma). Si el seed de la encuesta no
 * crea un codigo que una regla de la configuracion usa, en una base nueva la regla
 * no matchea nunca: el factor queda `null`, se renormaliza y el reporte sale con
 * menos criticidad de la que corresponde. No hay error ni log que lo delate.
 *
 * `createRequire` porque los seeds son CommonJS (igual que en permissions.test.ts).
 */
const require_ = createRequire(import.meta.url);

interface OpcionSeed {
  codigo: string;
  texto: string;
}
interface PreguntaSeed {
  codigo: string;
  texto: string;
  tipo: string;
  opciones: OpcionSeed[];
}
interface ReglaSeed {
  preguntaCodigo: string;
  opciones?: Record<string, number>;
  opcionCodigos?: string[];
}

const { PREGUNTAS } = require_('../../prisma/seed-encuesta-agua.ts') as { PREGUNTAS: PreguntaSeed[] };
const { CONFIG_V1 } = require_('../../prisma/seed-config-criticidad.ts') as {
  CONFIG_V1: { puntajes: { reglas: ReglaSeed[]; reglasEspeciales: ReglaSeed[] } };
};

const MIGRACION_CODIGOS = new URL(
  '../../prisma/migrations/20260926120000_encuesta_codigos_criticidad/migration.sql',
  import.meta.url,
);

test('toda pregunta y opcion del seed tiene codigo, sin repetidos', () => {
  const codigosPregunta = PREGUNTAS.map((p) => p.codigo);
  assert.ok(codigosPregunta.every(Boolean), 'Hay preguntas sin codigo en seed-encuesta-agua.ts');
  assert.equal(new Set(codigosPregunta).size, codigosPregunta.length, 'Codigos de pregunta repetidos');

  for (const pregunta of PREGUNTAS) {
    const codigosOpcion = pregunta.opciones.map((o) => o.codigo);
    assert.ok(codigosOpcion.every(Boolean), `Opciones sin codigo en ${pregunta.codigo}`);
    // @@unique([preguntaId, codigo]) en PreguntaOpcion: un repetido rompe el seed.
    assert.equal(new Set(codigosOpcion).size, codigosOpcion.length, `Codigos repetidos en ${pregunta.codigo}`);
  }
});

test('toda regla de la configuracion v1 apunta a codigos que el seed crea', () => {
  const { reglas, reglasEspeciales } = CONFIG_V1.puntajes;
  const huerfanas: string[] = [];

  for (const regla of [...reglas, ...reglasEspeciales]) {
    const pregunta = PREGUNTAS.find((p) => p.codigo === regla.preguntaCodigo);
    if (!pregunta) {
      huerfanas.push(regla.preguntaCodigo);
      continue;
    }
    const opciones = regla.opciones ? Object.keys(regla.opciones) : (regla.opcionCodigos ?? []);
    for (const codigo of opciones) {
      if (!pregunta.opciones.some((o) => o.codigo === codigo)) {
        huerfanas.push(`${regla.preguntaCodigo}.${codigo}`);
      }
    }
  }

  assert.deepEqual(
    huerfanas,
    [],
    `Reglas de seed-config-criticidad.ts sin pregunta/opcion en seed-encuesta-agua.ts: ${huerfanas.join(', ')}`,
  );
});

test('los codigos del seed coinciden con el backfill de la migracion', () => {
  // Correr el seed sobre una base ya migrada no debe reescribir ningun codigo: si
  // difirieran, la configuracion activa dejaria de encontrar sus preguntas.
  const sql = readFileSync(MIGRACION_CODIGOS, 'utf8');
  const diferencias: string[] = [];

  for (const [, codigo, texto] of sql.matchAll(/SET "codigo" = '(\w+)'\s+WHERE "texto" = '([^']+)'/g)) {
    const pregunta = PREGUNTAS.find((p) => p.texto === texto);
    if (pregunta?.codigo !== codigo) {
      diferencias.push(`pregunta "${texto}": seed=${pregunta?.codigo} migracion=${codigo}`);
    }
  }

  let opcionesEnMigracion = 0;
  for (const [, preguntaCodigo, texto, codigo] of sql.matchAll(/\('(\w+)',\s+'([^']+)',\s+'(\w+)'\)/g)) {
    opcionesEnMigracion++;
    const opcion = PREGUNTAS.find((p) => p.codigo === preguntaCodigo)?.opciones.find((o) => o.texto === texto);
    if (opcion?.codigo !== codigo) {
      diferencias.push(`opcion ${preguntaCodigo} "${texto}": seed=${opcion?.codigo} migracion=${codigo}`);
    }
  }

  assert.ok(opcionesEnMigracion > 0, 'No se pudo leer la tabla de opciones de la migracion');
  assert.deepEqual(diferencias, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { OPCIONES_NEUTRAS } from '../../shared/agrupamiento.ts';
import {
  agruparPerfil,
  celdaCsv,
  evaluarPico,
  lunesDeLaSemana,
  senalesDe,
  type FilaPerfil,
} from './analisis.vigilancia.ts';

const r = (preguntaCodigo: string, ...opcionCodigos: string[]) => ({ preguntaCodigo, opcionCodigos });

test('senalesDe: neutras = false, no neutras = true, sin responder = null', () => {
  const s = senalesDe(
    [r('AGUA_COLOR', 'MARRON'), r('AGUA_OLOR', 'NO_NOTO'), r('AGUA_MALESTAR', 'SI'), r('AGUA_SABOR', 'IGUAL')],
    OPCIONES_NEUTRAS,
  );
  assert.equal(s.color, true);
  assert.equal(s.olor, false);
  assert.equal(s.malestar, true);
  assert.equal(s.sabor, false);
  assert.equal(s.servicio, null);
  assert.equal(s.particulas, null);
});

test('senalesDe: "No sé" en malestar no es señal', () => {
  assert.equal(senalesDe([r('AGUA_MALESTAR', 'NO_SABE')], OPCIONES_NEUTRAS).malestar, false);
});

test('agruparPerfil: el porcentaje usa como denominador a quienes respondieron', () => {
  const base = { color: null, particulas: null, olor: null, sabor: null, servicio: null, malestar: null };
  const filas: FilaPerfil[] = [
    { fuenteCodigo: 'ESSAP', categoria: 'MEJORADA', criticidad: 2, senales: { ...base, color: true, olor: true } },
    { fuenteCodigo: 'ESSAP', categoria: 'MEJORADA', criticidad: 4, senales: { ...base, color: false } },
    { fuenteCodigo: 'POZO_PROPIO', categoria: 'DESCONOCIDA', criticidad: null, senales: { ...base, color: true } },
  ];
  const [essap, pozo] = agruparPerfil(filas, (f) => f.fuenteCodigo ?? 'SIN_DATO');
  assert.equal(essap.clave, 'ESSAP');
  assert.equal(essap.reportes, 2);
  assert.equal(essap.criticidadPromedio, 3);
  assert.deepEqual(essap.senales.color, { con: 1, respondidas: 2, porcentaje: 50 });
  assert.deepEqual(essap.senales.olor, { con: 1, respondidas: 1, porcentaje: 100 });
  assert.deepEqual(essap.senales.servicio, { con: 0, respondidas: 0, porcentaje: null });
  assert.equal(pozo.criticidadPromedio, null);
});

test('evaluarPico: hace falta el minimo y el factor sobre la media', () => {
  // base 16 en 8 semanas = media 2; factor 2 => umbral 4; minimo 5 manda.
  assert.equal(evaluarPico(4, 16, 2, 5).esPico, false);
  assert.equal(evaluarPico(5, 16, 2, 5).esPico, true);
  // media 4: 5 reportes no llegan a 2x.
  assert.equal(evaluarPico(5, 32, 2, 5).esPico, false);
  assert.equal(evaluarPico(8, 32, 2, 5).esPico, true);
});

test('evaluarPico: con base 0 alcanza con el minimo y la razon es null', () => {
  const e = evaluarPico(5, 0, 2, 5);
  assert.equal(e.esPico, true);
  assert.equal(e.razon, null);
  assert.equal(evaluarPico(4, 0, 2, 5).esPico, false);
});

test('lunesDeLaSemana', () => {
  assert.equal(lunesDeLaSemana('2026-12-08'), '2026-12-07'); // martes
  assert.equal(lunesDeLaSemana('2026-12-07'), '2026-12-07'); // lunes
  assert.equal(lunesDeLaSemana('2026-12-13'), '2026-12-07'); // domingo
  assert.equal(lunesDeLaSemana('2027-01-01'), '2026-12-28'); // cruza el año
});

test('celdaCsv: comillas, numeros y formulas neutralizadas', () => {
  assert.equal(celdaCsv('San Jorge'), 'San Jorge');
  assert.equal(celdaCsv('a, b'), '"a, b"');
  assert.equal(celdaCsv('dijo "hola"'), '"dijo ""hola"""');
  assert.equal(celdaCsv(-25.287), '-25.287');
  assert.equal(celdaCsv('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(celdaCsv('+595'), "'+595");
  assert.equal(celdaCsv(null), '');
});

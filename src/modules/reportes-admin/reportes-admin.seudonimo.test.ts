import test from 'node:test';
import assert from 'node:assert/strict';
import { claveSeudonimo, fechaAHora, idFilaExportacion, seudonimoReportante } from './reportes-admin.seudonimo.ts';

test('seudonimo: estable para la misma persona y clave', () => {
  const clave = claveSeudonimo('secreto-de-prueba');
  assert.equal(seudonimoReportante(42, clave), seudonimoReportante(42, claveSeudonimo('secreto-de-prueba')));
  assert.match(seudonimoReportante(42, clave), /^R-[0-9a-f]{12}$/);
});

test('seudonimo: distinto entre personas y no contiene el id', () => {
  const clave = claveSeudonimo('secreto-de-prueba');
  assert.notEqual(seudonimoReportante(1, clave), seudonimoReportante(2, clave));
  assert.ok(!seudonimoReportante(123456, clave).includes('123456'));
});

test('seudonimo: cambia si cambia el secreto base', () => {
  assert.notEqual(
    seudonimoReportante(7, claveSeudonimo('uno')),
    seudonimoReportante(7, claveSeudonimo('otro')),
  );
});

test('clave de fila: estable, distinta del seudonimo del mismo id, sin el id', () => {
  const clave = claveSeudonimo('secreto-de-prueba');
  assert.equal(idFilaExportacion(9, clave), idFilaExportacion(9, clave));
  assert.match(idFilaExportacion(9, clave), /^F-[0-9a-f]{12}$/);
  assert.notEqual(idFilaExportacion(9, clave).slice(2), seudonimoReportante(9, clave).slice(2));
});

test('fechaAHora: recorta minutos, segundos y milisegundos', () => {
  assert.equal(fechaAHora(new Date('2026-10-08T01:28:19.334Z')), '2026-10-08T01:00Z');
});

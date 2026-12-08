import test from 'node:test';
import assert from 'node:assert/strict';
import { claveSeudonimo, seudonimoReportante } from './reportes-admin.seudonimo.ts';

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

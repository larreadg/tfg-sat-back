import test from 'node:test';
import assert from 'node:assert/strict';
import { sugerirDerivacion } from './organismos.derivacion.ts';

const r = (fuenteCodigo: string | null, malestar = false) => ({ fuenteCodigo, malestar });

test('la fuente decide el organismo segun la tabla acordada', () => {
  assert.equal(sugerirDerivacion([r('ESSAP')]).sigla, 'ERSSAN');
  assert.equal(sugerirDerivacion([r('AGUATERIA_PRIVADA')]).sigla, 'DIGESA');
  assert.equal(sugerirDerivacion([r('JUNTA_SANEAMIENTO')]).sigla, 'SENASA');
});

test('pozo, superficial, envasada, no se o sin dato van al destinatario principal', () => {
  for (const fuente of ['POZO_PROPIO', 'SUPERFICIAL', 'EMBOTELLADA', 'NO_SABE', null]) {
    assert.equal(sugerirDerivacion([r(fuente)]).sigla, 'ERSSAN', String(fuente));
  }
});

test('el malestar gana sobre la fuente', () => {
  assert.equal(sugerirDerivacion([r('JUNTA_SANEAMIENTO', true)]).sigla, 'DIGESA');
  assert.equal(sugerirDerivacion([r('ESSAP'), r('ESSAP'), r('ESSAP', true)]).sigla, 'DIGESA');
});

test('en un grupo gana la mayoria; el empate favorece al destinatario principal', () => {
  assert.equal(sugerirDerivacion([r('JUNTA_SANEAMIENTO'), r('JUNTA_SANEAMIENTO'), r('ESSAP')]).sigla, 'SENASA');
  assert.equal(sugerirDerivacion([r('JUNTA_SANEAMIENTO'), r('ESSAP')]).sigla, 'ERSSAN');
  assert.equal(sugerirDerivacion([r('JUNTA_SANEAMIENTO'), r('AGUATERIA_PRIVADA')]).sigla, 'DIGESA');
});

test('sin reportes sugiere el destinatario principal', () => {
  assert.equal(sugerirDerivacion([]).sigla, 'ERSSAN');
});

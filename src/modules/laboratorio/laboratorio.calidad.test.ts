import test from 'node:test';
import assert from 'node:assert/strict';
import { cumpleLimite, resultadosParaAuditoria, sugerenciaVerificacion } from './laboratorio.calidad.ts';
import { sanear } from '../auditoria/auditoria.sanear.ts';

const max = (limiteMax: number) => ({ cualitativo: false, limiteMin: null, limiteMax });
const v = (valor: number | null) => ({ valor, aceptable: null });

test('numerico con maximo: el borde cumple, por encima no', () => {
  assert.equal(cumpleLimite(max(15), v(15)), true);
  assert.equal(cumpleLimite(max(15), v(15.01)), false);
  assert.equal(cumpleLimite(max(15), v(0)), true);
});

test('coliformes con limite 0: cualquier presencia no cumple', () => {
  assert.equal(cumpleLimite(max(0), v(0)), true);
  assert.equal(cumpleLimite(max(0), v(1)), false);
});

test('rango (pH de pozos 6,5 a 8,5)', () => {
  const ph = { cualitativo: false, limiteMin: 6.5, limiteMax: 8.5 };
  assert.equal(cumpleLimite(ph, v(6.5)), true);
  assert.equal(cumpleLimite(ph, v(6.4)), false);
  assert.equal(cumpleLimite(ph, v(8.6)), false);
});

test('cualitativo usa "aceptable"; sin dato es no evaluable', () => {
  const cual = { cualitativo: true, limiteMin: null, limiteMax: null };
  assert.equal(cumpleLimite(cual, { valor: null, aceptable: true }), true);
  assert.equal(cumpleLimite(cual, { valor: null, aceptable: false }), false);
  assert.equal(cumpleLimite(cual, { valor: null, aceptable: null }), null);
  assert.equal(cumpleLimite(max(5), v(null)), null);
});

test('sugerencia: solo con algo fuera de norma', () => {
  assert.equal(sugerenciaVerificacion(0), null);
  assert.equal(sugerenciaVerificacion(2), 'CONFIRMADO_LABORATORIO');
});

test('la bitacora conserva parametro y valor medido (el saneador no los tapa)', () => {
  const resultados = [
    { codigo: 'ARSENICO', valor: 0.8, aceptable: null, cumple: false },
    { codigo: 'SABOR_OLOR', valor: null, aceptable: true, cumple: true },
  ];
  const auditables = resultadosParaAuditoria(resultados, true);
  assert.deepEqual(sanear({ resultados: auditables }), { resultados: auditables });
  assert.deepEqual(auditables[0], { parametro: 'ARSENICO', medido: 0.8, aceptable: null, cumple: false });
  // En la baja no se guarda `cumple`: se deriva del catalogo, no es un dato.
  assert.equal('cumple' in resultadosParaAuditoria(resultados, false)[0], false);
});

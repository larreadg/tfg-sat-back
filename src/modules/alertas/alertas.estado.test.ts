import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESULTADOS_POR_ESTADO,
  TRANSICIONES_ALERTA,
  esEstadoTerminal,
  esResultadoValido,
  esTransicionValida,
  requiereResultado,
} from './alertas.estado.ts';

test('NUEVA solo puede pasar a EN_REVISION', () => {
  assert.equal(esTransicionValida('NUEVA', 'EN_REVISION'), true);
  assert.equal(esTransicionValida('NUEVA', 'DERIVADA'), false);
  assert.equal(esTransicionValida('NUEVA', 'CERRADA'), false);
  assert.equal(esTransicionValida('NUEVA', 'DESCARTADA'), false);
});

test('EN_REVISION puede derivar, cerrar o descartar', () => {
  assert.equal(esTransicionValida('EN_REVISION', 'DERIVADA'), true);
  assert.equal(esTransicionValida('EN_REVISION', 'CERRADA'), true);
  assert.equal(esTransicionValida('EN_REVISION', 'DESCARTADA'), true);
  assert.equal(esTransicionValida('EN_REVISION', 'NUEVA'), false);
});

test('DERIVADA solo puede cerrar', () => {
  assert.equal(esTransicionValida('DERIVADA', 'CERRADA'), true);
  assert.equal(esTransicionValida('DERIVADA', 'DESCARTADA'), false);
  assert.equal(esTransicionValida('DERIVADA', 'EN_REVISION'), false);
});

test('CERRADA y DESCARTADA son terminales', () => {
  assert.equal(esEstadoTerminal('CERRADA'), true);
  assert.equal(esEstadoTerminal('DESCARTADA'), true);
  assert.equal(esTransicionValida('CERRADA', 'EN_REVISION'), false);
  assert.equal(esTransicionValida('DESCARTADA', 'EN_REVISION'), false);
});

test('los estados no terminales no son terminales', () => {
  assert.equal(esEstadoTerminal('NUEVA'), false);
  assert.equal(esEstadoTerminal('EN_REVISION'), false);
  assert.equal(esEstadoTerminal('DERIVADA'), false);
});

test('el resultado de la verificacion se exige solo en los estados terminales', () => {
  for (const estado of Object.keys(TRANSICIONES_ALERTA) as (keyof typeof TRANSICIONES_ALERTA)[]) {
    assert.equal(requiereResultado(estado), esEstadoTerminal(estado), estado);
  }
});

test('un descarte no puede ser confirmado y un cierre no puede ser "reporte no valido"', () => {
  assert.equal(esResultadoValido('DESCARTADA', 'CONFIRMADO_INSPECCION'), false);
  assert.equal(esResultadoValido('DESCARTADA', 'CONFIRMADO_LABORATORIO'), false);
  assert.equal(esResultadoValido('DESCARTADA', 'REPORTE_NO_VALIDO'), true);
  assert.equal(esResultadoValido('CERRADA', 'REPORTE_NO_VALIDO'), false);
  assert.equal(esResultadoValido('CERRADA', 'CONFIRMADO_LABORATORIO'), true);
  assert.equal(esResultadoValido('EN_REVISION', 'SIN_VERIFICAR'), false);
  assert.deepEqual(RESULTADOS_POR_ESTADO.DERIVADA, undefined);
});

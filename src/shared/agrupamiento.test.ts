import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPCIONES_NEUTRAS,
  ciudadanosDistintos,
  perteneceAlGrupo,
  seleccionarGrupo,
  tieneSenal,
  type ReporteAgrupable,
} from './agrupamiento.ts';

const r = (
  id: number,
  ciudadanoId: number,
  tipoSistema: ReporteAgrupable['tipoSistema'],
  conSenal = true,
): ReporteAgrupable => ({ id, ciudadanoId, tipoSistema, conSenal });

test('un reporte con todo "sin cambios" no tiene señal', () => {
  assert.equal(
    tieneSenal([
      { preguntaCodigo: 'AGUA_FUENTE', opcionCodigos: ['ESSAP'] },
      { preguntaCodigo: 'AGUA_ANTIGUEDAD', opcionCodigos: ['HOY'] },
      { preguntaCodigo: 'AGUA_COLOR', opcionCodigos: ['NORMAL'] },
      { preguntaCodigo: 'AGUA_PARTICULAS', opcionCodigos: ['NO'] },
      { preguntaCodigo: 'AGUA_OLOR', opcionCodigos: ['NO_NOTO'] },
      { preguntaCodigo: 'AGUA_SABOR', opcionCodigos: ['NO_PROBE'] },
      { preguntaCodigo: 'AGUA_SERVICIO', opcionCodigos: ['NO_APLICA'] },
      { preguntaCodigo: 'AGUA_MALESTAR', opcionCodigos: ['NO_SABE'] },
    ]),
    false,
  );
});

test('cualquier señal de calidad, malestar o servicio cuenta', () => {
  assert.equal(tieneSenal([{ preguntaCodigo: 'AGUA_COLOR', opcionCodigos: ['AMARILLA_MARRON'] }]), true);
  assert.equal(tieneSenal([{ preguntaCodigo: 'AGUA_MALESTAR', opcionCodigos: ['SI'] }]), true);
  assert.equal(tieneSenal([{ preguntaCodigo: 'AGUA_SERVICIO', opcionCodigos: ['CORTES'] }]), true);
});

test('una opcion sin codigo en una pregunta de señal cuenta como señal', () => {
  assert.equal(tieneSenal([{ preguntaCodigo: 'AGUA_OLOR', opcionCodigos: [null] }]), true);
});

test('las preguntas de contexto no son señal', () => {
  assert.equal(OPCIONES_NEUTRAS.AGUA_FUENTE, undefined);
  assert.equal(tieneSenal([{ preguntaCodigo: 'AGUA_ANTIGUEDAD', opcionCodigos: ['RECURRENTE'] }]), false);
  assert.equal(tieneSenal([]), false);
});

test('se cuentan ciudadanos, no reportes', () => {
  assert.equal(ciudadanosDistintos([r(1, 7, 'RED'), r(2, 7, 'RED'), r(3, 8, 'RED')]), 2);
});

test('sin agrupar por sistema: todos los que tienen señal', () => {
  const grupo = seleccionarGrupo([r(1, 1, 'RED'), r(2, 2, 'POZO'), r(3, 3, 'RED', false)], 'RED', false);
  assert.deepEqual(grupo.reportes.map((x) => x.id), [1, 2]);
  assert.equal(grupo.tipoSistema, null);
});

test('red con red y desconocidos, nunca con pozos', () => {
  const grupo = seleccionarGrupo(
    [r(1, 1, 'RED'), r(2, 2, 'POZO'), r(3, 3, 'DESCONOCIDO'), r(4, 4, 'ENVASADA')],
    'RED',
    true,
  );
  assert.deepEqual(grupo.reportes.map((x) => x.id).sort(), [1, 3]);
  assert.equal(grupo.tipoSistema, 'RED');
});

test('los pozos se agrupan entre si', () => {
  const grupo = seleccionarGrupo([r(1, 1, 'POZO'), r(2, 2, 'POZO'), r(3, 3, 'RED')], 'POZO', true);
  assert.deepEqual(grupo.reportes.map((x) => x.id), [1, 2]);
});

test('envasada no forma grupo', () => {
  const grupo = seleccionarGrupo([r(1, 1, 'ENVASADA'), r(2, 2, 'ENVASADA')], 'ENVASADA', true);
  assert.deepEqual(grupo.reportes, []);
});

test('un disparador desconocido se suma al tipo concreto con mas ciudadanos, sin mezclar', () => {
  const grupo = seleccionarGrupo(
    [r(1, 1, 'DESCONOCIDO'), r(2, 2, 'POZO'), r(3, 3, 'RED'), r(4, 4, 'RED'), r(5, 4, 'RED')],
    'DESCONOCIDO',
    true,
  );
  assert.equal(grupo.tipoSistema, 'RED');
  assert.deepEqual(grupo.reportes.map((x) => x.id).sort(), [1, 3, 4, 5]);
});

test('solo desconocidos: el grupo es de desconocidos', () => {
  const grupo = seleccionarGrupo([r(1, 1, 'DESCONOCIDO'), r(2, 2, 'DESCONOCIDO')], 'DESCONOCIDO', true);
  assert.equal(grupo.tipoSistema, 'DESCONOCIDO');
  assert.equal(grupo.reportes.length, 2);
});

test('perteneceAlGrupo: el detalle de un punto muestra solo los reportes de su grupo', () => {
  const red = { tipoSistema: 'RED' as const, conSenal: true };
  const pozo = { tipoSistema: 'POZO' as const, conSenal: true };
  const desconocido = { tipoSistema: 'DESCONOCIDO' as const, conSenal: true };
  const sinSenal = { tipoSistema: 'RED' as const, conSenal: false };

  // Punto de la red: la red y los de fuente desconocida, nunca el pozo de al lado.
  assert.equal(perteneceAlGrupo(red, 'RED'), true);
  assert.equal(perteneceAlGrupo(desconocido, 'RED'), true);
  assert.equal(perteneceAlGrupo(pozo, 'RED'), false);
  // Sin señal no forma grupo con nadie.
  assert.equal(perteneceAlGrupo(sinSenal, 'RED'), false);
  assert.equal(perteneceAlGrupo(sinSenal, null), false);
  // Punto sin tipo (sin agrupar por sistema, o anterior a B2.2): basta la señal.
  assert.equal(perteneceAlGrupo(pozo, null), true);
  // Punto de solo desconocidos.
  assert.equal(perteneceAlGrupo(desconocido, 'DESCONOCIDO'), true);
  assert.equal(perteneceAlGrupo(red, 'DESCONOCIDO'), false);
});

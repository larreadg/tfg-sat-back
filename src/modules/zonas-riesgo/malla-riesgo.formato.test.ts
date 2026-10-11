import test from 'node:test';
import assert from 'node:assert/strict';
import { claseDeValor, criticidadDeClase, indiceCelda, mercatorY } from './malla-riesgo.formato.ts';

test('claseDeValor: tramos parejos de 20, con el borde inferior incluido', () => {
  assert.equal(claseDeValor(0), 1);
  assert.equal(claseDeValor(19.99), 1);
  assert.equal(claseDeValor(20), 2);
  assert.equal(claseDeValor(59.9), 3);
  assert.equal(claseDeValor(60), 4);
  assert.equal(claseDeValor(80), 5);
  assert.equal(claseDeValor(100), 5);
});

test('claseDeValor: los valores apenas negativos del raster caen en SIN_RIESGO', () => {
  assert.equal(claseDeValor(-1.29), 1);
  assert.equal(criticidadDeClase(claseDeValor(-1.29)), 'SIN_RIESGO');
});

test('criticidadDeClase: 0 es "sin dato", no una criticidad', () => {
  assert.equal(criticidadDeClase(0), null);
  assert.equal(criticidadDeClase(5), 'CRITICA');
});

const MALLA = {
  limites: { minLat: -26, maxLat: -25, minLng: -58, maxLng: -57 },
  ancho: 10,
  alto: 10,
};

test('indiceCelda: fuera de los limites devuelve null', () => {
  assert.equal(indiceCelda(MALLA, -24.9, -57.5), null);
  assert.equal(indiceCelda(MALLA, -25.5, -56.9), null);
});

test('indiceCelda: esquina noroeste es la celda 0 y la sudeste la ultima', () => {
  assert.equal(indiceCelda(MALLA, -25, -58), 0);
  assert.equal(indiceCelda(MALLA, -26, -57), 99);
});

test('indiceCelda: las filas se reparten en Mercator, no en latitud', () => {
  // A mitad de camino en Mercator (no en grados) se pasa de la fila 4 a la 5.
  const yMedio = (mercatorY(-25) + mercatorY(-26)) / 2;
  const latMedia = ((2 * Math.atan(Math.exp(yMedio)) - Math.PI / 2) * 180) / Math.PI;
  const columna = 0;
  assert.equal(indiceCelda(MALLA, latMedia + 1e-6, -58), 4 * 10 + columna);
  assert.equal(indiceCelda(MALLA, latMedia - 1e-6, -58), 5 * 10 + columna);
});

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import type { CriticidadZona } from '@prisma/client';
import {
  criticidadDeClase,
  indiceCelda,
  TRAMOS_MALLA,
  type MallaArchivo,
} from './malla-riesgo.formato';
import { MallaRiesgoDTO } from './zonas-riesgo.types';
import { PUNTAJE_F5_POR_CRITICIDAD } from './zonas-riesgo.service';

/**
 * La malla de riesgo base: la zona "por defecto", que viene de un raster y no de
 * un dibujo. Es FIJA a proposito: no tiene fila en `ZonaRiesgo`, asi que no hay
 * endpoint que pueda editarla, desactivarla ni borrarla. Cambiarla es volver a
 * importar el .tif (`npm run malla:importar`) y desplegar.
 *
 * Convive con las zonas dibujadas con la misma regla que ellas entre si: en F5
 * gana la mas alta. La malla funciona como piso; una zona a mano solo puede subir.
 */

const ARCHIVO = path.join(process.cwd(), 'data', 'malla-riesgo', 'malla-riesgo.json');

interface MallaCargada {
  archivo: MallaArchivo;
  celdas: Uint8Array;
}

/** `undefined` = todavia no se intento leer; `null` = no hay malla (o esta rota). */
let cache: MallaCargada | null | undefined;

/**
 * Lee la grilla una sola vez por proceso. Si falta o no se puede leer, la app
 * sigue andando como antes de la malla (solo con zonas dibujadas) y lo avisa una
 * vez en el log: es tolerante a fallos igual que el resto del calculo de F5.
 */
function cargar(): MallaCargada | null {
  if (cache !== undefined) {
    return cache;
  }
  try {
    const archivo = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) as MallaArchivo;
    const celdas = new Uint8Array(zlib.inflateSync(Buffer.from(archivo.celdas, 'base64')));
    if (celdas.length !== archivo.ancho * archivo.alto) {
      throw new Error(`la grilla tiene ${celdas.length} celdas y deberia tener ${archivo.ancho * archivo.alto}`);
    }
    cache = { archivo, celdas };
  } catch (err) {
    console.warn(`[malla-riesgo] No se pudo leer ${ARCHIVO}; F5 usa solo las zonas dibujadas.`, err);
    cache = null;
  }
  return cache;
}

/** `true` si hay malla cargada: con ella, el mapa de riesgo nunca esta vacio. */
export function hayMallaRiesgo(): boolean {
  return cargar() !== null;
}

/** Criticidad de la malla en el punto; `null` fuera de su cobertura o sin dato. */
export function criticidadEnMalla(lat: number, lng: number): CriticidadZona | null {
  const malla = cargar();
  if (!malla) {
    return null;
  }
  const indice = indiceCelda(malla.archivo, lat, lng);
  return indice === null ? null : criticidadDeClase(malla.celdas[indice]);
}

/** Lo que necesita el front para pintar la malla. `null` si no hay malla. */
export function mallaParaMapa(): MallaRiesgoDTO | null {
  const malla = cargar();
  if (!malla) {
    return null;
  }
  const { archivo } = malla;
  return {
    nombre: 'Malla de riesgo base',
    fuente: archivo.fuente,
    generada: archivo.generada,
    resolucionMetros: archivo.resolucionMetros,
    limites: archivo.limites,
    ancho: archivo.ancho,
    alto: archivo.alto,
    celdas: archivo.celdas,
    tramos: TRAMOS_MALLA.map((tramo) => ({
      ...tramo,
      puntajeF5: PUNTAJE_F5_POR_CRITICIDAD[tramo.criticidad],
    })),
  };
}

/**
 * Convierte la malla de riesgo (GeoTIFF) a la grilla que lee la app.
 *
 *   npm run malla:importar                      -> data/malla-riesgo/malla_riesgo.tif
 *   npm run malla:importar -- otra/ruta.tif     -> otro raster
 *
 * Escribe `data/malla-riesgo/malla-riesgo.json` (ver `malla-riesgo.formato.ts`).
 * Ese JSON se commitea y viaja en la imagen de Docker; el .tif solo hace falta
 * para volver a generarlo. Despues de importar hay que reiniciar la API (la
 * grilla se lee una vez) y, si se quiere que los reportes viejos tomen el F5
 * nuevo, correr `npm run criticidad:recalcular`.
 *
 * Que hace:
 *  1. Lee el raster y su proyeccion (hoy UTM 21S; acepta cualquier UTM WGS84).
 *  2. Recorta al rectangulo que tiene datos: dos tercios del .tif son "sin dato".
 *  3. Reproyecta a una grilla en lat/lng con filas espaciadas en Web Mercator
 *     (vecino mas cercano: no inventa valores entre celdas), del mismo tamanio de
 *     celda que el original.
 *  4. Traduce cada valor a su clase de criticidad (`TRAMOS_MALLA`).
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import proj4 from 'proj4';
import { fromFile } from 'geotiff';
import {
  claseDeValor,
  mercatorY,
  TRAMOS_MALLA,
  type MallaArchivo,
} from '../modules/zonas-riesgo/malla-riesgo.formato';

const CARPETA = path.join(process.cwd(), 'data', 'malla-riesgo');
const ORIGEN_POR_DEFECTO = path.join(CARPETA, 'malla_riesgo.tif');
const DESTINO = path.join(CARPETA, 'malla-riesgo.json');

const METROS_POR_GRADO = 111_320;

/** proj4 de un EPSG UTM WGS84 (326xx norte, 327xx sur). */
function proyeccionUtm(epsg: number): string {
  const sur = epsg >= 32701 && epsg <= 32760;
  const norte = epsg >= 32601 && epsg <= 32660;
  if (!sur && !norte) {
    throw new Error(`Proyeccion EPSG:${epsg} no soportada: el importador solo entiende UTM WGS84.`);
  }
  const zona = epsg % 100;
  return `+proj=utm +zone=${zona}${sur ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
}

function latDeMercator(y: number): number {
  return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
}

async function main(): Promise<void> {
  const origen = path.resolve(process.argv[2] ?? ORIGEN_POR_DEFECTO);
  console.log(`[malla] Leyendo ${origen}`);

  const tiff = await fromFile(origen);
  const imagen = await tiff.getImage();
  const ancho = imagen.getWidth();
  const alto = imagen.getHeight();
  const [x0, y0] = imagen.getOrigin();
  const [resX, resY] = imagen.getResolution(); // resY es negativa (filas hacia el sur)
  const nodata = imagen.getGDALNoData();
  const geoKeys = imagen.getGeoKeys() as { ProjectedCSTypeGeoKey?: number };
  const epsg = geoKeys.ProjectedCSTypeGeoKey;
  if (!epsg) {
    throw new Error('El GeoTIFF no declara su proyeccion (ProjectedCSTypeGeoKey).');
  }

  const [banda] = (await imagen.readRasters()) as unknown as ArrayLike<number>[];
  const esDato = (valor: number): boolean =>
    Number.isFinite(valor) && valor > -1e30 && (nodata === null || valor !== nodata);

  // 2. Rectangulo con datos, en pixeles del raster.
  let filaMin = alto;
  let filaMax = -1;
  let colMin = ancho;
  let colMax = -1;
  for (let fila = 0; fila < alto; fila++) {
    for (let col = 0; col < ancho; col++) {
      if (esDato(banda[fila * ancho + col])) {
        filaMin = Math.min(filaMin, fila);
        filaMax = Math.max(filaMax, fila);
        colMin = Math.min(colMin, col);
        colMax = Math.max(colMax, col);
      }
    }
  }
  if (filaMax < 0) {
    throw new Error('El raster no tiene ninguna celda con dato.');
  }

  const utm = proj4('WGS84', proyeccionUtm(epsg));

  // 3. Limites geograficos: se proyecta el borde entero (no solo las 4 esquinas),
  // porque en UTM un rectangulo no es un rectangulo en lat/lng.
  const xIzq = x0 + colMin * resX;
  const xDer = x0 + (colMax + 1) * resX;
  const yArr = y0 + filaMin * resY;
  const yAba = y0 + (filaMax + 1) * resY;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  const PASOS = 64;
  for (let i = 0; i <= PASOS; i++) {
    const t = i / PASOS;
    for (const [x, y] of [
      [xIzq + (xDer - xIzq) * t, yArr],
      [xIzq + (xDer - xIzq) * t, yAba],
      [xIzq, yArr + (yAba - yArr) * t],
      [xDer, yArr + (yAba - yArr) * t],
    ]) {
      const [lng, lat] = utm.inverse([x, y]);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
    }
  }

  const resolucion = (Math.abs(resX) + Math.abs(resY)) / 2;
  const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const yNorte = mercatorY(maxLat);
  const ySur = mercatorY(minLat);
  const anchoSalida = Math.ceil(((maxLng - minLng) * METROS_POR_GRADO * cosLat) / resolucion);
  // En Mercator un metro de terreno mide 1/cos(lat): de ahi el cos para pasar a celdas.
  const altoSalida = Math.ceil((((yNorte - ySur) * 180) / Math.PI) * METROS_POR_GRADO * cosLat / resolucion);

  const celdas = new Uint8Array(anchoSalida * altoSalida);
  const conteo = new Array<number>(TRAMOS_MALLA.length + 1).fill(0);

  for (let fila = 0; fila < altoSalida; fila++) {
    const lat = latDeMercator(yNorte - ((fila + 0.5) / altoSalida) * (yNorte - ySur));
    for (let col = 0; col < anchoSalida; col++) {
      const lng = minLng + ((col + 0.5) / anchoSalida) * (maxLng - minLng);
      const [x, y] = utm.forward([lng, lat]);
      const colOrigen = Math.floor((x - x0) / resX);
      const filaOrigen = Math.floor((y - y0) / resY);

      let clase = 0;
      if (colOrigen >= 0 && colOrigen < ancho && filaOrigen >= 0 && filaOrigen < alto) {
        const valor = banda[filaOrigen * ancho + colOrigen];
        if (esDato(valor)) {
          clase = claseDeValor(valor);
        }
      }
      celdas[fila * anchoSalida + col] = clase;
      conteo[clase]++;
    }
  }

  const archivo: MallaArchivo = {
    version: 1,
    fuente: path.basename(origen),
    generada: new Date().toISOString(),
    resolucionMetros: Math.round(resolucion),
    limites: { minLat, maxLat, minLng, maxLng },
    ancho: anchoSalida,
    alto: altoSalida,
    celdas: zlib.deflateSync(celdas, { level: 9 }).toString('base64'),
  };

  fs.mkdirSync(CARPETA, { recursive: true });
  fs.writeFileSync(DESTINO, JSON.stringify(archivo));

  console.log(`[malla] EPSG:${epsg}, ${ancho}x${alto} px de ${resolucion.toFixed(1)} m`);
  console.log(
    `[malla] Limites lat ${minLat.toFixed(4)}..${maxLat.toFixed(4)}, lng ${minLng.toFixed(4)}..${maxLng.toFixed(4)}`,
  );
  console.log(`[malla] Grilla ${anchoSalida}x${altoSalida}. Celdas por clase:`);
  console.log(`  sin dato: ${conteo[0]}`);
  TRAMOS_MALLA.forEach((tramo, i) =>
    console.log(`  ${tramo.criticidad} (${tramo.desde}-${tramo.hasta}): ${conteo[i + 1]}`),
  );
  console.log(`[malla] Escrito ${DESTINO} (${(fs.statSync(DESTINO).size / 1024).toFixed(0)} KB)`);
}

main().catch((err) => {
  console.error('[malla] Fallo la importacion:', err);
  process.exit(1);
});

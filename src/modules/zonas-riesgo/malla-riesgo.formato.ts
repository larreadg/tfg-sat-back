import type { CriticidadZona } from '@prisma/client';

/**
 * Formato de la MALLA DE RIESGO BASE: la zona de riesgo "por defecto" que no se
 * dibuja a mano sino que viene de un raster (`data/malla-riesgo/malla_riesgo.tif`,
 * un indice continuo 0-100 en UTM 21S).
 *
 * El .tif no se lee en cada request: `npm run malla:importar` lo convierte UNA vez
 * a `data/malla-riesgo/malla-riesgo.json`, una grilla de clases ya traducidas a
 * criticidad. Ese JSON es lo que se despliega y lo unico que lee la app.
 *
 * Las filas de la grilla van espaciadas en Web Mercator (no en latitud): es la
 * proyeccion en la que Leaflet estira una imagen entre dos esquinas, asi que el
 * color que se ve en el mapa y el puntaje que da F5 salen exactamente de la misma
 * celda. Con filas en latitud habria un corrimiento de hasta media celda.
 *
 * Modulo puro (sin fs ni Prisma) para poder testearlo.
 */

/** Lo que se guarda en `malla-riesgo.json`. */
export interface MallaArchivo {
  version: 1;
  /** Nombre del archivo de origen, para saber de donde salio. */
  fuente: string;
  /** ISO de cuando se corrio la importacion. */
  generada: string;
  /** Lado aproximado de una celda en el terreno. */
  resolucionMetros: number;
  limites: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  ancho: number;
  alto: number;
  /**
   * Una celda por byte, fila por fila desde el NORTE: 0 = sin dato, 1..5 = indice
   * de `TRAMOS_MALLA` + 1. Comprimido con zlib (deflate) y en base64: la mayor
   * parte de la grilla es "sin dato" y se comprime a casi nada.
   */
  celdas: string;
}

export interface TramoMalla {
  /** Indice de la malla, inclusive. */
  desde: number;
  /** Indice de la malla, exclusivo (el ultimo tramo incluye el 100). */
  hasta: number;
  criticidad: CriticidadZona;
}

/**
 * Traduccion del indice 0-100 a la criticidad de zona, en tramos parejos de 20.
 * La malla trae algunos valores apenas negativos (-1,3): caen en el primer tramo.
 */
export const TRAMOS_MALLA: TramoMalla[] = [
  { desde: 0, hasta: 20, criticidad: 'SIN_RIESGO' },
  { desde: 20, hasta: 40, criticidad: 'BAJA' },
  { desde: 40, hasta: 60, criticidad: 'MEDIA' },
  { desde: 60, hasta: 80, criticidad: 'ALTA' },
  { desde: 80, hasta: 100, criticidad: 'CRITICA' },
];

/** Clase (1..5) de un valor del raster. */
export function claseDeValor(valor: number): number {
  for (let i = TRAMOS_MALLA.length - 1; i >= 0; i--) {
    if (valor >= TRAMOS_MALLA[i].desde) {
      return i + 1;
    }
  }
  return 1;
}

/** Criticidad de una clase de la grilla; `null` para 0 (sin dato). */
export function criticidadDeClase(clase: number): CriticidadZona | null {
  return TRAMOS_MALLA[clase - 1]?.criticidad ?? null;
}

/** Y de Web Mercator en radianes "estirados" (sin el radio: solo se compara). */
export function mercatorY(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + phi / 2));
}

/**
 * Posicion de (lat, lng) dentro de la grilla, o `null` si cae fuera de sus
 * limites. Las columnas son lineales en longitud; las filas, en Mercator.
 */
export function indiceCelda(
  malla: Pick<MallaArchivo, 'limites' | 'ancho' | 'alto'>,
  lat: number,
  lng: number,
): number | null {
  const { minLat, maxLat, minLng, maxLng } = malla.limites;
  if (lat < minLat || lat > maxLat || lng < minLng || lng > maxLng) {
    return null;
  }

  const yNorte = mercatorY(maxLat);
  const ySur = mercatorY(minLat);
  const fila = Math.min(malla.alto - 1, Math.floor(((yNorte - mercatorY(lat)) / (yNorte - ySur)) * malla.alto));
  const columna = Math.min(malla.ancho - 1, Math.floor(((lng - minLng) / (maxLng - minLng)) * malla.ancho));
  return fila * malla.ancho + columna;
}

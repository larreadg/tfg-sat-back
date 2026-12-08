import { createHmac } from 'node:crypto';

/**
 * Seudonimo estable del reportante para la exportacion anonimizada (B4.6).
 *
 * Por que un HMAC y no el `usuarioCiudadanoId` tal cual: el id es secuencial, y
 * cruzado con cualquier otra salida del sistema (la bitacora, un listado viejo)
 * vuelve a ser una persona. El HMAC permite lo unico que el analisis necesita
 * —"estos tres reportes son de la misma persona"— sin poder volver al id.
 *
 * La clave NO es el `JWT_SECRET` directo: se deriva de el con una etiqueta
 * propia, para que un seudonimo filtrado no sirva de oraculo contra la firma de
 * los tokens. Consecuencia aceptada: si se rota `JWT_SECRET`, los seudonimos
 * cambian y dos exportaciones de antes y despues no se pueden cruzar por persona.
 *
 * 12 hex = 48 bits: sobra para distinguir miles de ciudadanos sin colisiones
 * practicas, y es corto para una planilla.
 */
const ETIQUETA_CLAVE = 'aguard:exportacion:seudonimo:v1';
const LARGO_SEUDONIMO = 12;

export function claveSeudonimo(secretoBase: string): Buffer {
  return createHmac('sha256', secretoBase).update(ETIQUETA_CLAVE).digest();
}

export function seudonimoReportante(usuarioCiudadanoId: number, clave: Buffer): string {
  const hash = createHmac('sha256', clave).update(String(usuarioCiudadanoId)).digest('hex');
  return `R-${hash.slice(0, LARGO_SEUDONIMO)}`;
}

/**
 * Evaluacion de un resultado de laboratorio contra el Anexo III (modulo PURO:
 * sin Prisma, para poder testearlo).
 *
 * "Cumple" no se guarda en ningun lado: se deriva cada vez que se lee, asi que
 * una correccion del catalogo corrige tambien la lectura de los resultados viejos.
 */

export interface LimiteParametro {
  cualitativo: boolean;
  limiteMin: number | null;
  limiteMax: number | null;
}

export interface ValorResultado {
  valor: number | null;
  aceptable: boolean | null;
}

/**
 * - Cualitativo (sabor y olor, pH de plantas): cumple si se cargo "aceptable".
 * - Numerico: cumple si cae dentro de [limiteMin, limiteMax], bordes incluidos
 *   (el Anexo III expresa los limites como "hasta"). Un extremo null no limita.
 * - Sin dato para el tipo que corresponde: null ("no evaluable"), nunca false.
 */
export function cumpleLimite(limite: LimiteParametro, resultado: ValorResultado): boolean | null {
  if (limite.cualitativo) {
    return resultado.aceptable;
  }
  if (resultado.valor === null) {
    return null;
  }
  if (limite.limiteMin !== null && resultado.valor < limite.limiteMin) {
    return false;
  }
  if (limite.limiteMax !== null && resultado.valor > limite.limiteMax) {
    return false;
  }
  return true;
}

/**
 * B5.3: que resultado de verificacion SUGERIR al cerrar la alerta. Solo sugiere
 * "confirmado por laboratorio" cuando algun parametro quedo fuera de norma; si
 * todo cumple NO sugiere "no confirmado": una muestra limpia tomada dias despues
 * no desmiente lo que vio el ciudadano. Decide el analista.
 */
export function sugerenciaVerificacion(fueraDeNorma: number): 'CONFIRMADO_LABORATORIO' | null {
  return fueraDeNorma > 0 ? 'CONFIRMADO_LABORATORIO' : null;
}

// Solo tipos: el modulo se carga en los tests con --experimental-strip-types, que
// exige la extension en los imports de runtime y tsc no la acepta.
import type { TipoSistemaAgua } from './fuente-agua';

/**
 * Reglas para decidir QUE reportes cercanos cuentan como evidencia comun: lo usan
 * F1 (densidad de reportes, ERS §5.2) y la consolidacion de puntos criticos
 * (ERS §5.5). Plan de comentarios de expertas, B2.1 y B2.2.
 *
 * Es puro (sin Prisma) para poder testearlo; la carga de datos vive en
 * `shared/services/agrupamiento.service.ts`.
 *
 * Tres reglas:
 *  1. Se cuentan CIUDADANOS distintos, no reportes: un mismo numero que reporta
 *     cinco veces no es evidencia de cinco personas.
 *  2. Un reporte "sin señal" no suma: todas sus respuestas de calidad en la opcion
 *     neutra ("sin cambios", "no lo note", "no lo probe"), sin malestar y sin
 *     cortes ni baja presion.
 *  3. (Si `agruparPorSistema` esta activo) solo se agrupan reportes del mismo tipo
 *     de sistema: un pozo y la red a 400 m no comparten causa. Los envasados no
 *     se agrupan nunca (el bidon no depende del lugar) y los de fuente desconocida
 *     se suman al grupo del tipo concreto.
 */

/**
 * Preguntas que aportan señal, con sus opciones NEUTRAS. Cualquier otra opcion
 * elegida en estas preguntas es señal, incluida una opcion nueva cargada desde el
 * panel o una sin codigo: ante la duda se cuenta, porque descartar evidencia es
 * peor que sumar un reporte de mas.
 *
 * `AGUA_FUENTE`, `LUGAR_REPORTE` y `AGUA_ANTIGUEDAD` no estan: describen el
 * contexto, no un problema.
 */
export const OPCIONES_NEUTRAS: Readonly<Record<string, readonly string[]>> = {
  AGUA_COLOR: ['NORMAL'],
  AGUA_PARTICULAS: ['NO'],
  AGUA_OLOR: ['IGUAL', 'NO_NOTO'],
  AGUA_SABOR: ['IGUAL', 'NO_PROBE'],
  AGUA_MALESTAR: ['NO', 'NO_SABE'],
  AGUA_SERVICIO: ['NO', 'NO_APLICA', 'NO_SABE'],
};

export interface RespuestaCodificada {
  preguntaCodigo: string | null;
  /** `null` = opcion sin codigo. */
  opcionCodigos: (string | null)[];
}

export function tieneSenal(respuestas: readonly RespuestaCodificada[]): boolean {
  return respuestas.some((r) => {
    const neutras = r.preguntaCodigo ? OPCIONES_NEUTRAS[r.preguntaCodigo] : undefined;
    if (!neutras) {
      return false;
    }
    return r.opcionCodigos.some((codigo) => codigo === null || !neutras.includes(codigo));
  });
}

/** Lo minimo de un reporte cercano para decidir si entra en el grupo. */
export interface ReporteAgrupable {
  id: number;
  ciudadanoId: number;
  tipoSistema: TipoSistemaAgua;
  conSenal: boolean;
}

/**
 * Si un reporte ya clasificado pertenece al grupo de un punto critico de tipo
 * `tipoGrupo`. Es la misma regla que `seleccionarGrupo`, mirada desde el punto ya
 * formado: la usan el detalle y la derivacion sugerida de su alerta, para mostrar
 * y contar los reportes del punto y no todos los del area.
 *
 * - `null` (se formo sin agrupar por sistema, o antes de B2.2): basta con señal.
 * - Tipo concreto: ese tipo o DESCONOCIDO, con señal.
 * - DESCONOCIDO: solo desconocidos, con señal.
 */
export function perteneceAlGrupo(
  reporte: { tipoSistema: TipoSistemaAgua; conSenal: boolean },
  tipoGrupo: TipoSistemaAgua | null,
): boolean {
  if (!reporte.conSenal) {
    return false;
  }
  if (tipoGrupo === null) {
    return true;
  }
  return reporte.tipoSistema === tipoGrupo || reporte.tipoSistema === 'DESCONOCIDO';
}

export function ciudadanosDistintos(reportes: readonly { ciudadanoId: number }[]): number {
  return new Set(reportes.map((r) => r.ciudadanoId)).size;
}

/** Tipos concretos: los que pueden dar nombre a un grupo. */
const TIPOS_CONCRETOS: readonly TipoSistemaAgua[] = ['RED', 'POZO', 'SUPERFICIAL'];

export interface GrupoSeleccionado<T> {
  reportes: T[];
  /** Tipo del grupo; `null` si no se agrupa por sistema. */
  tipoSistema: TipoSistemaAgua | null;
}

/**
 * Elige, entre `candidatos`, los que forman grupo con un reporte de tipo
 * `tipoReferencia`. Solo considera los que tienen señal.
 *
 * - Sin `agruparPorSistema`: todos los que tienen señal (`tipoSistema: null`).
 * - Referencia ENVASADA: grupo vacio.
 * - Referencia concreta (RED, POZO, SUPERFICIAL): ese tipo mas los DESCONOCIDO.
 * - Referencia DESCONOCIDO: no se mezclan tipos; se prueba cada tipo concreto
 *   (mas los desconocidos) y gana el que reune mas ciudadanos distintos. Si no hay
 *   ninguno concreto, el grupo es solo de desconocidos.
 */
export function seleccionarGrupo<T extends ReporteAgrupable>(
  candidatos: readonly T[],
  tipoReferencia: TipoSistemaAgua,
  agruparPorSistema: boolean,
): GrupoSeleccionado<T> {
  const conSenal = candidatos.filter((r) => r.conSenal);
  if (!agruparPorSistema) {
    return { reportes: conSenal, tipoSistema: null };
  }
  if (tipoReferencia === 'ENVASADA') {
    return { reportes: [], tipoSistema: 'ENVASADA' };
  }

  const desconocidos = conSenal.filter((r) => r.tipoSistema === 'DESCONOCIDO');
  const deTipo = (tipo: TipoSistemaAgua): T[] => [
    ...conSenal.filter((r) => r.tipoSistema === tipo),
    ...desconocidos,
  ];

  if (tipoReferencia !== 'DESCONOCIDO') {
    return { reportes: deTipo(tipoReferencia), tipoSistema: tipoReferencia };
  }

  let mejor: GrupoSeleccionado<T> = { reportes: desconocidos, tipoSistema: 'DESCONOCIDO' };
  for (const tipo of TIPOS_CONCRETOS) {
    const grupo = deTipo(tipo);
    // Estrictamente mayor que el de solo desconocidos: un tipo concreto sin
    // reportes propios no le cambia el nombre al grupo.
    if (
      grupo.length > desconocidos.length &&
      ciudadanosDistintos(grupo) > ciudadanosDistintos(mejor.reportes)
    ) {
      mejor = { reportes: grupo, tipoSistema: tipo };
    }
  }
  return mejor;
}

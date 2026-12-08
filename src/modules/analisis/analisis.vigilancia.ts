/**
 * Reglas PURAS de la Fase 4 (vigilancia para salud publica). Sin Prisma ni imports
 * de runtime, para poder testearlas con `node --test` (ver `agrupamiento.ts`).
 *
 *  - Señales de un reporte (aspecto, particulas, olor, sabor, servicio, malestar).
 *  - Perfil por fuente: porcentaje de reportes con cada señal (B4.1).
 *  - Pico contra linea de base (B4.5, NHMRC): ultimos 7 dias contra la media
 *    semanal de las 8 semanas previas.
 *  - Celdas CSV para la exportacion (B4.6), a prueba de inyeccion de formulas.
 */
import type { RespuestaCodificada } from '../../shared/agrupamiento';

export type Senal = 'color' | 'particulas' | 'olor' | 'sabor' | 'servicio' | 'malestar';

/** Pregunta del cuestionario que responde cada señal (codigos de v1 y v2). */
export const PREGUNTA_POR_SENAL: Readonly<Record<Senal, string>> = {
  color: 'AGUA_COLOR',
  particulas: 'AGUA_PARTICULAS',
  olor: 'AGUA_OLOR',
  sabor: 'AGUA_SABOR',
  servicio: 'AGUA_SERVICIO',
  malestar: 'AGUA_MALESTAR',
};

export const SENALES = Object.keys(PREGUNTA_POR_SENAL) as Senal[];

/**
 * `true` = la respuesta tiene alguna opcion no neutra; `false` = solo neutras;
 * `null` = el reporte no respondio esa pregunta (la v1 no tenia olor ni servicio).
 * El `null` importa: contarlo como "sin señal" bajaria el porcentaje en silencio.
 *
 * `neutras` es `OPCIONES_NEUTRAS` de `shared/agrupamiento.ts` (se recibe por
 * parametro para que este modulo no tenga imports de runtime).
 */
export function senalesDe(
  respuestas: readonly RespuestaCodificada[],
  neutras: Readonly<Record<string, readonly string[]>>,
): Record<Senal, boolean | null> {
  const resultado = {} as Record<Senal, boolean | null>;
  for (const senal of SENALES) {
    const pregunta = PREGUNTA_POR_SENAL[senal];
    const respuesta = respuestas.find((r) => r.preguntaCodigo === pregunta);
    if (!respuesta || respuesta.opcionCodigos.length === 0) {
      resultado[senal] = null;
      continue;
    }
    const neutrasDeLaPregunta = neutras[pregunta] ?? [];
    resultado[senal] = respuesta.opcionCodigos.some((c) => c === null || !neutrasDeLaPregunta.includes(c));
  }
  return resultado;
}

export interface FilaPerfil {
  /** Codigo de la opcion de `AGUA_FUENTE` (null si no se respondio). */
  fuenteCodigo: string | null;
  categoria: string;
  criticidad: number | null;
  senales: Record<Senal, boolean | null>;
}

export interface ConteoSenal {
  con: number;
  /** Reportes que respondieron la pregunta: el denominador. */
  respondidas: number;
  /** 0..100 con un decimal; null si nadie la respondio. */
  porcentaje: number | null;
}

export interface GrupoPerfil {
  clave: string;
  reportes: number;
  criticidadPromedio: number | null;
  senales: Record<Senal, ConteoSenal>;
}

/** Agrupa por la clave que se pida (opcion de la fuente o categoria JMP). Ordena por cantidad. */
export function agruparPerfil(filas: readonly FilaPerfil[], claveDe: (fila: FilaPerfil) => string): GrupoPerfil[] {
  const grupos = new Map<string, FilaPerfil[]>();
  for (const fila of filas) {
    const clave = claveDe(fila);
    const lista = grupos.get(clave) ?? [];
    lista.push(fila);
    grupos.set(clave, lista);
  }

  return [...grupos.entries()]
    .map(([clave, lista]) => {
      const conCriticidad = lista.filter((f) => f.criticidad !== null);
      const senales = {} as Record<Senal, ConteoSenal>;
      for (const senal of SENALES) {
        const respondidas = lista.filter((f) => f.senales[senal] !== null).length;
        const con = lista.filter((f) => f.senales[senal] === true).length;
        senales[senal] = { con, respondidas, porcentaje: porcentaje(con, respondidas) };
      }
      return {
        clave,
        reportes: lista.length,
        criticidadPromedio:
          conCriticidad.length === 0
            ? null
            : redondear(conCriticidad.reduce((s, f) => s + (f.criticidad ?? 0), 0) / conCriticidad.length, 2),
        senales,
      };
    })
    .sort((a, b) => b.reportes - a.reportes || a.clave.localeCompare(b.clave));
}

export const SEMANAS_BASE = 8;

export interface EvaluacionPico {
  esPico: boolean;
  /** Media semanal de las 8 semanas de base. */
  mediaBase: number;
  /** Cuantas veces la media: null si la base es 0. */
  razon: number | null;
}

/**
 * Hay pico si la ventana llega al minimo Y a `factor` veces la media de la base.
 * Con base 0 alcanza con el minimo: un distrito que nunca reportaba y de golpe
 * junta `minimo` reportes en una semana es exactamente lo que hay que mirar.
 */
export function evaluarPico(
  reportesVentana: number,
  reportesBase: number,
  factor: number,
  minimo: number,
): EvaluacionPico {
  const mediaBase = reportesBase / SEMANAS_BASE;
  const esPico = reportesVentana >= minimo && reportesVentana >= factor * mediaBase;
  return {
    esPico,
    mediaBase: redondear(mediaBase, 2),
    razon: mediaBase === 0 ? null : redondear(reportesVentana / mediaBase, 2),
  };
}

/**
 * Lunes de la semana de una fecha `YYYY-MM-DD` (ya expresada en la zona local).
 * Es la clave de "una vez por distrito y semana".
 */
export function lunesDeLaSemana(fechaLocal: string): string {
  const [anio, mes, dia] = fechaLocal.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  const diaSemana = (fecha.getUTCDay() + 6) % 7; // lunes = 0
  fecha.setUTCDate(fecha.getUTCDate() - diaSemana);
  return fecha.toISOString().slice(0, 10);
}

/**
 * Una celda CSV. Comillas si hace falta y, sobre todo, NEUTRALIZA formulas: un
 * valor que empieza con `=`, `+`, `-`, `@`, tab o retorno de carro lo ejecuta
 * Excel al abrir el archivo (inyeccion CSV). Se le antepone un apostrofo.
 * Los numeros se escriben tal cual (un `-25.3` es una latitud, no una formula).
 */
export function celdaCsv(valor: string | number | boolean | null | undefined): string {
  if (valor === null || valor === undefined) {
    return '';
  }
  if (typeof valor === 'number' || typeof valor === 'boolean') {
    return String(valor);
  }
  let texto = valor;
  if (/^[=+\-@\t\r]/.test(texto)) {
    texto = `'${texto}`;
  }
  return /[",\n\r;]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function filaCsv(valores: readonly (string | number | boolean | null | undefined)[]): string {
  return valores.map(celdaCsv).join(',');
}

export function porcentaje(parte: number, total: number): number | null {
  return total === 0 ? null : redondear((parte * 100) / total, 1);
}

export function redondear(valor: number, decimales: number): number {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
}

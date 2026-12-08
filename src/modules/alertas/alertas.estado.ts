import type { EstadoAlerta, ResultadoVerificacion } from '@prisma/client';

/**
 * Maquina de estados de una alerta (ERS §5.4), validada en backend. Cada clave
 * es el estado actual; el arreglo, los estados a los que puede transicionar.
 * `CERRADA` y `DESCARTADA` son terminales (sin salidas).
 *
 *   NUEVA -> EN_REVISION
 *   EN_REVISION -> DERIVADA | CERRADA | DESCARTADA
 *   DERIVADA -> CERRADA
 *
 * Se tipa con `import type` (sin cargar el runtime de Prisma): los literales
 * coinciden con los valores del enum `EstadoAlerta`.
 */
export const TRANSICIONES_ALERTA: Record<EstadoAlerta, EstadoAlerta[]> = {
  NUEVA: ['EN_REVISION'],
  EN_REVISION: ['DERIVADA', 'CERRADA', 'DESCARTADA'],
  DERIVADA: ['CERRADA'],
  CERRADA: [],
  DESCARTADA: [],
};

export function esTransicionValida(actual: EstadoAlerta, nuevo: EstadoAlerta): boolean {
  return TRANSICIONES_ALERTA[actual].includes(nuevo);
}

export function esEstadoTerminal(estado: EstadoAlerta): boolean {
  return TRANSICIONES_ALERTA[estado].length === 0;
}

/**
 * Nombre legible de cada estado. El valor del enum ('EN_REVISION') no se muestra
 * nunca a una persona: los mensajes de error que ve el analista usan esto.
 */
export const ETIQUETAS_ESTADO_ALERTA: Record<EstadoAlerta, string> = {
  NUEVA: 'Nueva',
  EN_REVISION: 'En revision',
  DERIVADA: 'Derivada',
  CERRADA: 'Cerrada',
  DESCARTADA: 'Descartada',
};

export function etiquetaEstado(estado: EstadoAlerta): string {
  return ETIQUETAS_ESTADO_ALERTA[estado];
}

/**
 * Resultados de la verificacion que admite cada estado terminal. Es obligatorio
 * elegir uno al cerrar o descartar, y prohibido en cualquier otra transicion.
 *
 * - CERRADA: se atendio. Puede haberse confirmado (inspeccion o laboratorio), no
 *   confirmado, o cerrarse sin llegar a verificar.
 * - DESCARTADA: no amerita accion. Un descarte no puede ser "confirmado": si se
 *   confirmo, se cierra.
 */
export const RESULTADOS_POR_ESTADO: Partial<Record<EstadoAlerta, ResultadoVerificacion[]>> = {
  CERRADA: ['CONFIRMADO_INSPECCION', 'CONFIRMADO_LABORATORIO', 'NO_CONFIRMADO', 'SIN_VERIFICAR'],
  DESCARTADA: ['REPORTE_NO_VALIDO', 'NO_CONFIRMADO', 'SIN_VERIFICAR'],
};

export function requiereResultado(estado: EstadoAlerta): boolean {
  return RESULTADOS_POR_ESTADO[estado] !== undefined;
}

export function esResultadoValido(estado: EstadoAlerta, resultado: ResultadoVerificacion): boolean {
  return RESULTADOS_POR_ESTADO[estado]?.includes(resultado) ?? false;
}

export const ETIQUETAS_RESULTADO_VERIFICACION: Record<ResultadoVerificacion, string> = {
  CONFIRMADO_INSPECCION: 'Confirmado por inspeccion',
  CONFIRMADO_LABORATORIO: 'Confirmado por laboratorio',
  NO_CONFIRMADO: 'No confirmado',
  REPORTE_NO_VALIDO: 'Reporte no valido',
  SIN_VERIFICAR: 'Sin verificar',
};

export function etiquetaResultado(resultado: ResultadoVerificacion): string {
  return ETIQUETAS_RESULTADO_VERIFICACION[resultado];
}

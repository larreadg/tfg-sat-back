import { Prisma } from '@prisma/client';

/**
 * Hasta donde ve alertas quien consulta el analisis. Es el valor de
 * `organismoDelUsuario` (alertas.service.ts), leido de la DB y no del token:
 *   - `null`: sin restriccion (ADMIN y analistas sin organismo);
 *   - un id: solo las alertas de ese organismo (0 = ninguna, falla cerrado).
 *
 * Solo acota las ALERTAS. Los reportes no: el listado de reportes es comun a
 * todos los roles del panel, y sus agregados (fuentes, malestar, cobertura)
 * cuentan lo mismo para cualquiera. Las metricas de alertas, en cambio, tienen
 * que coincidir con lo que la persona ve en su bandeja de Alertas.
 */
export type AlcanceAlertas = number | null;

/** Filtro Prisma de `Alerta` para el alcance. */
export function whereAlcanceAlertas(alcance: AlcanceAlertas): Prisma.AlertaWhereInput {
  return alcance === null ? {} : { organismoId: alcance };
}

/**
 * Lo mismo para SQL crudo, como condicion extra (`AND ...`). Las consultas que
 * lo usan llaman `a` a la tabla `"Alerta"`.
 */
export function sqlAlcanceAlertas(alcance: AlcanceAlertas): Prisma.Sql {
  return alcance === null ? Prisma.empty : Prisma.sql`AND a."organismoId" = ${alcance}`;
}

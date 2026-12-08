-- CreateEnum
CREATE TYPE "TipoSistemaAgua" AS ENUM ('RED', 'POZO', 'SUPERFICIAL', 'ENVASADA', 'DESCONOCIDO');

-- AlterTable: las configuraciones existentes quedan con el agrupamiento activo
-- (decision del 08/12/2026, plan de comentarios de expertas B2.2).
ALTER TABLE "ConfiguracionCriticidad" ADD COLUMN "agruparPorSistema" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: los puntos ya consolidados no tienen tipo ni conteo de ciudadanos;
-- se completan la proxima vez que un reporte los actualice.
ALTER TABLE "PuntoCritico" ADD COLUMN "cantidadCiudadanos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "tipoSistema" "TipoSistemaAgua";

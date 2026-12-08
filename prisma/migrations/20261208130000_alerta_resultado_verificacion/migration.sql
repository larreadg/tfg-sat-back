-- CreateEnum
CREATE TYPE "ResultadoVerificacion" AS ENUM ('CONFIRMADO_INSPECCION', 'CONFIRMADO_LABORATORIO', 'NO_CONFIRMADO', 'REPORTE_NO_VALIDO', 'SIN_VERIFICAR');

-- AlterTable
ALTER TABLE "Alerta" ADD COLUMN "resultadoVerificacion" "ResultadoVerificacion";

-- AlterTable
ALTER TABLE "CambioEstadoAlerta" ADD COLUMN "resultadoVerificacion" "ResultadoVerificacion";

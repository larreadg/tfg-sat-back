-- AlterEnum
ALTER TYPE "EventoWebhook" ADD VALUE 'PICO_REPORTES';

-- AlterTable
ALTER TABLE "ConfiguracionCriticidad" ADD COLUMN     "picoFactor" DECIMAL(4,2) NOT NULL DEFAULT 2,
ADD COLUMN     "picoMinReportes" INTEGER NOT NULL DEFAULT 5;

-- CreateTable
CREATE TABLE "PicoReportes" (
    "id" SERIAL NOT NULL,
    "departamento" TEXT NOT NULL DEFAULT '',
    "distrito" TEXT NOT NULL,
    "semana" DATE NOT NULL,
    "reportesVentana" INTEGER NOT NULL,
    "mediaBase" DECIMAL(8,2) NOT NULL,
    "factorUmbral" DECIMAL(4,2) NOT NULL,
    "minReportes" INTEGER NOT NULL,
    "reporteId" INTEGER,
    "fechaCreacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PicoReportes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PicoReportes_fechaCreacion_idx" ON "PicoReportes"("fechaCreacion");

-- CreateIndex
CREATE UNIQUE INDEX "PicoReportes_departamento_distrito_semana_key" ON "PicoReportes"("departamento", "distrito", "semana");

-- AddForeignKey
ALTER TABLE "PicoReportes" ADD CONSTRAINT "PicoReportes_reporteId_fkey" FOREIGN KEY ("reporteId") REFERENCES "Reporte"("id") ON DELETE SET NULL ON UPDATE CASCADE;


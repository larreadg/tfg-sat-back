-- CreateEnum
CREATE TYPE "OrigenZonaRiesgo" AS ENUM ('ESTUDIO', 'LABORATORIO', 'DENUNCIA', 'MALLA_BASE', 'OTRO');

-- AlterTable: el default solo sirve para completar las zonas que ya existen; se
-- quita enseguida porque desde ahora el origen es obligatorio y lo elige quien
-- dibuja la zona.
ALTER TABLE "ZonaRiesgo" ADD COLUMN "origen" "OrigenZonaRiesgo" NOT NULL DEFAULT 'OTRO',
ADD COLUMN "origenDetalle" TEXT NOT NULL DEFAULT 'Cargada antes de exigir el origen';

ALTER TABLE "ZonaRiesgo" ALTER COLUMN "origen" DROP DEFAULT,
ALTER COLUMN "origenDetalle" DROP DEFAULT;

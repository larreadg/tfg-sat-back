-- CreateTable
CREATE TABLE "Organismo" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "sigla" TEXT NOT NULL,
    "descripcion" TEXT,
    "correoContacto" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "usuarioCreacionId" INTEGER,
    "usuarioActualizacionId" INTEGER,
    "fechaCreacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fechaActualizacion" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organismo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organismo_sigla_key" ON "Organismo"("sigla");

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN "organismoId" INTEGER;

-- AlterTable
ALTER TABLE "Alerta" ADD COLUMN "organismoId" INTEGER;

-- AlterTable
ALTER TABLE "CambioEstadoAlerta" ADD COLUMN "organismoId" INTEGER;

-- AlterTable
ALTER TABLE "ReglaWebhook" ADD COLUMN "enviarAlOrganismo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "organismoIds" INTEGER[];

-- Las reglas existentes quedan con la lista vacia (= no filtra por organismo) y no
-- en NULL, igual que una regla creada desde la API.
UPDATE "ReglaWebhook" SET "organismoIds" = '{}' WHERE "organismoIds" IS NULL;

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_organismoId_fkey" FOREIGN KEY ("organismoId") REFERENCES "Organismo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alerta" ADD CONSTRAINT "Alerta_organismoId_fkey" FOREIGN KEY ("organismoId") REFERENCES "Organismo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CambioEstadoAlerta" ADD CONSTRAINT "CambioEstadoAlerta_organismoId_fkey" FOREIGN KEY ("organismoId") REFERENCES "Organismo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organismo" ADD CONSTRAINT "Organismo_usuarioCreacionId_fkey" FOREIGN KEY ("usuarioCreacionId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organismo" ADD CONSTRAINT "Organismo_usuarioActualizacionId_fkey" FOREIGN KEY ("usuarioActualizacionId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Organismos iniciales (Fase 3, reunion con las expertas). Sin correo de contacto:
-- lo carga el ADMIN desde el panel. Idempotente por la sigla.
INSERT INTO "Organismo" ("nombre", "sigla", "descripcion", "fechaActualizacion") VALUES
  ('Ente Regulador de Servicios Sanitarios', 'ERSSAN', 'Regulador del servicio de agua potable y saneamiento (Ley 1614/2000). Destinatario principal.', CURRENT_TIMESTAMP),
  ('Direccion General de Salud Ambiental', 'DIGESA', 'Ministerio de Salud Publica. Aguaterias y casos con malestar.', CURRENT_TIMESTAMP),
  ('Servicio Nacional de Saneamiento Ambiental', 'SENASA', 'Ministerio de Salud Publica. Juntas de saneamiento.', CURRENT_TIMESTAMP)
ON CONFLICT ("sigla") DO NOTHING;

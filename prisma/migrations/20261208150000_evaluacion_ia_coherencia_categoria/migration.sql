-- CreateEnum
CREATE TYPE "CoherenciaFotos" AS ENUM ('COHERENTE', 'PARCIAL', 'INCOHERENTE', 'SIN_FOTOS');

-- CreateEnum
CREATE TYPE "CategoriaProbable" AS ENUM ('ACEPTABILIDAD_RED', 'POSIBLE_QUIMICO', 'POSIBLE_MICROBIOLOGICO', 'SERVICIO', 'SALUD', 'SIN_INDICIOS', 'INDETERMINADO');

-- AlterTable
ALTER TABLE "EvaluacionIa" ADD COLUMN "categoriaProbable" "CategoriaProbable",
ADD COLUMN "coherenciaFotos" "CoherenciaFotos";

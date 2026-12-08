-- CreateEnum
CREATE TYPE "SeccionAnexoCalidad" AS ENUM ('A', 'B', 'C');

-- CreateEnum
CREATE TYPE "TipoParametroCalidad" AS ENUM ('FISICO', 'QUIMICO', 'MICROBIOLOGICO');

-- CreateTable
CREATE TABLE "ParametroCalidad" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "seccion" "SeccionAnexoCalidad" NOT NULL,
    "grupo" TEXT NOT NULL,
    "tipo" "TipoParametroCalidad" NOT NULL,
    "unidad" TEXT,
    "limiteMin" DECIMAL(12,4),
    "limiteMax" DECIMAL(12,4),
    "limiteTexto" TEXT NOT NULL,
    "recomendadoTexto" TEXT NOT NULL,
    "frecuencia" TEXT NOT NULL,
    "observacion" TEXT,
    "cualitativo" BOOLEAN NOT NULL DEFAULT false,
    "admiteResultado" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL,
    "norma" TEXT NOT NULL,

    CONSTRAINT "ParametroCalidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MuestraLaboratorio" (
    "id" SERIAL NOT NULL,
    "alertaId" INTEGER NOT NULL,
    "fechaMuestra" DATE NOT NULL,
    "puntoMuestreo" TEXT NOT NULL,
    "laboratorio" TEXT NOT NULL,
    "observacion" TEXT,
    "usuarioCreacionId" INTEGER NOT NULL,
    "fechaCreacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MuestraLaboratorio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultadoParametro" (
    "id" SERIAL NOT NULL,
    "muestraId" INTEGER NOT NULL,
    "parametroId" INTEGER NOT NULL,
    "valor" DECIMAL(12,4),
    "aceptable" BOOLEAN,

    CONSTRAINT "ResultadoParametro_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ParametroCalidad_codigo_key" ON "ParametroCalidad"("codigo");

-- CreateIndex
CREATE INDEX "MuestraLaboratorio_alertaId_idx" ON "MuestraLaboratorio"("alertaId");

-- CreateIndex
CREATE UNIQUE INDEX "ResultadoParametro_muestraId_parametroId_key" ON "ResultadoParametro"("muestraId", "parametroId");

-- AddForeignKey
ALTER TABLE "MuestraLaboratorio" ADD CONSTRAINT "MuestraLaboratorio_alertaId_fkey" FOREIGN KEY ("alertaId") REFERENCES "Alerta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MuestraLaboratorio" ADD CONSTRAINT "MuestraLaboratorio_usuarioCreacionId_fkey" FOREIGN KEY ("usuarioCreacionId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultadoParametro" ADD CONSTRAINT "ResultadoParametro_muestraId_fkey" FOREIGN KEY ("muestraId") REFERENCES "MuestraLaboratorio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultadoParametro" ADD CONSTRAINT "ResultadoParametro_parametroId_fkey" FOREIGN KEY ("parametroId") REFERENCES "ParametroCalidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Catalogo del Anexo III (fijo). Transcripto a mano de las paginas 52 a 54 del PDF
-- oficial (`comentarios/2-reglamento_de_calidad_para_permisionarios.pdf`), con el
-- texto de las celdas tal cual figura. El arsenico (0,5 mg/l) se transcribe como
-- esta impreso aunque la guia OMS sea 0,01 mg/l: no se corrige la norma.
INSERT INTO "ParametroCalidad" ("codigo", "nombre", "seccion", "grupo", "tipo", "unidad", "limiteMin", "limiteMax", "limiteTexto", "recomendadoTexto", "frecuencia", "observacion", "cualitativo", "admiteResultado", "orden", "norma") VALUES
  ('COLOR', 'Color', 'A', 'Características físicas', 'FISICO', 'UCV', NULL, 15, '15', '≤5', 'Horaria', NULL, false, true, 1, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('SABOR_OLOR', 'Sabor y olor', 'A', 'Características físicas', 'FISICO', NULL, NULL, NULL, 'Aceptable', 'Aceptable', 'Horaria', 'No desagradable para la mayoría de los consumidores.', true, true, 2, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('TURBIEDAD', 'Turbiedad', 'A', 'Características físicas', 'FISICO', 'UNT', NULL, 5, '5', '<1', 'Horaria', '95% del tiempo. De preferencia <1.', false, true, 3, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('PH_POZOS', 'pH (pozos)', 'A', 'Características físicas', 'FISICO', NULL, 6.5, 8.5, '6,5 a 8,5', '6,5 a 8,5', 'Horaria', '90% del tiempo. El Prestador debe asegurar el suministro de agua no agresiva ni incrustante al Sistema de Distribución.', false, true, 4, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('PH_PLANTAS', 'pH (plantas)', 'A', 'Características físicas', 'FISICO', NULL, NULL, NULL, 'PHs +/- 1', 'PHs +/- 1', 'Horaria', NULL, true, true, 5, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('CONDUCTIVIDAD', 'Conductividad', 'A', 'Características físicas', 'FISICO', 'µs/cm', NULL, 1250, '1.250', '≥400', 'Diaria', NULL, false, true, 6, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('ALUMINIO', 'Aluminio (Al)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 0.2, '0,2', '≤0,2', 'Diaria', NULL, false, true, 7, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('CALCIO', 'Calcio (Ca+2)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 100, '100', '≤100', 'Diaria', NULL, false, true, 8, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('MAGNESIO', 'Magnesio (Mg+2)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 50, '50', '≤30', 'Diaria', NULL, false, true, 9, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('POTASIO', 'Potasio (K+1)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 12, '12', '≤10', 'Diaria', NULL, false, true, 10, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('ALCALINIDAD', 'Alcalinidad (M) en (CaCO3)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 250, '250', '≤120', 'Horaria', NULL, false, true, 11, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('CLORO_LIBRE', 'Cloro libre residual', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 2.0, '2,0', '0,20 – 0,50', 'Horaria', 'Sujeto a la necesidad de la calidad bacteriológica en el punto de suministro al Usuario.', false, true, 12, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('DUREZA_TOTAL', 'Dureza total en (CaCO3)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 400, '400', '≤250', 'Diaria', NULL, false, true, 13, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('STD', 'Sólidos totales disueltos (STD)', 'A', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 1000, '1000', '≤1000', 'Diaria', NULL, false, true, 14, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('ARSENICO', 'Arsénico (As)', 'B', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 0.5, '0,5', '0', 'Mensual', NULL, false, true, 15, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('NITRATO', 'Nitrato (NO3)', 'B', 'Componentes inorgánicos', 'QUIMICO', 'mg/l', NULL, 45, '45', '0', 'Diaria', 'En caso que no se pueda suministrar agua con un contenido inferior de Nitratos, el Ministerio de Salud Pública y Bienestar Social debe autorizar el abastecimiento, pues los problemas que se derivarían de la falta de agua son evidentemente mayores. Además, debe advertirse a la población de no usar el agua para la preparación de la alimentación del Lactante.', false, true, 16, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('COLIFORMES_FECALES_MF', 'Bacterias coliformes fecales', 'C', 'Bacteriológicos básicos: método membrana filtrante', 'MICROBIOLOGICO', 'UFC/100ml', NULL, 0, '0', '0', 'Diaria', NULL, false, true, 17, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('COLIFORMES_TOTALES_MF', 'Bacterias coliformes totales', 'C', 'Bacteriológicos básicos: método membrana filtrante', 'MICROBIOLOGICO', 'UFC/100ml', NULL, 0, '0', '0', 'Diaria', 'En el 98% de las muestras examinadas durante el año y se examinan suficientes muestras.', false, true, 18, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('COLIFORMES_TOTALES_MF_95', 'Bacterias coliformes totales', 'C', 'Bacteriológicos básicos: método membrana filtrante', 'MICROBIOLOGICO', 'UFC/100ml', NULL, 3, '3', '0', 'Diaria', 'En el 95% de las muestras examinadas durante el año y se examinan suficientes muestras.', false, false, 19, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('COLIFORMES_FECALES_TM', 'Bacterias coliformes fecales', 'C', 'Bacteriológicos básicos: método tubos múltiples', 'MICROBIOLOGICO', 'NMP/100ml', NULL, 0, '0', '0', 'Diaria', NULL, false, true, 20, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III'),
  ('COLIFORMES_TOTALES_TM', 'Bacterias coliformes totales', 'C', 'Bacteriológicos básicos: método tubos múltiples', 'MICROBIOLOGICO', 'NMP/100ml', NULL, 2.2, '≤2,2', '0', 'Diaria', 'En aquellos servicios en que la cantidad de muestras sean suficientes, no deben estar presentes en el 95% de las muestras extraídas durante cualquier periodo de 12 meses.', false, true, 21, 'Reglamento de Calidad en la Prestación del Servicio para Permisionarios (ERSSAN), Anexo III');

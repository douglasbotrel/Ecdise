-- Crédito Rural, primeira etapa: ficha da operação, checklist, modelos e condições por safra.
-- Só acrescenta tabelas; nada do que existe é alterado.
-- CreateTable
CREATE TABLE "operacoes_credito" (
    "id" TEXT NOT NULL,
    "projetoId" TEXT NOT NULL,
    "banco" TEXT,
    "agencia" TEXT,
    "linha" TEXT,
    "safra" TEXT,
    "finalidade" TEXT,
    "objeto" TEXT,
    "valorSolicitado" DOUBLE PRECISION,
    "valorAprovado" DOUBLE PRECISION,
    "limiteLinha" DOUBLE PRECISION,
    "taxaJuros" DOUBLE PRECISION,
    "prazoMeses" INTEGER,
    "carenciaMeses" INTEGER,
    "condicaoOrigem" TEXT,
    "observacoes" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operacoes_credito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_credito" (
    "id" TEXT NOT NULL,
    "projetoId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "fase" TEXT NOT NULL,
    "obrigatorio" BOOLEAN NOT NULL DEFAULT true,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "validade" TIMESTAMP(3),
    "observacao" TEXT,
    "responsavelId" TEXT,
    "documentoId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "itens_credito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelos_checklist" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "itens" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modelos_checklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "condicoes_safra" (
    "id" TEXT NOT NULL,
    "safra" TEXT NOT NULL,
    "linha" TEXT NOT NULL,
    "banco" TEXT,
    "finalidade" TEXT,
    "limite" DOUBLE PRECISION,
    "taxaJuros" DOUBLE PRECISION,
    "prazoMeses" INTEGER,
    "carenciaMeses" INTEGER,
    "fonte" TEXT,
    "observacoes" TEXT,
    "conferidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "condicoes_safra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "operacoes_credito_projetoId_key" ON "operacoes_credito"("projetoId");

-- CreateIndex
CREATE INDEX "itens_credito_projetoId_idx" ON "itens_credito"("projetoId");

-- CreateIndex
CREATE INDEX "condicoes_safra_safra_idx" ON "condicoes_safra"("safra");

-- AddForeignKey
ALTER TABLE "operacoes_credito" ADD CONSTRAINT "operacoes_credito_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_credito" ADD CONSTRAINT "itens_credito_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_credito" ADD CONSTRAINT "itens_credito_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_credito" ADD CONSTRAINT "itens_credito_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "documentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;


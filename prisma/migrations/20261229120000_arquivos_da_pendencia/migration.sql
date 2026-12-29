-- Arquivos anexados às ações de pendência e pedido ao cliente. Só acrescenta colunas; nada existente é alterado.
-- AlterTable
ALTER TABLE "acoes_pendencia" ADD COLUMN     "pedidoCliente" TEXT;

-- AlterTable
ALTER TABLE "documentos" ADD COLUMN     "acaoPendenciaId" TEXT,
ADD COLUMN     "enviarCliente" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "documentos_acaoPendenciaId_idx" ON "documentos"("acaoPendenciaId");

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_acaoPendenciaId_fkey" FOREIGN KEY ("acaoPendenciaId") REFERENCES "acoes_pendencia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

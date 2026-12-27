-- Cobrança de documentos do cliente por WhatsApp. Só acrescenta tabelas e colunas; nada existente é alterado.
-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "whatsapp" TEXT,
ADD COLUMN     "whatsappAutorizadoEm" TIMESTAMP(3),
ADD COLUMN     "whatsappAutorizadoPor" TEXT,
ADD COLUMN     "whatsappConfirmado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "whatsappContato" TEXT;

-- AlterTable
ALTER TABLE "tarefas" ADD COLUMN     "aguardandoCliente" TEXT;

-- AlterTable
ALTER TABLE "acoes_pendencia" ADD COLUMN     "dependeCliente" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "itens_credito" ADD COLUMN     "dependeCliente" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "solicitacoes_cliente" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "projetoId" TEXT,
    "chave" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "instrucao" TEXT,
    "prazo" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ABERTA',
    "motivo" TEXT,
    "recebidoEm" TIMESTAMP(3),
    "ultimaCobranca" TIMESTAMP(3),
    "vezesCobrada" INTEGER NOT NULL DEFAULT 0,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "solicitacoes_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cobrancas_cliente" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "whatsapp" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "itens" TEXT NOT NULL,
    "enviadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cobrancas_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracoes" (
    "chave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracoes_pkey" PRIMARY KEY ("chave")
);

-- CreateIndex
CREATE UNIQUE INDEX "solicitacoes_cliente_clienteId_chave_key" ON "solicitacoes_cliente"("clienteId", "chave");

-- CreateIndex
CREATE INDEX "cobrancas_cliente_clienteId_idx" ON "cobrancas_cliente"("clienteId");

-- AddForeignKey
ALTER TABLE "solicitacoes_cliente" ADD CONSTRAINT "solicitacoes_cliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitacoes_cliente" ADD CONSTRAINT "solicitacoes_cliente_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_cliente" ADD CONSTRAINT "cobrancas_cliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_cliente" ADD CONSTRAINT "cobrancas_cliente_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;


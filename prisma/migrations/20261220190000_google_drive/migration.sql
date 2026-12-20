-- Conexão com o Google Drive e pastas criadas por lá. Só acrescenta tabelas.
CREATE TABLE IF NOT EXISTS "integracoes" (
    "id" TEXT NOT NULL,
    "conta" TEXT NOT NULL,
    "credencial" TEXT NOT NULL,
    "erro" TEXT,
    "conectadoPor" TEXT,
    "conectadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integracoes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "pastas_drive" (
    "chave" TEXT NOT NULL,
    "pastaId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pastas_drive_pkey" PRIMARY KEY ("chave")
);

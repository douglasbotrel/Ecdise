-- Vários protocolos (processos no órgão) por projeto + pendências ligadas a cada protocolo.
-- Só acrescenta: nenhuma coluna, tabela ou linha existente é apagada.
-- É idempotente (IF NOT EXISTS) porque alguns bancos já receberam a tabela via `db push`.

-- 1) Tabela de processos
CREATE TABLE IF NOT EXISTS "processos_orgao" (
    "id" TEXT NOT NULL,
    "projetoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'OUTRO',
    "codigoOrgao" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "tarefaId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "processos_orgao_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "processos_orgao_projetoId_idx" ON "processos_orgao"("projetoId");
CREATE UNIQUE INDEX IF NOT EXISTS "processos_orgao_projetoId_codigoOrgao_key" ON "processos_orgao"("projetoId", "codigoOrgao");

DO $$ BEGIN
    ALTER TABLE "processos_orgao" ADD CONSTRAINT "processos_orgao_projetoId_fkey"
        FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2) Pendência passa a apontar para o protocolo (opcional: as antigas podem ficar sem)
ALTER TABLE "pendencias" ADD COLUMN IF NOT EXISTS "processoId" TEXT;

CREATE INDEX IF NOT EXISTS "pendencias_processoId_idx" ON "pendencias"("processoId");

DO $$ BEGIN
    ALTER TABLE "pendencias" ADD CONSTRAINT "pendencias_processoId_fkey"
        FOREIGN KEY ("processoId") REFERENCES "processos_orgao"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3) Projetos antigos: cria o processo a partir do protocolo gravado no próprio projeto
INSERT INTO "processos_orgao" ("id", "projetoId", "tipo", "codigoOrgao", "data", "atualizadoEm")
SELECT
    gen_random_uuid()::text,
    p."id",
    CASE p."caminhoSIGLA"
        WHEN 'recursos_hidricos'       THEN 'OUTORGA'
        WHEN 'recursos_florestais'     THEN 'FLORESTAL'
        WHEN 'licenciamento_ambiental' THEN 'LICENCIAMENTO'
        ELSE 'OUTRO'
    END,
    btrim(p."protocoloCodigoOrgao"),
    COALESCE(p."protocoloData", p."criadoEm"),
    CURRENT_TIMESTAMP
FROM "projetos" p
WHERE btrim(COALESCE(p."protocoloCodigoOrgao", '')) <> ''
  AND NOT EXISTS (SELECT 1 FROM "processos_orgao" x WHERE x."projetoId" = p."id")
ON CONFLICT DO NOTHING;

-- 4) Pendências já registradas: se o projeto tem UM só protocolo, não há dúvida de qual é
UPDATE "pendencias" pd
SET "processoId" = u."id"
FROM (
    SELECT "projetoId", MIN("id") AS "id"
    FROM "processos_orgao"
    GROUP BY "projetoId"
    HAVING COUNT(*) = 1
) u
WHERE pd."projetoId" = u."projetoId" AND pd."processoId" IS NULL;

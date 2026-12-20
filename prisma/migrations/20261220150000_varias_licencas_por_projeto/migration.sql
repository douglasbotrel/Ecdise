-- Um projeto pode ter várias licenças (ex.: licença ambiental + outorga).
-- Só troca o índice único por um comum: nenhuma licença existente é alterada ou apagada.
DROP INDEX IF EXISTS "licencas_projetoId_key";
CREATE INDEX IF NOT EXISTS "licencas_projetoId_idx" ON "licencas"("projetoId");

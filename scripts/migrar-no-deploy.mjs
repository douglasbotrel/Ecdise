// Roda dentro do `npm run build`. Só age no deploy de PRODUÇÃO da Vercel: aplica as migrações
// pendentes (prisma migrate deploy) antes de compilar, para o código novo nunca ir ao ar com o
// banco antigo. Nunca usa `db push`. Se a migração falhar, o build falha e a versão anterior
// continua no ar. Build local e Preview não tocam em banco nenhum.
import { spawnSync } from 'node:child_process'

if (process.env.VERCEL_ENV !== 'production') {
  console.log('[migrações] fora do deploy de produção: nada a aplicar.')
  process.exit(0)
}
if (!process.env.DATABASE_URL) {
  console.error('[migrações] DATABASE_URL não está definida neste projeto da Vercel.')
  process.exit(1)
}

// O Neon recomenda a conexão direta (sem pooler) para migrações
const url = process.env.DATABASE_URL.replace(/-pooler(?=\.[^/]*neon\.tech)/, '')
const r = spawnSync('npx prisma migrate deploy', {
  shell: true, stdio: 'inherit', env: { ...process.env, DATABASE_URL: url },
})
if (r.status !== 0) {
  console.error('[migrações] falhou: deploy cancelado. Se o erro for P3005, falta o baseline (docs/migracoes.md).')
}
process.exit(r.status ?? 1)

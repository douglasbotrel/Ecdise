import { NextResponse } from 'next/server'
import type { JWTPayload } from '@/lib/auth'

/**
 * Resposta padrão para erros inesperados. Separa o caso "código publicado antes da migração"
 * (P2021 tabela / P2022 coluna inexistente), que antes aparecia só como "Erro interno".
 * O detalhe técnico só vai para o ADMIN.
 */
export function responderErro(contexto: string, error: unknown, user: JWTPayload | null) {
  console.error(contexto, error)
  const code = (error as any)?.code
  if (code === 'P2002') {
    return NextResponse.json({ error: 'Este registro já existe.' }, { status: 409 })
  }
  const desatualizado = code === 'P2021' || code === 'P2022'
  const detalhe = user?.role === 'ADMIN' ? String((error as any)?.message || error).slice(-400).trim() : undefined
  return NextResponse.json({
    error: desatualizado
      ? 'O banco de dados está desatualizado: falta aplicar a migração (npm run db:deploy).'
      : 'Erro interno',
    ...(detalhe ? { detalhe } : {}),
  }, { status: desatualizado ? 503 : 500 })
}

import { NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { getCurrentUser, type JWTPayload } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { limparTextoErro, origemDoErro } from '@/lib/limparErro'

export const ACAO_ERRO = 'ERRO'
const DIAS_GUARDADOS = 90

/** Guarda o erro no Log e devolve o código que aparece para o usuário. Nunca lança. */
export async function registrarErro(contexto: string, error: unknown, usuarioId?: string | null): Promise<string> {
  const codigo = `E-${randomBytes(4).toString('hex').toUpperCase()}`
  console.error(codigo, contexto, error)
  try {
    await prisma.log.create({
      data: {
        usuarioId: usuarioId || null, acao: ACAO_ERRO, entidade: contexto.slice(0, 200), entidadeId: codigo,
        detalhes: JSON.stringify({ mensagem: limparTextoErro(error), tipo: (error as any)?.code || (error as any)?.name || null, onde: origemDoErro(error) }),
      },
    })
    // Limpeza ocasional: erro antigo não serve para nada
    if (Math.random() < 0.02) {
      await prisma.log.deleteMany({ where: { acao: ACAO_ERRO, criadoEm: { lt: new Date(Date.now() - DIAS_GUARDADOS * 86_400_000) } } })
    }
  } catch (e) {
    console.error(codigo, 'não foi possível guardar o erro', e)
  }
  return codigo
}

/**
 * Resposta padrão para erros inesperados: registra e devolve um código que a equipe informa ao ADM
 * (Cadastro Base → Erros). Separa o caso "código publicado antes da migração" (P2021 tabela /
 * P2022 coluna inexistente). O detalhe técnico só vai para o ADMIN.
 */
export async function responderErro(contexto: string, error: unknown, usuario?: JWTPayload | null, mensagem = 'Erro interno') {
  const code = (error as any)?.code
  if (code === 'P2002') {
    return NextResponse.json({ error: 'Este registro já existe.' }, { status: 409 })
  }
  const user = usuario === undefined ? await getCurrentUser() : usuario
  const codigo = await registrarErro(contexto, error, user?.id)
  const desatualizado = code === 'P2021' || code === 'P2022'
  const texto = desatualizado ? 'O banco de dados está desatualizado: falta aplicar a migração (npm run db:deploy).' : mensagem
  return NextResponse.json({
    error: `${texto.replace(/\.$/, '')}. Código: ${codigo}`,
    codigo,
    ...(user?.role === 'ADMIN' ? { detalhe: limparTextoErro(error) } : {}),
  }, { status: desatualizado ? 503 : 500 })
}

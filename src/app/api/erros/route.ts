import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { ACAO_ERRO, registrarErro, responderErro } from '@/lib/erroApi'

export const dynamic = 'force-dynamic'
const POR_HORA = 20

// GET ?codigo= — erros recentes, só para o ADMIN
export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Só o Administrador vê os erros' }, { status: 403 })
  try {
    const codigo = request.nextUrl.searchParams.get('codigo')?.trim()
    const logs = await prisma.log.findMany({
      where: { acao: ACAO_ERRO, ...(codigo && { entidadeId: { contains: codigo, mode: 'insensitive' as const } }) },
      orderBy: { criadoEm: 'desc' }, take: 100,
      include: { usuario: { select: { nome: true } } },
    })
    return NextResponse.json({
      erros: logs.map(l => {
        let d: any = {}
        try { d = JSON.parse(l.detalhes || '{}') } catch {}
        return { id: l.id, codigo: l.entidadeId, contexto: l.entidade, criadoEm: l.criadoEm, usuario: l.usuario?.nome ?? null, mensagem: d.mensagem ?? '', tipo: d.tipo ?? null, onde: d.onde ?? null }
      }),
    })
  } catch (e) {
    return responderErro('GET /api/erros', e, user)
  }
}

// POST { mensagem, pilha, tela } — erro que aconteceu no navegador de quem está logado
export async function POST(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  try {
    // Uma tela em laço não pode encher o banco
    const recentes = await prisma.log.count({ where: { acao: ACAO_ERRO, usuarioId: user.id, criadoEm: { gt: new Date(Date.now() - 3_600_000) } } })
    if (recentes >= POR_HORA) return NextResponse.json({ codigo: null })
    const b = await request.json()
    const tela = String(b.tela ?? '').split('?')[0].slice(0, 120)
    const codigo = await registrarErro(`Tela ${tela}`, { name: 'Navegador', message: String(b.mensagem ?? '').slice(0, 2000), stack: String(b.pilha ?? '').slice(0, 4000) }, user.id)
    return NextResponse.json({ codigo }, { status: 201 })
  } catch (e) {
    return responderErro('POST /api/erros', e, user)
  }
}

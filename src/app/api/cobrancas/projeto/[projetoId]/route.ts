import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { responderErro } from '@/lib/erroApi'
import { clientesPendentes, exigirAdmin, lerConfigCobranca, PROJETO_COBRAVEL } from '@/lib/cobrancaServer'
import { itensDoProjeto } from '@/lib/cobranca'

export const dynamic = 'force-dynamic'

// GET — o que falta do cliente neste processo e as últimas mensagens enviadas a ele
export async function GET(_: NextRequest, { params }: { params: { projetoId: string } }) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const projeto = await prisma.projeto.findFirst({
      where: { id: params.projetoId, excluido: false },
      select: { id: true, codigo: true, imovelNome: true, cliente: { select: { id: true, nome: true, whatsapp: true } } },
    })
    if (!projeto) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })
    const config = await lerConfigCobranca()
    const [cobravel, [pendente], historico] = await Promise.all([
      prisma.projeto.count({ where: { id: projeto.id, ...PROJETO_COBRAVEL } }),
      clientesPendentes(config, projeto.cliente.id),
      prisma.cobrancaCliente.findMany({
        where: { clienteId: projeto.cliente.id }, orderBy: { enviadaEm: 'desc' }, take: 5,
        select: { id: true, texto: true, enviadaEm: true, usuario: { select: { nome: true } } },
      }),
    ])
    const itens = cobravel && pendente ? itensDoProjeto(pendente.itens, projeto) : []
    return NextResponse.json({
      cobravel: cobravel > 0, cliente: { ...projeto.cliente, ...pendente, itens }, historico, config, remetente: user.nome,
    })
  } catch (e) {
    return responderErro('GET /api/cobrancas/projeto/[projetoId]', e, user)
  }
}

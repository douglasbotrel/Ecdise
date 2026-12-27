import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { responderErro } from '@/lib/erroApi'
import { clientesPendentes, exigirAdmin, lerConfigCobranca, projetosCobraveis } from '@/lib/cobrancaServer'
import { itensDoProjeto, jaLicenciado } from '@/lib/cobranca'

export const dynamic = 'force-dynamic'

// GET — o que falta do cliente neste processo e as últimas mensagens enviadas a ele
export async function GET(_: NextRequest, { params }: { params: { projetoId: string } }) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const projeto = await prisma.projeto.findFirst({
      where: { id: params.projetoId, excluido: false },
      select: { id: true, codigo: true, imovelNome: true, cliente: { select: { id: true, nome: true, whatsapp: true } }, _count: { select: { licencas: true, processos: true } } },
    })
    if (!projeto) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })
    const config = await lerConfigCobranca()
    const [cobraveis, [pendente], historico] = await Promise.all([
      projetosCobraveis(projeto.id),
      clientesPendentes(config, projeto.cliente.id),
      prisma.cobrancaCliente.findMany({
        where: { clienteId: projeto.cliente.id }, orderBy: { enviadaEm: 'desc' }, take: 5,
        select: { id: true, texto: true, enviadaEm: true, usuario: { select: { nome: true } } },
      }),
    ])
    const cobravel = cobraveis.length > 0
    const itens = cobravel && pendente ? itensDoProjeto(pendente.itens, projeto) : []
    return NextResponse.json({
      cobravel, licenciado: jaLicenciado(projeto._count.licencas, projeto._count.processos), cliente: { ...projeto.cliente, ...pendente, itens }, historico, config, remetente: user.nome,
    })
  } catch (e) {
    return responderErro('GET /api/cobrancas/projeto/[projetoId]', e, user)
  }
}

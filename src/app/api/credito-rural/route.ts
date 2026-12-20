import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { exigirModulo } from '@/lib/permissoes'
import { responderErro } from '@/lib/erroApi'
import { TIPO_CREDITO, resumoChecklist } from '@/lib/creditoRural'
import { hojeISO } from '@/lib/utils'

export const dynamic = 'force-dynamic'

// GET /api/credito-rural — carteira: todos os projetos de crédito, com a ficha e o andamento
export async function GET() {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const projetos = await prisma.projeto.findMany({
      where: { tipoServico: TIPO_CREDITO, excluido: false },
      select: {
        id: true, codigo: true, imovelNome: true, municipio: true, etapaPipeline: true,
        cliente: { select: { nome: true } },
        operacaoCredito: true,
        itensCredito: { select: { status: true, obrigatorio: true, validade: true } },
      },
      orderBy: { criadoEm: 'desc' },
    })
    const hoje = hojeISO()
    return NextResponse.json({
      operacoes: projetos.map(({ itensCredito, ...p }) => ({ ...p, checklist: resumoChecklist(itensCredito, hoje) })),
    })
  } catch (e) {
    return responderErro('[credito-rural GET]', e, user)
  }
}

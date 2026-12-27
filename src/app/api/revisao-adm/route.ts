import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { ACAO_ERRO, responderErro } from '@/lib/erroApi'
import { clientesPendentes, lerConfigCobranca } from '@/lib/cobrancaServer'
import { somaParcelas } from '@/lib/parcelas'
import { conexaoDrive } from '@/lib/drive'
import { CATEGORIA_CREDITO } from '@/lib/creditoRural'
import { montarRevisao } from '@/lib/revisaoAdm'

export const dynamic = 'force-dynamic'

// GET /api/revisao-adm — o que está fora do lugar e só o ADM pode resolver
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!['ADMIN', 'GESTOR_GERAL'].includes(user.role)) {
    return NextResponse.json({ error: 'Apenas o ADM vê esta lista' }, { status: 403 })
  }
  try {
    const projetoRef = { id: true, codigo: true, imovelNome: true, cliente: { select: { nome: true } } }
    const projetoAtivo = { excluido: false, etapaPipeline: { not: 'CANCELADO' } }
    const contratoAtivo = { statusContrato: { notIn: ['DESISTENCIA', 'CANCELADO'] }, projeto: projetoAtivo }

    const [contratos, parciais, semContrato, semResponsavel, servicos, drive, aCobrar, errosHoje] = await Promise.all([
      prisma.contrato.findMany({
        where: contratoAtivo,
        select: {
          id: true, codigo: true, statusContrato: true, criadoEm: true, valorTotal: true,
          projeto: { select: projetoRef },
          pagamentos: { select: { status: true, valor: true } },
        },
        orderBy: { criadoEm: 'asc' },
      }),
      prisma.pagamento.findMany({
        where: { status: 'PARCIAL', aprovadoAdm: false, contrato: contratoAtivo },
        select: { id: true, residual: true, contrato: { select: { projeto: { select: projetoRef } } } },
      }),
      prisma.projeto.findMany({
        where: { excluido: false, etapaPipeline: { in: ['OPERACIONAL', 'EM_EXECUCAO'] }, contrato: null },
        select: projetoRef, orderBy: { criadoEm: 'asc' },
      }),
      prisma.projeto.findMany({
        where: {
          excluido: false, etapaPipeline: 'EM_EXECUCAO', responsavelId: null,
          tarefas: { none: { responsavelId: { not: null } } },
        },
        select: projetoRef, orderBy: { criadoEm: 'asc' },
      }),
      prisma.tipoServico.findMany({ where: { ativo: true, valor: { lte: 0 }, categoria: { not: CATEGORIA_CREDITO } }, select: { nome: true }, orderBy: { nome: 'asc' } }),
      conexaoDrive(),
      // Cobrança de cliente e erros do sistema: só o ADMIN (o Gestor Geral não cobra)
      user.role === 'ADMIN' ? lerConfigCobranca().then(cfg => clientesPendentes(cfg)) : [],
      user.role === 'ADMIN' ? prisma.log.count({ where: { acao: ACAO_ERRO, criadoEm: { gt: new Date(Date.now() - 86_400_000) } } }) : 0,
    ])

    const ref = (p: { id: string; codigo: string; imovelNome: string | null; cliente: { nome: string } }) =>
      ({ id: p.id, codigo: p.codigo, nome: p.imovelNome || p.cliente.nome })

    const itens = montarRevisao({
      contratos: contratos.map(c => ({ ...c, projeto: ref(c.projeto), somaParcelas: somaParcelas(c.pagamentos) })),
      parciais: parciais.map(p => ({ id: p.id, residual: p.residual ?? 0, projeto: ref(p.contrato.projeto) })),
      semContrato: semContrato.map(ref),
      semResponsavel: semResponsavel.map(ref),
      servicosSemPreco: servicos.map(s => s.nome),
      driveParado: !!drive?.erro,
      aCobrar: aCobrar
        .map(c => ({ id: c.id, nome: c.nome, temWhatsapp: !!c.whatsapp, itens: c.itens.filter(i => i.cobrarHoje).map(i => i.titulo) }))
        .filter(c => c.itens.length > 0),
      errosHoje,
    }, new Date())

    return NextResponse.json({ itens })
  } catch (error) {
    return responderErro('[revisao-adm GET]', error, user)
  }
}

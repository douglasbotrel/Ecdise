import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { exigirModulo } from '@/lib/permissoes'
import {
  hojeDataPura, somarDias, resumoPagamentos, evolucaoFinanceira, recebidoPorForma,
  servicosContratados as agruparServicos, inicioExecucao, resumoTempo, ehDataPura, chaveDia,
} from '@/lib/indicadores'
import { buscarPagamentosKPI, kpisProjetos } from '@/lib/indicadoresDb'

// O BI é autossuficiente: não depende de /api/dashboard, que devolve uma visão
// diferente para cada perfil (um usuário do departamento BI via tudo zerado).
export async function GET(request: NextRequest) {
  try {
    const auth = await exigirModulo('bi')
    if (auth instanceof NextResponse) return auth

    const hoje = hojeDataPura()
    const fimSeteDias = somarDias(hoje, 8) // até o fim do 7º dia

    const [kpis, pagamentos, projetosComServicos] = await Promise.all([
      kpisProjetos(),
      buscarPagamentosKPI(),
      prisma.projeto.findMany({
        where: { etapaPipeline: { not: 'CANCELADO' }, excluido: false },
        select: {
          servicosContratados: true,
          contrato: { select: { valorTotal: true, servicosContratados: true, statusContrato: true } },
        },
      }),
    ])

    // ── Financeiro ──────────────────────────────────────────────────────────
    const fin = resumoPagamentos(pagamentos)

    // ── Serviços contratados (valor do contrato rateado entre seus serviços) ─
    const servicosContratados = agruparServicos(
      projetosComServicos
        .filter(p => !['DESISTENCIA', 'CANCELADO'].includes(p.contrato?.statusContrato ?? ''))
        .map(p => ({
          servicos: p.contrato?.servicosContratados || p.servicosContratados,
          valorContrato: p.contrato?.valorTotal ?? null,
        }))
    )

    // ── Panorama de Pendências (Acompanhamento de Processos) ────────────────
    // Apenas pendências de projetos em acompanhamento e não excluídos
    const filtroProjetoAcompanhamento = { projeto: { emAcompanhamento: true, excluido: false } }

    const [
      pendenciasAbertas,
      pendenciasAVencer,
      pendenciasAtrasadas,
      pendenciasRespondidas,
    ] = await Promise.all([
      prisma.pendencia.count({
        where: { status: 'ABERTA', ...filtroProjetoAcompanhamento },
      }),
      prisma.pendencia.count({
        where: { status: 'ABERTA', prazoResposta: { gte: hoje, lt: fimSeteDias }, ...filtroProjetoAcompanhamento },
      }),
      prisma.pendencia.count({
        where: { status: 'ABERTA', prazoResposta: { lt: hoje }, ...filtroProjetoAcompanhamento },
      }),
      prisma.pendencia.count({
        where: { status: 'CONCLUIDA', ...filtroProjetoAcompanhamento },
      }),
    ])

    // ── Tempos médios (operacional, protocolo→licença, tratativa de pendência) ──
    const identificacao = { id: true, codigo: true, imovelNome: true, cliente: { select: { nome: true } } }
    const ident = (p: { id: string; codigo: string; imovelNome: string | null; cliente: { nome: string } }) =>
      ({ id: p.id, codigo: p.codigo, nome: p.imovelNome || p.cliente.nome })
    // Protocolo sem data informada ficou com um instante no lugar: não é data real, não entra na conta
    const dataProtocolo = (d: Date | null) => (d && ehDataPura(d) ? d : null)

    const [projetosOperacional, projetosComLicenca, pendenciasResolvidas] = await Promise.all([
      // Do início da execução até o protocolo no órgão (início recuperado pelo histórico quando falta dataInicio)
      prisma.projeto.findMany({
        where: { protocoloData: { not: null }, excluido: false },
        select: {
          ...identificacao,
          dataInicio: true, dataAprovacao: true, protocoloData: true,
          historico: {
            where: { campo: { in: ['etapaPipeline', 'statusOperacional'] } },
            select: { campo: true, statusNovo: true, criadoEm: true },
          },
        },
      }),
      // Do protocolo até a Data de Emissão informada na licença (não é o dia do clique)
      prisma.projeto.findMany({
        where: { licencas: { some: {} }, excluido: false },
        select: {
          ...identificacao,
          protocoloData: true,
          licencas: { select: { numero: true, dataEmissao: true, criadoEm: true }, orderBy: { dataEmissao: 'asc' } },
          processos: { select: { data: true, criadoEm: true }, orderBy: [{ data: 'asc' }, { criadoEm: 'asc' }] },
        },
      }),
      // Da abertura da pendência até a entrega da resposta
      prisma.pendencia.findMany({
        where: { dataEntrega: { not: null }, projeto: { excluido: false } },
        select: { numeroPedido: true, data: true, dataEntrega: true, projeto: { select: identificacao } },
      }),
    ])

    const tempoOperacional = resumoTempo(projetosOperacional.map(p => {
      const inicio = inicioExecucao(p, p.historico)
      return {
        ...ident(p), inicio: inicio.data, fim: dataProtocolo(p.protocoloData),
        avisos: inicio.estimado ? ['Início recuperado do histórico'] : [],
      }
    }), 'Sem data de início da execução', 'Protocolo sem data informada')

    const tempoLicenca = resumoTempo(projetosComLicenca.flatMap(p => p.licencas.map(l => {
      const avisos: string[] = []
      const proc = p.processos[0]
      // Os formulários sugerem a data de hoje: iguais ao dia do cadastro podem não ter sido corrigidas
      if (proc && chaveDia(proc.data) === chaveDia(proc.criadoEm)) avisos.push('Protocolo com a data do dia do cadastro')
      if (chaveDia(l.dataEmissao) === chaveDia(l.criadoEm)) avisos.push('Emissão com a data do dia do cadastro')
      if (p.processos.length > 1) avisos.push(`${p.processos.length} protocolos: conta a partir do mais antigo`)
      const i = ident(p)
      return { ...i, nome: p.licencas.length > 1 ? `${i.nome} · licença ${l.numero}` : i.nome, inicio: dataProtocolo(p.protocoloData), fim: l.dataEmissao, avisos }
    })), 'Protocolo sem data informada', 'Licença sem data de emissão')

    const tempoPendencia = resumoTempo(pendenciasResolvidas.map(p => {
      const i = ident(p.projeto)
      return { ...i, nome: `${i.nome} · pedido ${p.numeroPedido}`, inicio: p.data, fim: p.dataEntrega }
    }), 'Sem data do pedido', 'Sem data de entrega')

    return NextResponse.json({
      estatisticas: kpis.estatisticas,
      porEtapa: kpis.porEtapa,
      evolucaoMensal: kpis.evolucaoMensal,
      evolucaoFinanceira: evolucaoFinanceira(pagamentos),
      totais: fin,
      pagamentosPorForma: recebidoPorForma(pagamentos),
      servicosContratados,
      pendencias: {
        abertas:     pendenciasAbertas,
        aVencer:     pendenciasAVencer,
        atrasadas:   pendenciasAtrasadas,
        respondidas: pendenciasRespondidas,
      },
      tempos: { operacional: tempoOperacional, licenca: tempoLicenca, pendencia: tempoPendencia },
    })
  } catch (error) {
    console.error('Erro na API BI:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

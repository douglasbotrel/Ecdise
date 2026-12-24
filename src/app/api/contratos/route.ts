import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { exigirModulo } from '@/lib/permissoes'
import { liberarParaOperacional } from '@/lib/operacionalServer'
import { montarParcelas, numeroOuNulo, somaParcelas, temRecebimento, valorDaParcela } from '@/lib/parcelas'
import { hojeDataPura } from '@/lib/indicadores'

export async function GET(request: NextRequest) {
  try {
    const auth = await exigirModulo('contratos')
    if (auth instanceof NextResponse) return auth

    const { searchParams } = new URL(request.url)
    const statusContrato = searchParams.get('statusContrato')
    const clienteId = searchParams.get('clienteId')

    const where: any = { projeto: { excluido: false } }
    if (statusContrato) where.statusContrato = statusContrato
    if (clienteId) where.clienteId = clienteId

    const contratos = await prisma.contrato.findMany({
      where,
      include: {
        projeto: { select: { id: true, codigo: true, tipoServico: true, municipio: true } },
        cliente: { select: { id: true, nome: true, cpfCnpj: true } },
        pagamentos: { orderBy: { numeroParcela: 'asc' } },
        _count: { select: { pagamentos: true } }
      },
      orderBy: { criadoEm: 'desc' }
    })

    return NextResponse.json({ contratos })
  } catch (error) {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

// Maior código existente + 1 (a contagem repetia números)
async function proximoCodigo(): Promise<string> {
  const todos = await prisma.contrato.findMany({
    where: { codigo: { startsWith: 'CTR-' } },
    select: { codigo: true },
  })
  const max = todos.reduce((m, c) => Math.max(m, parseInt(c.codigo.slice(4), 10) || 0), 0)
  return `CTR-${String(max + 1).padStart(4, '0')}`
}

export async function POST(request: NextRequest) {
  try {
    const auth = await exigirModulo('contratos')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const recusa = recusarImpossiveis(body, request.url)
    if (recusa) return recusa
    const { projetoId, tipoContrato, dataAssinatura, dataVencimento, observacoes } = body

    if (!projetoId) {
      return NextResponse.json({ error: 'Projeto é obrigatório' }, { status: 400 })
    }
    if (dataAssinatura && dataVencimento && new Date(dataVencimento) <= new Date(dataAssinatura)) {
      return NextResponse.json(
        { error: 'A data de vencimento deve ser posterior à data de assinatura.' },
        { status: 400 }
      )
    }

    const projeto = await prisma.projeto.findUnique({ where: { id: projetoId } })
    if (!projeto || projeto.excluido) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })

    const existente = await prisma.contrato.findUnique({ where: { projetoId }, include: { pagamentos: true } })
    if (existente && ['DESISTENCIA', 'CANCELADO', 'FINALIZADO'].includes(existente.statusContrato)) {
      return NextResponse.json({ error: 'O contrato deste projeto já está encerrado' }, { status: 409 })
    }

    // Campo ausente → herda (do contrato existente ou do projeto). Campo vazio → "a definir".
    const informado = (v: unknown, padrao: number | null | undefined) => (v === undefined ? padrao ?? 0 : numeroOuNulo(v) ?? 0)
    const vSinal = informado(body.valorSinal, existente?.valorSinal ?? projeto.valorSinal)
    const nParcelas = Math.max(1, Math.trunc(informado(body.numeroParcelas, existente?.numeroParcelas ?? projeto.numeroPrestacoes) || 1))
    const herdado = existente?.valorTotal || projeto.valorProposto ||
      (projeto.valorPrestacao ? vSinal + projeto.valorPrestacao * nParcelas : 0)
    const vTotal = informado(body.valorTotal, herdado)

    if (vTotal < 0 || vSinal < 0 || (vTotal > 0 && vSinal > vTotal)) {
      return NextResponse.json(
        { error: 'O valor do sinal não pode ser negativo nem superior ao valor total.' },
        { status: 400 }
      )
    }
    if (nParcelas > 120) {
      return NextResponse.json({ error: 'Número de parcelas acima do limite (120).' }, { status: 400 })
    }
    const valorADefinir = vTotal <= 0

    const dados = {
      valorTotal: vTotal,
      valorSinal: vSinal,
      valorRestante: Math.max(0, vTotal - vSinal),
      numeroParcelas: nParcelas,
      valorParcela: valorDaParcela(vTotal, vSinal, nParcelas),
      servicosContratados: projeto.servicosContratados,
    }
    const dataBase = dataAssinatura ? new Date(dataAssinatura) : (existente?.dataAssinatura ?? hojeDataPura())
    const parcelas = montarParcelas(vTotal, vSinal, nParcelas, dataBase)

    let contrato: any = null
    if (existente) {
      const mudou = existente.valorTotal !== vTotal || existente.valorSinal !== vSinal ||
        existente.numeroParcelas !== nParcelas || Math.abs(somaParcelas(existente.pagamentos) - vTotal) > 0.009
      if (mudou && temRecebimento(existente.pagamentos)) {
        return NextResponse.json(
          { error: 'Este contrato já tem recebimentos. Os valores não podem ser refeitos por aqui.' },
          { status: 409 }
        )
      }
      contrato = await prisma.contrato.update({
        where: { projetoId },
        data: {
          ...dados,
          tipoContrato: tipoContrato || existente.tipoContrato,
          dataAssinatura: dataAssinatura ? new Date(dataAssinatura) : existente.dataAssinatura,
          dataVencimento: dataVencimento ? new Date(dataVencimento) : existente.dataVencimento,
          observacoes: observacoes ?? existente.observacoes,
          ...(mudou && { pagamentos: { deleteMany: {}, create: parcelas } }),
        },
      })
    } else {
      for (let tentativa = 0; tentativa < 5 && !contrato; tentativa++) {
        try {
          // contrato e parcelas nascem juntos: ou grava tudo, ou nada
          contrato = await prisma.contrato.create({
            data: {
              ...dados,
              codigo: await proximoCodigo(),
              projetoId,
              clienteId: projeto.clienteId,
              tipoContrato: tipoContrato || 'Prestação de Serviços',
              dataAssinatura: dataAssinatura ? new Date(dataAssinatura) : null,
              dataVencimento: dataVencimento ? new Date(dataVencimento) : null,
              observacoes: observacoes || null,
              statusContrato: 'AGUARDANDO_ASSINATURA',
              pagamentos: { create: parcelas },
            },
          })
        } catch (e: any) {
          if (e?.code !== 'P2002') throw e
          if (await prisma.contrato.findUnique({ where: { projetoId }, select: { id: true } })) {
            return NextResponse.json({ error: 'Este projeto já tem contrato.' }, { status: 409 })
          }
        }
      }
      if (!contrato) {
        return NextResponse.json({ error: 'Não foi possível gerar o código do contrato. Tente novamente.' }, { status: 409 })
      }
    }

    // "Novo Contrato" (tela de Contratos) pede o avanço aqui; a elaboração pelo
    // projeto avança pelo PATCH do projeto, que também notifica o financeiro.
    let avancouPipeline = false
    if (!existente && body.avancarParaSinal === true && projeto.etapaPipeline === 'AGUARDANDO_CONTRATO') {
      await prisma.$transaction([
        prisma.projeto.update({ where: { id: projetoId }, data: { etapaPipeline: 'AGUARDANDO_SINAL' } }),
        prisma.historicoStatus.create({
          data: {
            projetoId, usuarioId: user.id, campo: 'etapaPipeline',
            statusAnterior: 'AGUARDANDO_CONTRATO', statusNovo: 'AGUARDANDO_SINAL',
            observacao: `Contrato ${contrato.codigo} elaborado`,
          },
        }),
      ])
      const financeiro = await prisma.usuario.findMany({ where: { departamento: 'FINANCEIRO', ativo: true }, select: { id: true } })
      await prisma.notificacao.createMany({
        data: financeiro.map(f => ({
          usuarioId: f.id, titulo: '💰 Aguardando sinal', tipo: 'info', link: '/financeiro',
          mensagem: `Projeto ${projeto.codigo}: contrato ${contrato.codigo} elaborado, aguardando o pagamento do sinal.`,
        })),
      })
    } else if (!existente && valorADefinir && projeto.etapaPipeline === 'AGUARDANDO_SINAL') {
      avancouPipeline = await liberarParaOperacional(projetoId, user.id, {
        observacao: 'Contrato registrado sem valor definido — liberado para Operacional',
        titulo: '🚀 Projeto liberado para execução (valor a definir)',
        mensagem: `Projeto ${projeto.codigo} teve contrato registrado sem valor definido e foi liberado para Operacional. Lembre-se de definir o valor do contrato depois.`,
      })
    }

    await prisma.log.create({
      data: {
        usuarioId: user.id,
        acao: existente ? 'ATUALIZAR_CONTRATO' : 'CRIAR_CONTRATO',
        entidade: 'Contrato',
        entidadeId: contrato.id,
        detalhes: JSON.stringify({ projetoId, tipoContrato, valorADefinir }),
      },
    })

    return NextResponse.json({ contrato, avancouPipeline }, { status: existente ? 200 : 201 })
  } catch (error) {
    console.error('Erro ao salvar contrato:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

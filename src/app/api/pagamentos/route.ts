import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { exigirModulo } from '@/lib/permissoes'
import { hojeDataPura, resumoPagamentos } from '@/lib/indicadores'
import { liberarParaOperacional } from '@/lib/operacionalServer'
import { FILTRO_PAGAMENTO_COBRAVEL } from '@/lib/indicadoresDb'

export async function GET(request: NextRequest) {
  try {
    const auth = await exigirModulo('financeiro', 'contratos')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const { searchParams } = new URL(request.url)
    const contratoId = searchParams.get('contratoId')
    const status     = searchParams.get('status')

    const where: any = { contrato: { projeto: { excluido: false } } }
    if (contratoId) where.contratoId = contratoId
    if (status === 'VENCIDO') {
      // "Vencido" não é gravado no banco: é a parcela ainda cobrável cujo vencimento já passou
      Object.assign(where, FILTRO_PAGAMENTO_COBRAVEL, { dataVencimento: { lt: hojeDataPura() } })
    } else if (status) {
      where.status = status
    }

    const pagamentos = await prisma.pagamento.findMany({
      where,
      include: {
        contrato: {
          include: {
            cliente: { select: { id: true, nome: true } },
            projeto: { select: { id: true, codigo: true, tipoServico: true, etapaPipeline: true } },
          },
        },
      },
      orderBy: { dataVencimento: 'asc' },
    })

    // Os totais SEMPRE consideram todos os status — independente do filtro de
    // aba aplicado acima — para não variarem/zerarem conforme o usuário troca
    // de aba (bug relatado: "Pendente"/"Pago"/"Vencido" mudavam ao trocar de filtro).
    // Mesmas regras do Dashboard e do BI (lib/indicadores): parcelas de contrato
    // com desistência/cancelado não são cobradas; vencer hoje não é vencido.
    const paraTotais = status || contratoId
      ? await prisma.pagamento.findMany({
          where: { contrato: { projeto: { excluido: false } }, ...(contratoId && { contratoId }) },
          select: {
            status: true, valor: true, valorRecebido: true, residual: true, dataVencimento: true,
            contrato: { select: { statusContrato: true, projeto: { select: { etapaPipeline: true } } } },
          },
        })
      : pagamentos

    const r = resumoPagamentos(paraTotais)
    const totais = {
      totalPendente: r.totalPendente,
      totalPago:     r.totalRecebido,
      totalVencido:  r.totalVencido,
      totalResidual: r.totalResidual,
    }

    return NextResponse.json({ pagamentos, totais })
  } catch {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await exigirModulo('financeiro', 'contratos')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const recusa = recusarImpossiveis(body, request.url)
    if (recusa) return recusa
    const { id, status, dataPagamento, formaPagamento, comprovante, observacoes,
            valorRecebido, motivoAjuste, aprovadoAdm } = body

    if (!id) return NextResponse.json({ error: 'ID obrigatório' }, { status: 400 })

    // Busca pagamento atual com contrato + projeto + servicosContratados
    const pagamentoAtual = await prisma.pagamento.findUnique({
      where: { id },
      include: {
        contrato: {
          include: {
            projeto: {
              select: {
                id: true,
                codigo: true,
                etapaPipeline: true,
                servicosContratados: true,
              },
            },
          },
        },
      },
    })
    if (!pagamentoAtual) return NextResponse.json({ error: 'Pagamento não encontrado' }, { status: 404 })

    // ── Calcular pagamento parcial ─────────────────────────────
    let statusEfetivo = status
    let valorRecebidoFinal: number | undefined
    let residualCalc: number | undefined

    if (valorRecebido !== undefined && valorRecebido !== null) {
      valorRecebidoFinal = Number(valorRecebido)
      if (!Number.isFinite(valorRecebidoFinal) || valorRecebidoFinal <= 0) {
        return NextResponse.json({ error: 'Informe um valor recebido maior que zero' }, { status: 400 })
      }
      if (valorRecebidoFinal < pagamentoAtual.valor) {
        statusEfetivo  = 'PARCIAL'
        residualCalc   = pagamentoAtual.valor - valorRecebidoFinal
      } else {
        statusEfetivo        = 'PAGO'
        valorRecebidoFinal   = undefined // pagamento integral — não precisa armazenar
        residualCalc         = undefined
      }
    }

    // Apenas ADM pode aprovar ajuste
    const isAdm = ['ADMIN', 'GESTOR_GERAL'].includes(user.role)
    if (aprovadoAdm && !isAdm) {
      return NextResponse.json({ error: 'Apenas ADM pode aprovar ajustes.' }, { status: 403 })
    }

    // Pago por inteiro ou reaberto: não pode sobrar valor parcial/data do estado anterior
    const limpar = statusEfetivo === 'PAGO' || statusEfetivo === 'PENDENTE'

    // Atualiza pagamento
    const pagamento = await prisma.pagamento.update({
      where: { id },
      data: {
        ...(statusEfetivo && { status: statusEfetivo }),
        ...(dataPagamento              && { dataPagamento: new Date(dataPagamento) }),
        ...(formaPagamento !== undefined && { formaPagamento }),
        ...(comprovante    !== undefined && { comprovante }),
        ...(observacoes    !== undefined && { observacoes }),
        ...(statusEfetivo === 'PAGO' && !dataPagamento && { dataPagamento: new Date() }),
        ...(statusEfetivo === 'PARCIAL' && !dataPagamento && { dataPagamento: new Date() }),
        ...(limpar && { valorRecebido: null, residual: null }),
        ...(statusEfetivo === 'PENDENTE' && { dataPagamento: null }),
        ...(valorRecebidoFinal !== undefined && { valorRecebido: valorRecebidoFinal }),
        ...(residualCalc       !== undefined && { residual: residualCalc }),
        ...(motivoAjuste       !== undefined && { motivoAjuste }),
        ...(aprovadoAdm        !== undefined && { aprovadoAdm }),
      },
    })

    await prisma.log.create({
      data: {
        usuarioId: user.id,
        acao: 'ATUALIZAR_PAGAMENTO',
        entidade: 'Pagamento',
        entidadeId: id,
      },
    })

    // ── Avanço automático de pipeline ─────────────────────────
    // Primeiro pagamento PAGO de um contrato cujo projeto está em AGUARDANDO_SINAL
    // → avança para OPERACIONAL e cria tarefas automaticamente
    if (
      statusEfetivo === 'PAGO' &&
      pagamentoAtual.contrato?.projeto?.etapaPipeline === 'AGUARDANDO_SINAL'
    ) {
      const projeto = pagamentoAtual.contrato.projeto
      const liberou = await liberarParaOperacional(projeto.id, user.id, {
        observacao: 'Pagamento confirmado pelo financeiro',
        titulo: '🚀 Projeto liberado para execução',
        mensagem: `Projeto ${projeto.codigo} teve sinal confirmado. Acesse Operacional para definir prazos e responsáveis.`,
      })
      if (liberou) return NextResponse.json({ pagamento, avancouPipeline: true, novaEtapa: 'OPERACIONAL' })
    }

    return NextResponse.json({ pagamento, avancouPipeline: false })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

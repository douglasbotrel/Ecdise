import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { exigirModulo } from '@/lib/permissoes'
import { montarParcelas, numeroOuNulo, refazerEmAberto, somaParcelas, temRecebimento, valorDaParcela } from '@/lib/parcelas'
import { hojeDataPura } from '@/lib/indicadores'

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await exigirModulo('contratos')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const recusa = recusarImpossiveis(body, request.url)
    if (recusa) return recusa
    const {
      statusContrato, arquivoUrl, dataAssinatura, observacoes,
      // Campos editáveis pós-assinatura (complementação de dados)
      tipoContrato, valorTotal, valorSinal, numeroParcelas, dataVencimento,
    } = body

    const contrato = await prisma.contrato.findUnique({ where: { id: params.id }, include: { pagamentos: true } })
    if (!contrato) return NextResponse.json({ error: 'Contrato não encontrado' }, { status: 404 })

    const updateData: any = {}
    if (statusContrato !== undefined) updateData.statusContrato = statusContrato
    if (arquivoUrl !== undefined) updateData.arquivoUrl = arquivoUrl
    if (dataAssinatura !== undefined) updateData.dataAssinatura = dataAssinatura ? new Date(dataAssinatura) : null
    if (observacoes !== undefined) updateData.observacoes = observacoes
    // Campos complementares editáveis
    if (tipoContrato !== undefined) updateData.tipoContrato = tipoContrato
    if (dataVencimento !== undefined) updateData.dataVencimento = dataVencimento ? new Date(dataVencimento) : null

    // Valores: campo ausente mantém o atual; 0 é um valor válido (ex.: sem sinal)
    let parcelasGeradas = false
    if (valorTotal !== undefined || valorSinal !== undefined || numeroParcelas !== undefined) {
      const vTotal = numeroOuNulo(valorTotal) ?? contrato.valorTotal ?? 0
      const vSinal = numeroOuNulo(valorSinal) ?? contrato.valorSinal ?? 0
      const nParcelas = Math.max(1, Math.trunc(numeroOuNulo(numeroParcelas) ?? contrato.numeroParcelas ?? 1))
      if (vTotal < 0 || vSinal < 0 || (vTotal > 0 && vSinal > vTotal) || nParcelas > 120) {
        return NextResponse.json({ error: 'Confira os valores: sinal entre zero e o total, e no máximo 120 parcelas.' }, { status: 400 })
      }
      updateData.valorTotal = vTotal
      updateData.valorSinal = vSinal
      updateData.numeroParcelas = nParcelas
      updateData.valorParcela = valorDaParcela(vTotal, vSinal, nParcelas)
      updateData.valorRestante = Math.max(0, vTotal - vSinal)

      // Refaz as parcelas quando os valores mudam (ou quando as gravadas não somam o total)
      const mudou = contrato.valorTotal !== vTotal || contrato.valorSinal !== vSinal ||
        contrato.numeroParcelas !== nParcelas || Math.abs(somaParcelas(contrato.pagamentos) - vTotal) > 0.009
      if (mudou && temRecebimento(contrato.pagamentos)) {
        // O que já foi recebido não muda: o saldo é redistribuído nas parcelas em aberto
        const novas = refazerEmAberto(vTotal, nParcelas, contrato.pagamentos, hojeDataPura())
        const valoresEditados = contrato.valorTotal !== vTotal || contrato.valorSinal !== vSinal || contrato.numeroParcelas !== nParcelas
        if (!novas && valoresEditados) {
          return NextResponse.json({ error: 'O valor total não pode ser menor do que as parcelas já recebidas.' }, { status: 400 })
        }
        if (novas) updateData.pagamentos = {
          deleteMany: { status: { notIn: ['PAGO', 'PARCIAL', 'CANCELADO'] } },
          create: novas,
        }
        parcelasGeradas = !!novas
      } else if (mudou) {
        const dataBase = updateData.dataAssinatura ?? contrato.dataAssinatura ?? hojeDataPura()
        updateData.pagamentos = { deleteMany: {}, create: montarParcelas(vTotal, vSinal, nParcelas, dataBase) }
        parcelasGeradas = vTotal > 0
      }
    }

    // Se validando assinatura, avança para ASSINADO e notifica analistas
    if (statusContrato === 'ASSINADO') {
      updateData.statusContrato = 'ASSINADO'
      updateData.dataAssinatura = updateData.dataAssinatura || new Date()

      // Notifica todo o departamento de Contratos (analistas + gestores de contratos)
      // São eles quem complementam os dados e dão continuidade ao processo
      const equipeContratos = await prisma.usuario.findMany({
        where: {
          ativo: true,
          OR: [
            { departamento: 'CONTRATOS' },
            { role: { in: ['ADMIN', 'GESTOR_GERAL'] } }, // gestores gerais também acompanham
          ],
        },
        select: { id: true },
      })
      if (equipeContratos.length > 0) {
        const projetoInfo = await prisma.projeto.findUnique({
          where: { id: contrato.projetoId },
          select: { codigo: true, imovelNome: true },
        })
        // Remove duplicatas
        const idsUnicos = Array.from(new Set(equipeContratos.map(u => u.id)))
        await prisma.notificacao.createMany({
          data: idsUnicos.map(uid => ({
            usuarioId: uid,
            titulo: '✅ Contrato assinado — complementar dados',
            mensagem: `O contrato do projeto ${projetoInfo?.codigo} (${projetoInfo?.imovelNome || ''}) foi marcado como assinado e está aguardando complementação de dados pelo setor de contratos.`,
            tipo: 'sucesso',
            link: `/contratos`,
          })),
        })
      }
    }

    // Se desistência, atualiza pipeline do projeto para base de dados
    if (statusContrato === 'DESISTENCIA' && contrato.statusContrato !== 'DESISTENCIA') {
      const projeto = await prisma.projeto.findUnique({ where: { id: contrato.projetoId }, select: { etapaPipeline: true } })
      await prisma.$transaction([
        prisma.projeto.update({
          where: { id: contrato.projetoId },
          data: { etapaPipeline: 'CANCELADO', statusComercial: 'RECUSADO' },
        }),
        prisma.historicoStatus.create({
          data: {
            projetoId: contrato.projetoId, usuarioId: user.id, campo: 'etapaPipeline',
            statusAnterior: projeto?.etapaPipeline, statusNovo: 'CANCELADO',
            observacao: `Desistência do cliente registrada no contrato ${contrato.codigo}`,
          },
        }),
      ])
    }

    const contratoAtualizado = await prisma.contrato.update({
      where: { id: params.id },
      data: updateData,
    })

    await prisma.log.create({
      data: {
        usuarioId: user.id,
        acao: 'ATUALIZAR_CONTRATO',
        entidade: 'Contrato',
        entidadeId: params.id,
        detalhes: JSON.stringify({ statusContrato, campos: Object.keys(updateData), parcelasGeradas }),
      },
    })

    return NextResponse.json({ contrato: contratoAtualizado, parcelasGeradas })
  } catch (error) {
    console.error('Erro ao atualizar contrato:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await exigirModulo('contratos')
    if (auth instanceof NextResponse) return auth

    const contrato = await prisma.contrato.findUnique({
      where: { id: params.id },
      include: {
        projeto: { select: { id: true, codigo: true, imovelNome: true, tipoServico: true, municipio: true } },
        cliente: { select: { id: true, nome: true, cpfCnpj: true } },
        pagamentos: { orderBy: { numeroParcela: 'asc' } },
      },
    })

    if (!contrato) return NextResponse.json({ error: 'Não encontrado' }, { status: 404 })
    return NextResponse.json({ contrato })
  } catch {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

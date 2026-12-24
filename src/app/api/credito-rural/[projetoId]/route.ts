import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { exigirModulo } from '@/lib/permissoes'
import { responderErro } from '@/lib/erroApi'
import { FINALIDADES, TIPO_CREDITO, safraValida } from '@/lib/creditoRural'
import { numeroOuNulo } from '@/lib/parcelas'

type Ctx = { params: { projetoId: string } }

// GET — ficha da operação + checklist
export async function GET(_req: NextRequest, { params }: Ctx) {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const projeto = await prisma.projeto.findFirst({
      where: { id: params.projetoId, tipoServico: TIPO_CREDITO, excluido: false },
      select: {
        id: true, codigo: true, imovelNome: true, municipio: true, estado: true, car: true, etapaPipeline: true,
        cliente: { select: { id: true, nome: true, cpfCnpj: true } },
        operacaoCredito: true,
        itensCredito: {
          orderBy: [{ ordem: 'asc' }, { criadoEm: 'asc' }],
          include: {
            responsavel: { select: { id: true, nome: true } },
            documento: { select: { id: true, nome: true, url: true } },
          },
        },
      },
    })
    if (!projeto) return NextResponse.json({ error: 'Operação de crédito não encontrada' }, { status: 404 })
    return NextResponse.json({ projeto, souAdmin: user.role === 'ADMIN' })
  } catch (e) {
    return responderErro('[credito-rural/id GET]', e, user)
  }
}

const inteiro = (v: unknown) => { const n = numeroOuNulo(v); return n === null ? null : Math.trunc(n) }
const texto = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max) || null

// PUT — grava a ficha. Os números ficam copiados aqui: mudar a tabela da safra depois
// não altera operações já preenchidas.
export async function PUT(request: NextRequest, { params }: Ctx) {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const projeto = await prisma.projeto.findFirst({
      where: { id: params.projetoId, tipoServico: TIPO_CREDITO, excluido: false }, select: { id: true, codigo: true },
    })
    if (!projeto) return NextResponse.json({ error: 'Operação de crédito não encontrada' }, { status: 404 })

    const b = await request.json()
    const recusa = recusarImpossiveis(b, request.url)
    if (recusa) return recusa
    const dados = {
      banco: texto(b.banco), agencia: texto(b.agencia), linha: texto(b.linha), safra: texto(b.safra),
      finalidade: texto(b.finalidade), objeto: texto(b.objeto, 1000),
      valorSolicitado: numeroOuNulo(b.valorSolicitado), valorAprovado: numeroOuNulo(b.valorAprovado),
      limiteLinha: numeroOuNulo(b.limiteLinha), taxaJuros: numeroOuNulo(b.taxaJuros),
      prazoMeses: inteiro(b.prazoMeses), carenciaMeses: inteiro(b.carenciaMeses),
      condicaoOrigem: texto(b.condicaoOrigem, 300), observacoes: texto(b.observacoes, 5000),
    }
    const numeros = [dados.valorSolicitado, dados.valorAprovado, dados.limiteLinha, dados.taxaJuros, dados.prazoMeses, dados.carenciaMeses]
    if (numeros.some(n => n !== null && n < 0)) return NextResponse.json({ error: 'Os valores não podem ser negativos' }, { status: 400 })
    if (dados.safra && !safraValida(dados.safra)) return NextResponse.json({ error: 'Safra inválida. Use o formato 2026/2027' }, { status: 400 })
    if (dados.finalidade && !FINALIDADES[dados.finalidade]) return NextResponse.json({ error: 'Finalidade inválida' }, { status: 400 })
    if (dados.prazoMeses !== null && dados.carenciaMeses !== null && dados.carenciaMeses > dados.prazoMeses) {
      return NextResponse.json({ error: 'A carência não pode ser maior que o prazo total' }, { status: 400 })
    }

    const operacao = await prisma.operacaoCredito.upsert({
      where: { projetoId: projeto.id }, update: dados, create: { projetoId: projeto.id, ...dados },
    })
    await prisma.log.create({
      data: { usuarioId: user.id, acao: 'SALVAR_OPERACAO_CREDITO', entidade: 'OperacaoCredito', entidadeId: operacao.id, detalhes: `Ficha de crédito do projeto ${projeto.codigo}` },
    }).catch(() => {})
    return NextResponse.json({ operacao })
  } catch (e) {
    return responderErro('[credito-rural/id PUT]', e, user)
  }
}

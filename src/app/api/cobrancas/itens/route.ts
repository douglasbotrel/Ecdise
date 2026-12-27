import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { responderErro } from '@/lib/erroApi'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { clientesPendentes, exigirAdmin, lerConfigCobranca, PROJETO_COBRAVEL } from '@/lib/cobrancaServer'

export const dynamic = 'force-dynamic'

// GET — processos em que já se pode cobrar o cliente (para escolher na "Nova cobrança")
export async function GET() {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const processos = await prisma.projeto.findMany({
      where: PROJETO_COBRAVEL, orderBy: [{ cliente: { nome: 'asc' } }, { criadoEm: 'desc' }],
      select: { id: true, codigo: true, imovelNome: true, tipoServico: true, cliente: { select: { id: true, nome: true } } },
    })
    return NextResponse.json({ processos })
  } catch (e) {
    return responderErro('GET /api/cobrancas/itens', e, user)
  }
}

// POST { clienteId, projetoId, titulo, instrucao?, prazo? } — pedido avulso ao cliente
export async function POST(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    const recusa = recusarImpossiveis(b, request.url)
    if (recusa) return recusa
    const titulo = String(b.titulo ?? '').trim().slice(0, 300)
    if (!titulo) return NextResponse.json({ error: 'Escreva o que precisa do cliente' }, { status: 400 })
    const cliente = await prisma.cliente.findUnique({ where: { id: String(b.clienteId ?? '') }, select: { id: true } })
    if (!cliente) return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 })
    if (!b.projetoId) return NextResponse.json({ error: 'Escolha o processo' }, { status: 400 })
    if (!(await prisma.projeto.count({ where: { id: String(b.projetoId), clienteId: cliente.id, excluido: false } }))) {
      return NextResponse.json({ error: 'Este projeto não é do cliente' }, { status: 400 })
    }
    if (!(await prisma.projeto.count({ where: { id: String(b.projetoId), ...PROJETO_COBRAVEL } }))) {
      return NextResponse.json({ error: 'Só se cobra com contrato assinado e projeto em operação' }, { status: 409 })
    }
    if (b.prazo && Number.isNaN(Date.parse(b.prazo))) return NextResponse.json({ error: 'Prazo inválido' }, { status: 400 })
    const item = await prisma.solicitacaoCliente.create({
      data: {
        clienteId: cliente.id, projetoId: String(b.projetoId), chave: `manual:${randomUUID()}`,
        titulo, instrucao: String(b.instrucao ?? '').trim().slice(0, 300) || null, prazo: b.prazo ? new Date(b.prazo) : null,
      },
    })
    return NextResponse.json({ item }, { status: 201 })
  } catch (e) {
    return responderErro('POST /api/cobrancas/itens', e, user)
  }
}

// PATCH { clienteId, chave, acao: 'RECEBIDA' | 'DISPENSADA', motivo? } — tira o item da cobrança
//       { clienteId, chave, acao: 'DESFAZER' } — volta atrás
export async function PATCH(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    const clienteId = String(b.clienteId ?? ''), chave = String(b.chave ?? '')
    const acao = String(b.acao ?? '')
    if (!['RECEBIDA', 'DISPENSADA', 'DESFAZER'].includes(acao)) return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
    const motivo = String(b.motivo ?? '').trim().slice(0, 500)
    if (acao === 'DISPENSADA' && !motivo) return NextResponse.json({ error: 'Informe o motivo da dispensa' }, { status: 400 })

    const onde = { clienteId_chave: { clienteId, chave } }
    const guardado = await prisma.solicitacaoCliente.findUnique({ where: onde })
    let titulo = guardado?.titulo
    if (acao === 'DESFAZER') {
      if (!guardado) return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })
      await prisma.solicitacaoCliente.update({
        where: onde, data: { status: guardado.ultimaCobranca ? 'PEDIDA' : 'ABERTA', motivo: null, recebidoEm: null },
      })
    } else {
      // Só aceita chave que o próprio sistema calculou para este cliente
      const [cliente] = await clientesPendentes(await lerConfigCobranca(), clienteId || '-')
      const item = cliente?.itens.find(i => i.chave === chave)
      if (!item) return NextResponse.json({ error: 'Este item não está mais pendente. Atualize a tela.' }, { status: 409 })
      titulo = item.titulo
      const dados = acao === 'RECEBIDA'
        ? { status: 'RECEBIDA', recebidoEm: new Date(), motivo: null }
        : { status: 'DISPENSADA', motivo }
      await prisma.solicitacaoCliente.upsert({
        where: onde, update: dados, create: { clienteId, chave, titulo: item.titulo.slice(0, 500), ...dados },
      })
    }
    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: `ITEM_CLIENTE_${acao}`, entidade: 'Cliente', entidadeId: clienteId,
        detalhes: `${titulo}${motivo ? `. Motivo: ${motivo}` : ''}`,
      },
    }).catch(() => {})
    return NextResponse.json({ ok: true })
  } catch (e) {
    return responderErro('PATCH /api/cobrancas/itens', e, user)
  }
}

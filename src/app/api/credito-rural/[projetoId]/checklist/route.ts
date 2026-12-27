import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { exigirModulo } from '@/lib/permissoes'
import { responderErro } from '@/lib/erroApi'
import { STATUS_ITEM, TIPO_CREDITO, limparItens } from '@/lib/creditoRural'
import { reabrirSolicitacao } from '@/lib/cobrancaServer'
import { lerListaJson } from '@/lib/tarefasPadrao'

type Ctx = { params: { projetoId: string } }

// POST — { modeloId }: acrescenta os itens do modelo que ainda não estão no projeto
//        { titulo, fase, obrigatorio }: acrescenta um item avulso
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const projeto = await prisma.projeto.findFirst({
      where: { id: params.projetoId, tipoServico: TIPO_CREDITO, excluido: false },
      select: { id: true, itensCredito: { select: { titulo: true, ordem: true } } },
    })
    if (!projeto) return NextResponse.json({ error: 'Operação de crédito não encontrada' }, { status: 404 })

    const b = await request.json()
    const recusa = recusarImpossiveis(b, request.url)
    if (recusa) return recusa
    let novos = limparItens([b])
    if (b.modeloId) {
      const modelo = await prisma.modeloChecklist.findUnique({ where: { id: String(b.modeloId) } })
      if (!modelo) return NextResponse.json({ error: 'Modelo não encontrado' }, { status: 404 })
      novos = limparItens(lerListaJson(modelo.itens))
    } else if (novos.length === 0) {
      return NextResponse.json({ error: 'Escreva o nome do item' }, { status: 400 })
    }

    const existentes = new Set(projeto.itensCredito.map(i => i.titulo.toLowerCase()))
    const faltantes = novos.filter(i => !existentes.has(i.titulo.toLowerCase()))
    if (faltantes.length === 0) return NextResponse.json({ error: 'Estes itens já estão no checklist' }, { status: 409 })

    const base = Math.max(0, ...projeto.itensCredito.map(i => i.ordem))
    await prisma.itemCredito.createMany({
      data: faltantes.map((i, n) => ({ projetoId: projeto.id, ...i, ordem: base + n + 1 })),
    })
    return NextResponse.json({ criados: faltantes.length }, { status: 201 })
  } catch (e) {
    return responderErro('[credito-rural checklist POST]', e, user)
  }
}

// PATCH — { id, status?, validade?, responsavelId?, documentoId?, observacao? }
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    const recusa = recusarImpossiveis(b, request.url)
    if (recusa) return recusa
    const item = await prisma.itemCredito.findFirst({ where: { id: String(b.id || ''), projetoId: params.projetoId } })
    if (!item) return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })

    const observacao = b.observacao !== undefined ? String(b.observacao ?? '').trim().slice(0, 1000) || null : item.observacao
    if (b.status !== undefined && !STATUS_ITEM[b.status]) return NextResponse.json({ error: 'Situação inválida' }, { status: 400 })

    if (b.status === 'DISPENSADO' && item.status !== 'DISPENSADO') {
      if (item.obrigatorio && user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Só o Administrador pode dispensar um item obrigatório' }, { status: 403 })
      }
      if (!observacao || b.observacao === undefined) {
        return NextResponse.json({ error: 'Escreva a justificativa para dispensar' }, { status: 400 })
      }
    }
    if (b.validade && isNaN(Date.parse(b.validade))) return NextResponse.json({ error: 'Data de validade inválida' }, { status: 400 })
    if (b.documentoId) {
      // O arquivo tem que ser deste projeto
      const doc = await prisma.documento.count({ where: { id: String(b.documentoId), projetoId: params.projetoId } })
      if (!doc) return NextResponse.json({ error: 'Documento não encontrado neste projeto' }, { status: 400 })
    }

    await prisma.itemCredito.update({
      where: { id: item.id },
      data: {
        observacao,
        ...(b.status !== undefined && { status: b.status }),
        ...(b.validade !== undefined && { validade: b.validade ? new Date(b.validade) : null }),
        ...(b.responsavelId !== undefined && { responsavelId: b.responsavelId || null }),
        ...(b.dependeCliente !== undefined && { dependeCliente: b.dependeCliente === true }),
        ...(b.documentoId !== undefined && { documentoId: b.documentoId || null }),
      },
    })
    if ((b.dependeCliente === true && !item.dependeCliente) || (b.status === 'PENDENTE' && item.status !== 'PENDENTE')) await reabrirSolicitacao(`credito:${item.id}`)
    if (b.status !== undefined && b.status !== item.status) {
      await prisma.log.create({
        data: {
          usuarioId: user.id, acao: 'STATUS_ITEM_CREDITO', entidade: 'ItemCredito', entidadeId: item.id,
          detalhes: `${item.titulo}: ${item.status} → ${b.status}${b.status === 'DISPENSADO' ? ` (${observacao})` : ''}`,
        },
      }).catch(() => {})
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    return responderErro('[credito-rural checklist PATCH]', e, user)
  }
}

// DELETE ?id= — tira o item da lista (o arquivo continua nos documentos do projeto)
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const item = await prisma.itemCredito.findFirst({
      where: { id: request.nextUrl.searchParams.get('id') || '', projetoId: params.projetoId },
    })
    if (!item) return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })
    // Senão bastaria excluir para escapar da dispensa com justificativa
    if (item.obrigatorio && user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Só o Administrador pode excluir um item obrigatório' }, { status: 403 })
    }
    await prisma.itemCredito.delete({ where: { id: item.id } })
    await prisma.log.create({
      data: { usuarioId: user.id, acao: 'EXCLUIR_ITEM_CREDITO', entidade: 'ItemCredito', entidadeId: item.id, detalhes: item.titulo },
    }).catch(() => {})
    return NextResponse.json({ ok: true })
  } catch (e) {
    return responderErro('[credito-rural checklist DELETE]', e, user)
  }
}

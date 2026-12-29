import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser, type JWTPayload } from '@/lib/auth'
import { responderErro } from '@/lib/erroApi'

// POST { id, pedido, documentoIds } — pede ao cliente o que a ação precisa (ex: pagar as taxas anexadas).
// Entra na cobrança do ADM; a mensagem continua saindo só com o OK dele.
export async function POST(request: NextRequest) {
  let user: JWTPayload | null = null
  try {
    user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    const b = await request.json()
    const pedido = String(b.pedido ?? '').trim().slice(0, 300)
    if (!pedido) return NextResponse.json({ error: 'Escreva o que o cliente precisa fazer' }, { status: 400 })
    const documentoIds: string[] = Array.isArray(b.documentoIds) ? Array.from(new Set<string>(b.documentoIds.map(String))) : []

    const acao = await prisma.acaoPendencia.findFirst({
      where: { id: String(b.id ?? ''), pendencia: { projeto: { excluido: false } } },
      include: { pendencia: { select: { status: true, numeroPedido: true } } },
    })
    if (!acao) return NextResponse.json({ error: 'Ação não encontrada' }, { status: 404 })
    if (acao.concluida || acao.pendencia.status === 'CONCLUIDA') {
      return NextResponse.json({ error: 'Esta ação já foi concluída' }, { status: 409 })
    }
    if ((await prisma.documento.count({ where: { id: { in: documentoIds }, acaoPendenciaId: acao.id } })) !== documentoIds.length) {
      return NextResponse.json({ error: 'Um dos arquivos não está mais nesta ação. Atualize a tela.' }, { status: 409 })
    }

    await prisma.$transaction([
      prisma.acaoPendencia.update({ where: { id: acao.id }, data: { dependeCliente: true, pedidoCliente: pedido } }),
      prisma.documento.updateMany({ where: { acaoPendenciaId: acao.id }, data: { enviarCliente: false } }),
      prisma.documento.updateMany({ where: { id: { in: documentoIds }, acaoPendenciaId: acao.id }, data: { enviarCliente: true } }),
      // Pedido de novo depois de "já recebi" ou "dispensar": volta para a cobrança
      prisma.solicitacaoCliente.deleteMany({ where: { chave: `acao:${acao.id}`, status: { in: ['RECEBIDA', 'DISPENSADA'] } } }),
      prisma.log.create({
        data: {
          usuarioId: user.id, acao: 'SOLICITAR_CLIENTE', entidade: 'AcaoPendencia', entidadeId: acao.id,
          detalhes: `Pedido ${acao.pendencia.numeroPedido}: ${pedido} (${documentoIds.length} arquivo(s))`,
        },
      }),
    ])
    return NextResponse.json({ ok: true, chave: `acao:${acao.id}` })
  } catch (e) {
    return responderErro('POST /api/acoes/solicitar', e, user)
  }
}

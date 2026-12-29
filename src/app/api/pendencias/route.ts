import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { getCurrentUser, type JWTPayload } from '@/lib/auth'
import { responderErro } from '@/lib/erroApi'
import { pendenciaParaPasta, resolverProcessoDaPendencia } from '@/lib/processosServer'
import { renomearPasta } from '@/lib/drive'
import { chavePastaPendencia, nomePastaPendencia } from '@/lib/drivePastas'
import { formatDataPura } from '@/lib/utils'

// GET /api/pendencias?projetoId=...
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const projetoId = searchParams.get('projetoId')

    const where: any = { projeto: { excluido: false } }
    if (projetoId) where.projetoId = projetoId

    const pendencias = await prisma.pendencia.findMany({
      where,
      include: {
        processo: { select: { id: true, tipo: true, codigoOrgao: true } },
        acoes: {
          orderBy: [{ criadoEm: 'asc' }, { id: 'asc' }], // criadas juntas têm a mesma hora
          include: { responsavel: { select: { id: true, nome: true } } }
        }
      },
      orderBy: { criadoEm: 'desc' },
    })

    return NextResponse.json({ pendencias })
  } catch (error) {
    return responderErro('GET /api/pendencias', error)
  }
}

// POST /api/pendencias — cria uma nova pendência com sua lista de ações
export async function POST(request: NextRequest) {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null
  try {
    user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const body = await request.json()
    const recusa = recusarImpossiveis(body, request.url)
    if (recusa) return recusa
    const { projetoId, processoId, numeroPedido, data, prazoResposta, acoes } = body

    if (!projetoId || !numeroPedido || !data || !prazoResposta) {
      return NextResponse.json(
        { error: 'Número do pedido, data e prazo de resposta são obrigatórios' },
        { status: 400 }
      )
    }
    if (!Array.isArray(acoes) || acoes.length === 0) {
      return NextResponse.json({ error: 'Inclua pelo menos uma ação' }, { status: 400 })
    }
    for (const a of acoes) {
      if (!a.descricao || !a.descricao.trim()) {
        return NextResponse.json({ error: 'Toda ação precisa de uma descrição' }, { status: 400 })
      }
    }

    const projeto = await prisma.projeto.findUnique({ where: { id: projetoId } })
    if (!projeto) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })

    const destino = await resolverProcessoDaPendencia(projetoId, processoId)
    if ('erro' in destino) return NextResponse.json({ error: destino.erro }, { status: 400 })

    const pendencia = await prisma.pendencia.create({
      data: {
        projetoId,
        processoId: destino.processoId,
        numeroPedido,
        data: new Date(data),
        prazoResposta: new Date(prazoResposta),
        status: 'ABERTA',
        acoes: {
          create: acoes.map((a: any) => ({
            descricao: a.descricao,
            responsavelId: a.responsavelId || null,
            dependeCliente: a.dependeCliente === true,
          })),
        },
      },
      include: {
        processo: { select: { id: true, tipo: true, codigoOrgao: true } },
        acoes: { include: { responsavel: { select: { id: true, nome: true } } } }
      },
    })

    // Notifica os responsáveis designados em cada ação
    const responsavelIds = Array.from(
      new Set(acoes.map((a: any) => a.responsavelId).filter(Boolean))
    ) as string[]
    if (responsavelIds.length > 0) {
      await prisma.notificacao.createMany({
        data: responsavelIds.map(uid => ({
          usuarioId: uid,
          titulo: '📌 Nova pendência no processo',
          mensagem: `Projeto ${projeto.codigo} — ${projeto.imovelNome || projeto.tipoServico}: pedido ${numeroPedido}${pendencia.processo ? ` (protocolo ${pendencia.processo.codigoOrgao})` : ''}. Prazo de resposta: ${formatDataPura(prazoResposta)}.`,
          tipo: 'info',
          link: `/acompanhamento/${projetoId}`,
        })),
      }).catch(() => {})
    }

    await prisma.log.create({
      data: {
        usuarioId: user.id,
        acao: 'CRIAR_PENDENCIA',
        entidade: 'Pendencia',
        entidadeId: pendencia.id,
        detalhes: `Pedido ${numeroPedido} criado no projeto ${projeto.codigo}${pendencia.processo ? `, protocolo ${pendencia.processo.codigoOrgao}` : ''}`,
      },
    }).catch(() => {})

    return NextResponse.json({ pendencia }, { status: 201 })
  } catch (error) {
    return responderErro('Erro ao criar pendência:', error, user)
  }
}

// PATCH /api/pendencias
//   { id, processoId }: liga a pendência a outro protocolo do mesmo projeto
//   { id, numeroPedido, data, prazoResposta }: corrige um registro errado (só ADMIN)
export async function PATCH(request: NextRequest) {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null
  try {
    user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const body = await request.json()
    const { id, processoId } = body
    if (id && ['numeroPedido', 'data', 'prazoResposta'].some(c => body[c] !== undefined)) {
      return await corrigirPendencia(body, request.url, user)
    }
    if (!id || !processoId) return NextResponse.json({ error: 'Informe a pendência e o protocolo' }, { status: 400 })

    const atual = await prisma.pendencia.findUnique({ where: { id: String(id) } })
    if (!atual) return NextResponse.json({ error: 'Pendência não encontrada' }, { status: 404 })

    const destino = await resolverProcessoDaPendencia(atual.projetoId, String(processoId))
    if ('erro' in destino) return NextResponse.json({ error: destino.erro }, { status: 400 })

    const pendencia = await prisma.pendencia.update({
      where: { id: atual.id },
      data: { processoId: destino.processoId },
      include: { processo: { select: { codigoOrgao: true } } },
    })
    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: 'MOVER_PENDENCIA', entidade: 'Pendencia', entidadeId: atual.id,
        detalhes: `Pedido ${atual.numeroPedido} ligado ao protocolo ${pendencia.processo?.codigoOrgao}`,
      },
    }).catch(() => {})
    return NextResponse.json({ pendencia })
  } catch (error) {
    return responderErro('Erro ao mover pendência:', error, user)
  }
}

async function corrigirPendencia(body: any, url: string, user: JWTPayload) {
  if (user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Só o Administrador pode editar uma pendência' }, { status: 403 })
  }
  const recusa = recusarImpossiveis(body, url)
  if (recusa) return recusa
  const numeroPedido = String(body.numeroPedido ?? '').trim()
  if (!numeroPedido || !body.data || !body.prazoResposta) {
    return NextResponse.json({ error: 'Número do pedido, data e prazo de resposta são obrigatórios' }, { status: 400 })
  }
  const antes = await prisma.pendencia.findUnique({ where: { id: String(body.id) } })
  if (!antes) return NextResponse.json({ error: 'Pendência não encontrada' }, { status: 404 })

  const pendencia = await prisma.pendencia.update({
    where: { id: antes.id },
    data: { numeroPedido, data: new Date(body.data), prazoResposta: new Date(body.prazoResposta) },
  })
  if (numeroPedido !== antes.numeroPedido) {
    // A correção vale mesmo se o Drive falhar: a pasta é achada pelo ID, não pelo nome
    try {
      const p = await pendenciaParaPasta({ id: antes.id })
      if (p) await renomearPasta(chavePastaPendencia(p.id), nomePastaPendencia(p))
    } catch (e) { console.error('[drive] pasta da pendência não renomeada:', e) }
  }
  const resumo = (p: typeof antes) => `pedido ${p.numeroPedido}, data ${formatDataPura(p.data)}, prazo ${formatDataPura(p.prazoResposta)}`
  await prisma.log.create({
    data: {
      usuarioId: user.id, acao: 'EDITAR_PENDENCIA', entidade: 'Pendencia', entidadeId: antes.id,
      detalhes: `De: ${resumo(antes)}. Para: ${resumo(pendencia)}`,
    },
  }).catch(() => {})
  return NextResponse.json({ pendencia })
}

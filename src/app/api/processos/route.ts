import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { tipoProcessoValido } from '@/lib/processosTipos'
import { garantirProcessoLegado, sincronizarProtocoloLegado } from '@/lib/processosServer'

// GET /api/processos?projetoId=...  → processos do projeto (cria o processo dos projetos antigos na 1ª consulta)
export async function GET(request: NextRequest) {
  let admin = false
  try {
    const user = await getCurrentUser()
    if (user?.role === 'ADMIN') admin = true
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const projetoId = new URL(request.url).searchParams.get('projetoId')
    if (!projetoId) return NextResponse.json({ error: 'projetoId obrigatório' }, { status: 400 })

    const projeto = await prisma.projeto.findUnique({
      where: { id: projetoId },
      select: {
        id: true, codigo: true, emAcompanhamento: true, excluido: true,
        protocoloCodigoOrgao: true, protocoloData: true, caminhoSIGLA: true, criadoEm: true,
      },
    })
    if (!projeto || projeto.excluido) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })

    await garantirProcessoLegado(projeto)

    const processos = await prisma.processoOrgao.findMany({
      where: { projetoId },
      orderBy: [{ data: 'asc' }, { criadoEm: 'asc' }],
    })
    return NextResponse.json({
      processos,
      projeto: { codigo: projeto.codigo, emAcompanhamento: projeto.emAcompanhamento },
    })
  } catch (error) {
    console.error('[processos GET]', error)
    return NextResponse.json({ error: 'Erro interno', ...(admin ? { detalhe: String((error as any)?.message || error).slice(0, 400) } : {}) }, { status: 500 })
  }
}

// POST /api/processos — registra um processo novo (ou, se a tarefa já gerou um, atualiza esse mesmo)
export async function POST(request: NextRequest) {
  let admin = false
  try {
    const user = await getCurrentUser()
    if (user?.role === 'ADMIN') admin = true
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const body = await request.json()
    const projetoId = String(body.projetoId || '')
    const codigoOrgao = String(body.codigoOrgao || '').trim()
    const tarefaId = body.tarefaId ? String(body.tarefaId) : null
    const tipo = tipoProcessoValido(body.tipo) ? body.tipo : 'OUTRO'
    const data = body.data ? new Date(body.data) : null

    if (!projetoId) return NextResponse.json({ error: 'projetoId obrigatório' }, { status: 400 })
    if (!codigoOrgao) return NextResponse.json({ error: 'Informe o código do processo no órgão' }, { status: 400 })
    if (!data || isNaN(data.getTime())) return NextResponse.json({ error: 'Informe a data do protocolo' }, { status: 400 })

    const projeto = await prisma.projeto.findUnique({ where: { id: projetoId }, select: { id: true, codigo: true, excluido: true } })
    if (!projeto || projeto.excluido) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })

    // Mesma tarefa já gerou um processo (duplo clique / tarefa reaberta): edita aquele, não cria outro
    if (tarefaId) {
      const jaDaTarefa = await prisma.processoOrgao.findFirst({ where: { projetoId, tarefaId } })
      if (jaDaTarefa) {
        return NextResponse.json({ error: 'Esta tarefa já gerou um processo — edite o existente.', processoId: jaDaTarefa.id }, { status: 409 })
      }
    }

    const duplicado = await prisma.processoOrgao.findFirst({
      where: { projetoId, codigoOrgao: { equals: codigoOrgao, mode: 'insensitive' } },
    })
    if (duplicado) {
      return NextResponse.json({ error: `O processo ${codigoOrgao} já está registrado neste projeto.`, processoId: duplicado.id }, { status: 409 })
    }

    const processo = await prisma.processoOrgao.create({
      data: { projetoId, tipo, codigoOrgao, data, tarefaId },
    })
    await sincronizarProtocoloLegado(projetoId)

    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: 'REGISTRAR_PROCESSO', entidade: 'ProcessoOrgao', entidadeId: processo.id,
        detalhes: `Projeto ${projeto.codigo}: processo ${codigoOrgao} (${tipo}) registrado`,
      },
    }).catch(() => {})

    return NextResponse.json({ processo }, { status: 201 })
  } catch (error) {
    console.error('[processos POST]', error)
    return NextResponse.json({ error: 'Erro interno', ...(admin ? { detalhe: String((error as any)?.message || error).slice(0, 400) } : {}) }, { status: 500 })
  }
}

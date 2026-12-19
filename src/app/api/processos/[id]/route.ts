import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { ROLES_DIRECAO } from '@/lib/pipeline'
import { tipoProcessoValido } from '@/lib/processosTipos'
import { sincronizarProtocoloLegado } from '@/lib/processosServer'

// PATCH /api/processos/[id] — corrige tipo, código, data (ou vincula a tarefa de origem)
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  let admin = false
  try {
    const user = await getCurrentUser()
    if (user?.role === 'ADMIN') admin = true
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const atual = await prisma.processoOrgao.findUnique({ where: { id: params.id }, include: { projeto: { select: { codigo: true } } } })
    if (!atual) return NextResponse.json({ error: 'Processo não encontrado' }, { status: 404 })

    const body = await request.json()
    const data: any = {}

    if (body.codigoOrgao !== undefined) {
      const codigo = String(body.codigoOrgao || '').trim()
      if (!codigo) return NextResponse.json({ error: 'Informe o código do processo no órgão' }, { status: 400 })
      if (codigo.toLowerCase() !== atual.codigoOrgao.toLowerCase()) {
        const duplicado = await prisma.processoOrgao.findFirst({
          where: { projetoId: atual.projetoId, id: { not: atual.id }, codigoOrgao: { equals: codigo, mode: 'insensitive' } },
        })
        if (duplicado) return NextResponse.json({ error: `O processo ${codigo} já está registrado neste projeto.` }, { status: 409 })
      }
      data.codigoOrgao = codigo
    }
    if (body.data !== undefined) {
      const d = new Date(body.data)
      if (!body.data || isNaN(d.getTime())) return NextResponse.json({ error: 'Data inválida' }, { status: 400 })
      data.data = d
    }
    if (body.tipo !== undefined) {
      if (!tipoProcessoValido(body.tipo)) return NextResponse.json({ error: 'Tipo inválido' }, { status: 400 })
      data.tipo = body.tipo
    }
    // Só vincula a tarefa se o processo ainda não tem uma (nunca troca o vínculo existente)
    if (body.tarefaId && !atual.tarefaId) {
      const outro = await prisma.processoOrgao.findFirst({ where: { projetoId: atual.projetoId, tarefaId: String(body.tarefaId), id: { not: atual.id } } })
      if (!outro) data.tarefaId = String(body.tarefaId)
    }

    const processo = await prisma.processoOrgao.update({ where: { id: params.id }, data })
    await sincronizarProtocoloLegado(atual.projetoId)

    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: 'EDITAR_PROCESSO', entidade: 'ProcessoOrgao', entidadeId: processo.id,
        detalhes: `Projeto ${atual.projeto.codigo}: processo ${atual.codigoOrgao} atualizado`,
      },
    }).catch(() => {})

    return NextResponse.json({ processo })
  } catch (error) {
    console.error('[processos PATCH]', error)
    return NextResponse.json({ error: 'Erro interno', ...(admin ? { detalhe: String((error as any)?.message || error).slice(0, 400) } : {}) }, { status: 500 })
  }
}

// DELETE /api/processos/[id] — só a direção (ADMIN / GESTOR_GERAL)
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  let admin = false
  try {
    const user = await getCurrentUser()
    if (user?.role === 'ADMIN') admin = true
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    if (!ROLES_DIRECAO.includes(user.role)) return NextResponse.json({ error: 'Apenas a direção pode remover um processo' }, { status: 403 })

    const atual = await prisma.processoOrgao.findUnique({ where: { id: params.id }, include: { projeto: { select: { codigo: true } } } })
    if (!atual) return NextResponse.json({ error: 'Processo não encontrado' }, { status: 404 })

    await prisma.processoOrgao.delete({ where: { id: params.id } })
    await sincronizarProtocoloLegado(atual.projetoId)

    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: 'REMOVER_PROCESSO', entidade: 'ProcessoOrgao', entidadeId: atual.id,
        detalhes: `Projeto ${atual.projeto.codigo}: processo ${atual.codigoOrgao} (${atual.tipo}) removido`,
      },
    }).catch(() => {})

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[processos DELETE]', error)
    return NextResponse.json({ error: 'Erro interno', ...(admin ? { detalhe: String((error as any)?.message || error).slice(0, 400) } : {}) }, { status: 500 })
  }
}

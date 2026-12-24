import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { getCurrentUser } from '@/lib/auth'
import { exigirModulo } from '@/lib/permissoes'

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const projetoId          = searchParams.get('projetoId')
    const status             = searchParams.get('status')
    const responsavelId      = searchParams.get('responsavelId')
    const responsavelAtual   = searchParams.get('responsavelAtual') // técnico vê as suas
    const dataInicio         = searchParams.get('dataInicio')
    const dataFim            = searchParams.get('dataFim')

    const where: any = { projeto: { excluido: false } }
    if (projetoId) where.projetoId = projetoId
    if (status) where.status = status
    if (responsavelId) where.responsavelId = responsavelId
    // Técnico: filtra apenas as vistorias atribuídas a ele
    if (responsavelAtual === 'true') where.responsavelId = user.id
    if (dataInicio || dataFim) {
      where.dataAgendada = {}
      if (dataInicio) where.dataAgendada.gte = new Date(dataInicio)
      if (dataFim) where.dataAgendada.lte = new Date(dataFim)
    }

    // Auto-correção de legado: vistoria ainda "Agendada/Em andamento" cuja tarefa de origem
    // já foi CONCLUÍDA no Operacional → a vistoria de campo obviamente já aconteceu.
    // Fecha como REALIZADA para sair de "Minhas Vistorias" / Gestão de Campo.
    await prisma.vistoria.updateMany({
      where: {
        status: { in: ['AGENDADA', 'EM_ANDAMENTO'] },
        tarefa: { status: 'CONCLUIDA' },
      },
      data: { status: 'REALIZADA' },
    }).catch(() => {})

    const vistorias = await prisma.vistoria.findMany({
      where,
      include: {
        projeto: { select: { id: true, codigo: true, imovelNome: true, municipio: true, tipoServico: true } },
        responsavel: { select: { id: true, nome: true } },
        equipeRef: { select: { id: true, nome: true, cor: true } },
        gastos: true,
        diarias: { include: { usuario: { select: { id: true, nome: true } } } },
        _count: { select: { documentos: true } }
      },
      orderBy: { dataAgendada: 'desc' }
    })

    return NextResponse.json({ vistorias })
  } catch (error) {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await exigirModulo('campo', 'tecnico', 'operacional')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const recusa = recusarImpossiveis(body, request.url)
    if (recusa) return recusa
    const {
      projetoId, tarefaId, titulo, tipo, dataAgendada, dataSaida, dataVolta,
      local, municipio, responsavelId, equipeId, frotaId, equipe, frota, observacoes
    } = body

    if (!projetoId || !dataAgendada) {
      return NextResponse.json({ error: 'Projeto e data são obrigatórios' }, { status: 400 })
    }

    // Reagendar a visita de uma tarefa: cada tarefa tem uma vistoria vinculada.
    // Se ela ainda não aconteceu, atualiza a mesma; se já foi feita, fica no
    // histórico sem o vínculo e a tarefa passa a apontar para a nova.
    const anterior = tarefaId ? await prisma.vistoria.findUnique({ where: { tarefaId } }) : null
    const reaproveitar = !!anterior && ['AGENDADA', 'ADIADA', 'CANCELADA'].includes(anterior.status)
    if (anterior?.status === 'EM_ANDAMENTO') {
      return NextResponse.json({ error: 'A vistoria desta tarefa já está em andamento' }, { status: 409 })
    }
    if (anterior && !reaproveitar) {
      await prisma.vistoria.update({ where: { id: anterior.id }, data: { tarefaId: null } })
    }

    const dados = {
        projetoId,
        tarefaId: tarefaId || null,
        titulo: titulo || 'Vistoria de Campo',
        tipo: tipo || 'VISTORIA_CAMPO',
        dataAgendada: new Date(dataAgendada),
        dataSaida:    dataSaida ? new Date(dataSaida) : null,
        dataVolta:    dataVolta ? new Date(dataVolta) : null,
        local,
        municipio,
        responsavelId: responsavelId || null,
        equipeId:     equipeId  || null,
        frotaId:      frotaId   || null,
        equipe: equipe ? JSON.stringify(equipe) : null,
        frota,
        observacoes,
        status: 'AGENDADA',
    }
    const include = {
      responsavel: { select: { id: true, nome: true } },
      projeto: { select: { id: true, codigo: true } },
    }
    const vistoria = reaproveitar
      ? await prisma.vistoria.update({ where: { id: anterior!.id }, data: { ...dados, dataRealizada: null }, include })
      : await prisma.vistoria.create({ data: dados, include })

    await prisma.log.create({
      data: { usuarioId: user.id, acao: reaproveitar ? 'REAGENDAR_VISTORIA' : 'CRIAR_VISTORIA', entidade: 'Vistoria', entidadeId: vistoria.id }
    })

    return NextResponse.json({ vistoria }, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar vistoria:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

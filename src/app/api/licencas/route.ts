import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { exigirModulo } from '@/lib/permissoes'
import { normalizarTipoLicenca, ehTipoAgua } from '@/lib/tiposLicenca'

// GET /api/licencas — lista todas as licenças (vinculadas a projeto ou cadastradas soltas)
export async function GET(request: NextRequest) {
  try {
    const auth = await exigirModulo('licencas')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || ''

    const licencas = await prisma.licenca.findMany({
      where: {
        AND: [
          { OR: [{ projetoId: null }, { projeto: { excluido: false } }] },
          ...(search ? [{
            OR: [
              { numero: { contains: search, mode: 'insensitive' as const } },
              { projeto: { codigo: { contains: search, mode: 'insensitive' as const } } },
              { projeto: { imovelNome: { contains: search, mode: 'insensitive' as const } } },
              { cliente: { nome: { contains: search, mode: 'insensitive' as const } } },
              { projeto: { cliente: { nome: { contains: search, mode: 'insensitive' as const } } } },
            ],
          }] : []),
        ],
      },
      include: {
        projeto: { select: { id: true, codigo: true, imovelNome: true, municipio: true, estado: true, cliente: { select: { id: true, nome: true } } } },
        cliente: { select: { id: true, nome: true } },
        planoAcao: {
          include: { responsavel: { select: { id: true, nome: true } } },
          orderBy: { criadoEm: 'asc' },
        },
      },
      orderBy: { dataEmissao: 'desc' },
    })

    return NextResponse.json({ licencas })
  } catch (error) {
    console.error('[licencas GET]', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

// POST /api/licencas — cria uma licença nova.
// Se vier projetoId: vincula ao projeto (upsert, mantendo o comportamento 1:1 já existente).
// Se vier só clienteId (sem projetoId): cria uma licença "solta" — cadastro manual/externo,
// sem ter passado pelo pipeline (não terá código PRJ-00XX).
export async function POST(request: NextRequest) {
  try {
    const auth = await exigirModulo('licencas')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const {
      projetoId, clienteId, numero, tipo, dataEmissao, dataValidade,
      areaPermitida, atividadePermitida, vazao, tipoOutorga, latitude, longitude, condicionantes, documentoUrl,
      planoAcao, // opcional: array de { descricao, comoSeraFeito, responsavelId, prazo }
    } = body

    if (!numero || !dataEmissao) {
      return NextResponse.json({ error: 'Número da licença e data de emissão são obrigatórios' }, { status: 400 })
    }
    if (!projetoId && !clienteId) {
      return NextResponse.json({ error: 'Informe o projeto vinculado ou, na falta dele, o cliente da licença' }, { status: 400 })
    }
    const tipoLicenca = normalizarTipoLicenca(tipo)
    const agua = ehTipoAgua(tipoLicenca)

    let projeto = null
    if (projetoId) {
      projeto = await prisma.projeto.findUnique({ where: { id: projetoId } })
      if (!projeto) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })

      // Hoje cabe uma licença por projeto: um número diferente só substitui a
      // existente quando a tela está editando aquela licença.
      const existente = await prisma.licenca.findUnique({ where: { projetoId }, select: { numero: true } })
      if (existente && existente.numero !== numero && body.editarExistente !== true) {
        return NextResponse.json(
          { error: `Este projeto já tem a licença nº ${existente.numero}. Edite-a, ou cadastre a nova sem vincular ao projeto (informando só o cliente).` },
          { status: 409 }
        )
      }
    }

    const dadosBase = {
      numero,
      tipo: tipoLicenca,
      dataEmissao: new Date(dataEmissao),
      dataValidade: dataValidade ? new Date(dataValidade) : null,
      // Campos específicos por tipo — só gravamos os do tipo escolhido, pra não
      // deixar lixo de um tipo misturado no registro do outro.
      areaPermitida: !agua && areaPermitida ? parseFloat(areaPermitida) : null,
      atividadePermitida: !agua ? (atividadePermitida || null) : null,
      vazao: agua && vazao ? parseFloat(vazao) : null,
      tipoOutorga: agua ? (tipoOutorga || null) : null,
      latitude: latitude ? parseFloat(latitude) : null,
      longitude: longitude ? parseFloat(longitude) : null,
      condicionantes: condicionantes || null,
      documentoUrl: documentoUrl || null,
    }

    // Ao atualizar, só mexe no que a tela enviou (telas menores não mandam tudo).
    // Campo vazio só apaga o valor quando a tela carregou a licença para editar.
    const dadosUpdate = Object.fromEntries(
      Object.entries(dadosBase).filter(([campo, valor]) =>
        body[campo] !== undefined && (valor !== null || body.editarExistente === true))
    )

    const licenca = projetoId
      ? await prisma.licenca.upsert({
          where: { projetoId },
          update: dadosUpdate,
          create: { projetoId, clienteId: clienteId || null, ...dadosBase },
        })
      : await prisma.licenca.create({
          data: { clienteId, ...dadosBase },
        })

    // Cria os itens do plano de ação, se vieram junto
    if (Array.isArray(planoAcao) && planoAcao.length > 0) {
      await prisma.condicionanteLicenca.createMany({
        data: planoAcao
          .filter((item: any) => item?.descricao?.trim())
          .map((item: any) => ({
            licencaId: licenca.id,
            descricao: item.descricao.trim(),
            comoSeraFeito: item.comoSeraFeito || null,
            responsavelId: item.responsavelId || null,
            prazo: item.prazo ? new Date(item.prazo) : null,
          })),
      })
    }

    if (projeto) {
      const destinatarios = [projeto.gestorResponsavelId, projeto.responsavelId].filter(Boolean) as string[]
      if (destinatarios.length > 0) {
        await prisma.notificacao.createMany({
          data: Array.from(new Set(destinatarios)).map(uid => ({
            usuarioId: uid,
            titulo: '🎉 Licença concedida',
            mensagem: `Projeto ${projeto!.codigo} — licença nº ${numero} foi emitida.`,
            tipo: 'success',
            link: `/acompanhamento/${projetoId}`,
          })),
        }).catch(() => {})
      }
    }

    await prisma.log.create({
      data: {
        usuarioId: user.id,
        acao: 'CONCEDER_LICENCA',
        entidade: 'Licenca',
        entidadeId: licenca.id,
        detalhes: projeto
          ? `Licença nº ${numero} registrada para o projeto ${projeto.codigo}`
          : `Licença nº ${numero} cadastrada manualmente (sem projeto vinculado)`,
      },
    }).catch(() => {})

    const licencaCompleta = await prisma.licenca.findUnique({
      where: { id: licenca.id },
      include: {
        projeto: { select: { id: true, codigo: true, imovelNome: true } },
        cliente: { select: { id: true, nome: true } },
        planoAcao: true,
      },
    })

    return NextResponse.json({ licenca: licencaCompleta }, { status: 201 })
  } catch (error) {
    console.error('Erro ao registrar licença:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

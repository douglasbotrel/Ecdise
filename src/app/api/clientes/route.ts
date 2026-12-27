import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { exigirModulo } from '@/lib/permissoes'
import { responderErro } from '@/lib/erroApi'
import { erroWhatsapp, normalizarWhatsapp } from '@/lib/whatsapp'

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '1000') || 1000, 1), 5000)

    const where: any = { ativo: true }
    if (search) {
      where.OR = [
        { nome: { contains: search, mode: 'insensitive' } },
        { cpfCnpj: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
        { municipio: { contains: search, mode: 'insensitive' } },
      ]
    }

    // resumo=true: só o necessário para preencher um <select>
    if (searchParams.get('resumo') === 'true') {
      const clientes = await prisma.cliente.findMany({
        where,
        select: { id: true, nome: true, cpfCnpj: true },
        orderBy: { nome: 'asc' },
      })
      return NextResponse.json({ clientes })
    }

    const clientes = await prisma.cliente.findMany({
      where,
      orderBy: { nome: 'asc' },
      take: limit,
      include: {
        _count: { select: { projetos: { where: { excluido: false } } } },
        projetos: {
          where: { excluido: false },
          select: {
            id: true, codigo: true, imovelNome: true, imovelEndereco: true,
            municipio: true, estado: true, car: true, areaHectares: true,
          },
          orderBy: { criadoEm: 'desc' },
        },
      }
    })

    return NextResponse.json({ clientes })
  } catch (error) {
    return responderErro('GET /api/clientes', error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await exigirModulo('clientes', 'comercial', 'contratos', 'operacional', 'acompanhamento', 'licencas')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const { nome, cpfCnpj, email, telefone, endereco, municipio, estado, cep, observacoes, whatsappContato } = body

    if (!nome || !cpfCnpj) {
      return NextResponse.json({ error: 'Nome e CPF/CNPJ são obrigatórios' }, { status: 400 })
    }

    const erroZap = erroWhatsapp(body.whatsapp)
    if (erroZap) return NextResponse.json({ error: erroZap }, { status: 400 })

    // Verifica se já existe
    const existing = await prisma.cliente.findUnique({ where: { cpfCnpj } })
    if (existing) {
      return NextResponse.json({ error: 'CPF/CNPJ já cadastrado' }, { status: 409 })
    }

    const cliente = await prisma.cliente.create({
      data: {
        nome, cpfCnpj, email, telefone, endereco, municipio, estado, cep, observacoes,
        whatsapp: normalizarWhatsapp(body.whatsapp),
        whatsappContato: String(whatsappContato ?? '').trim() || null,
        ...(body.whatsappAutorizado === true && { whatsappAutorizadoEm: new Date(), whatsappAutorizadoPor: user.id }),
      },
    })

    await prisma.log.create({
      data: { usuarioId: user.id, acao: 'CRIAR_CLIENTE', entidade: 'Cliente', entidadeId: cliente.id }
    })

    return NextResponse.json({ cliente }, { status: 201 })
  } catch (error) {
    return responderErro('POST /api/clientes', error)
  }
}

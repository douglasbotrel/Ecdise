import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { exigirModulo } from '@/lib/permissoes'

const CAMPOS_EDITAVEIS = ['nome', 'cpfCnpj', 'email', 'telefone', 'endereco', 'municipio', 'estado', 'cep', 'observacoes', 'ativo']

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const cliente = await prisma.cliente.findUnique({
      where: { id: params.id },
      include: {
        projetos: {
          where: { excluido: false },
          include: { contrato: true },
          orderBy: { criadoEm: 'desc' }
        },
        _count: { select: { projetos: true, contratos: true } }
      }
    })

    if (!cliente) return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 })
    // Credenciais de órgãos nunca saem aqui
    const projetos = cliente.projetos.map(({ credenciais, ...p }) => p)
    return NextResponse.json({ cliente: { ...cliente, projetos } })
  } catch (error) {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await exigirModulo('clientes', 'comercial', 'contratos')
    if (auth instanceof NextResponse) return auth
    const user = auth

    const body = await request.json()
    const data: any = {}
    for (const campo of CAMPOS_EDITAVEIS) if (body[campo] !== undefined) data[campo] = body[campo]
    if ('nome' in data && !String(data.nome || '').trim()) {
      return NextResponse.json({ error: 'Nome é obrigatório' }, { status: 400 })
    }
    const cliente = await prisma.cliente.update({ where: { id: params.id }, data })
    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: 'EDITAR_CLIENTE', entidade: 'Cliente', entidadeId: params.id,
        detalhes: JSON.stringify({ campos: Object.keys(data) }),
      },
    })

    return NextResponse.json({ cliente })
  } catch (error: any) {
    if (error?.code === 'P2002') return NextResponse.json({ error: 'CPF/CNPJ já cadastrado em outro cliente' }, { status: 409 })
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

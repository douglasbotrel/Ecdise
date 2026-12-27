import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { exigirModulo } from '@/lib/permissoes'
import { responderErro } from '@/lib/erroApi'
import { erroWhatsapp, normalizarWhatsapp } from '@/lib/whatsapp'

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
    return responderErro('GET /api/clientes/[id]', error)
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
    const atual = await prisma.cliente.findUnique({ where: { id: params.id }, select: { whatsapp: true, whatsappAutorizadoEm: true } })
    if (!atual) return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 })

    // Cliente antigo sem WhatsApp continua editável; quem já tem número não pode ficar sem
    if (body.whatsapp !== undefined && (body.whatsapp || atual.whatsapp)) {
      const erroZap = erroWhatsapp(body.whatsapp)
      if (erroZap) return NextResponse.json({ error: erroZap }, { status: 400 })
      data.whatsapp = normalizarWhatsapp(body.whatsapp)
    }
    const trocouNumero = data.whatsapp !== undefined && data.whatsapp !== atual.whatsapp
    if (body.whatsappContato !== undefined) data.whatsappContato = String(body.whatsappContato ?? '').trim() || null
    // Número novo ainda não foi confirmado por ninguém
    if (trocouNumero) data.whatsappConfirmado = false
    else if (body.whatsappConfirmado !== undefined) data.whatsappConfirmado = body.whatsappConfirmado === true
    if (body.whatsappAutorizado !== undefined && body.whatsappAutorizado !== !!atual.whatsappAutorizadoEm) {
      const sim = body.whatsappAutorizado === true
      data.whatsappAutorizadoEm = sim ? new Date() : null
      data.whatsappAutorizadoPor = sim ? user.id : null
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
    return responderErro('PATCH /api/clientes/[id]', error)
  }
}

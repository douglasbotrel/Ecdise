import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { responderErro } from '@/lib/erroApi'
import { erroWhatsapp } from '@/lib/whatsapp'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { nome, email, whatsapp, estado, qtdFuncionarios, nomeEmpresa, usaSistema } = body

    if (!nome || !email || !whatsapp || !estado || !qtdFuncionarios || !nomeEmpresa || !usaSistema) {
      return NextResponse.json({ error: 'Todos os campos são obrigatórios.' }, { status: 400 })
    }

    const erroZap = erroWhatsapp(whatsapp)
    if (erroZap) return NextResponse.json({ error: erroZap }, { status: 400 })

    const cadastro = await prisma.cadastroTeste.create({
      data: { nome, email, whatsapp, estado, qtdFuncionarios, nomeEmpresa, usaSistema },
    })

    return NextResponse.json({ ok: true, id: cadastro.id }, { status: 201 })
  } catch (err) {
    return responderErro('POST /api/cadastro-teste', err, undefined, 'Erro interno ao salvar cadastro.')
  }
}

export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    if (!['ADMIN', 'GESTOR_GERAL'].includes(user.role)) {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
    }

    const cadastros = await prisma.cadastroTeste.findMany({
      orderBy: { criadoEm: 'desc' },
    })
    return NextResponse.json(cadastros)
  } catch (err) {
    return responderErro('GET /api/cadastro-teste', err)
  }
}

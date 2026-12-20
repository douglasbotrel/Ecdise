import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { exigirModulo } from '@/lib/permissoes'
import { hasPermission } from '@/lib/auth'
import { responderErro } from '@/lib/erroApi'
import { limparItens } from '@/lib/creditoRural'
import { lerListaJson } from '@/lib/tarefasPadrao'

export const dynamic = 'force-dynamic'

// GET — modelos de checklist
export async function GET() {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const modelos = await prisma.modeloChecklist.findMany({ orderBy: { nome: 'asc' } })
    return NextResponse.json({
      modelos: modelos.map(m => ({ ...m, itens: limparItens(lerListaJson(m.itens)) })),
      podeEditar: hasPermission(user.role, 'GESTOR_GERAL'),
    })
  } catch (e) {
    return responderErro('[credito-rural modelos GET]', e, user)
  }
}

async function exigirGestor() {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  if (!hasPermission(user.role, 'GESTOR_GERAL')) {
    return NextResponse.json({ error: 'Só o Administrador ou o Gestor Geral altera os modelos' }, { status: 403 })
  }
  return user
}

// PUT — cria (sem id) ou atualiza. Projetos que já usaram o modelo não mudam.
export async function PUT(request: NextRequest) {
  const user = await exigirGestor()
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    const nome = String(b.nome ?? '').trim().slice(0, 150)
    const itens = limparItens(b.itens)
    if (!nome) return NextResponse.json({ error: 'Dê um nome ao modelo' }, { status: 400 })
    if (itens.length === 0) return NextResponse.json({ error: 'Inclua ao menos um item' }, { status: 400 })
    const dados = { nome, itens: JSON.stringify(itens) }
    const modelo = b.id
      ? await prisma.modeloChecklist.update({ where: { id: String(b.id) }, data: dados })
      : await prisma.modeloChecklist.create({ data: dados })
    return NextResponse.json({ modelo })
  } catch (e) {
    return responderErro('[credito-rural modelos PUT]', e, user)
  }
}

export async function DELETE(request: NextRequest) {
  const user = await exigirGestor()
  if (user instanceof NextResponse) return user
  try {
    await prisma.modeloChecklist.deleteMany({ where: { id: request.nextUrl.searchParams.get('id') || '' } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return responderErro('[credito-rural modelos DELETE]', e, user)
  }
}

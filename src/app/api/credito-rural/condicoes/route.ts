import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { recusarImpossiveis } from '@/lib/valoresServer'
import { exigirModulo } from '@/lib/permissoes'
import { responderErro } from '@/lib/erroApi'
import { FINALIDADES, safraValida } from '@/lib/creditoRural'
import { numeroOuNulo } from '@/lib/parcelas'

export const dynamic = 'force-dynamic'

// GET — condições por safra (a mais nova primeiro)
export async function GET() {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  try {
    const condicoes = await prisma.condicaoSafra.findMany({ orderBy: [{ safra: 'desc' }, { linha: 'asc' }] })
    return NextResponse.json({ condicoes, podeEditar: user.role === 'ADMIN' })
  } catch (e) {
    return responderErro('[credito-rural condicoes GET]', e, user)
  }
}

// Decisão do planejamento: preenchida à mão, só pelo ADMIN
async function exigirAdmin() {
  const user = await exigirModulo('credito-rural')
  if (user instanceof NextResponse) return user
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Só o Administrador altera as condições da safra' }, { status: 403 })
  return user
}

export async function PUT(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    const recusa = recusarImpossiveis(b, request.url)
    if (recusa) return recusa
    const texto = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max) || null
    const dados = {
      safra: texto(b.safra) ?? '', linha: texto(b.linha) ?? '', banco: texto(b.banco), finalidade: texto(b.finalidade),
      limite: numeroOuNulo(b.limite), taxaJuros: numeroOuNulo(b.taxaJuros),
      prazoMeses: numeroOuNulo(b.prazoMeses), carenciaMeses: numeroOuNulo(b.carenciaMeses),
      fonte: texto(b.fonte, 500), observacoes: texto(b.observacoes, 2000), conferidoEm: new Date(),
    }
    if (!safraValida(dados.safra)) return NextResponse.json({ error: 'Safra inválida. Use o formato 2026/2027' }, { status: 400 })
    if (!dados.linha) return NextResponse.json({ error: 'Informe a linha de crédito' }, { status: 400 })
    if (dados.finalidade && !FINALIDADES[dados.finalidade]) return NextResponse.json({ error: 'Finalidade inválida' }, { status: 400 })
    if ([dados.limite, dados.taxaJuros, dados.prazoMeses, dados.carenciaMeses].some(n => n !== null && n < 0)) {
      return NextResponse.json({ error: 'Os valores não podem ser negativos' }, { status: 400 })
    }
    if (dados.prazoMeses !== null) dados.prazoMeses = Math.trunc(dados.prazoMeses)
    if (dados.carenciaMeses !== null) dados.carenciaMeses = Math.trunc(dados.carenciaMeses)

    const condicao = b.id
      ? await prisma.condicaoSafra.update({ where: { id: String(b.id) }, data: dados })
      : await prisma.condicaoSafra.create({ data: dados })
    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: 'SALVAR_CONDICAO_SAFRA', entidade: 'CondicaoSafra', entidadeId: condicao.id,
        detalhes: JSON.stringify({ safra: dados.safra, linha: dados.linha, taxa: dados.taxaJuros, limite: dados.limite, prazo: dados.prazoMeses, carencia: dados.carenciaMeses }),
      },
    }).catch(() => {})
    return NextResponse.json({ condicao })
  } catch (e) {
    return responderErro('[credito-rural condicoes PUT]', e, user)
  }
}

export async function DELETE(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    await prisma.condicaoSafra.deleteMany({ where: { id: request.nextUrl.searchParams.get('id') || '' } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return responderErro('[credito-rural condicoes DELETE]', e, user)
  }
}

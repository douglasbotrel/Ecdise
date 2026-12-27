import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { responderErro } from '@/lib/erroApi'
import { exigirAdmin } from '@/lib/cobrancaServer'
import { lerConfig } from '@/lib/cobranca'

// PUT — mensagem, intervalo e lista mínima de documentos
export async function PUT(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    if (b?.mensagem !== undefined && !String(b.mensagem).includes('{itens}')) {
      return NextResponse.json({ error: 'A mensagem precisa ter {itens}, que é onde entra a lista do que falta' }, { status: 400 })
    }
    const config = lerConfig(b)
    const valor = JSON.stringify(config)
    await prisma.configuracao.upsert({ where: { chave: 'cobranca' }, update: { valor }, create: { chave: 'cobranca', valor } })
    await prisma.log.create({ data: { usuarioId: user.id, acao: 'CONFIGURAR_COBRANCA', entidade: 'Configuracao', entidadeId: 'cobranca' } }).catch(() => {})
    return NextResponse.json({ config })
  } catch (e) {
    return responderErro('PUT /api/cobrancas/config', e, user)
  }
}

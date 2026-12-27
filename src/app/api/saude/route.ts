import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { conexaoDrive, driveConfigurado } from '@/lib/drive'

export const dynamic = 'force-dynamic'

// GET /api/saude — pública, para um monitor externo avisar se o sistema cair.
// 200 = banco respondendo; 503 = fora do ar. Não expõe nenhum detalhe interno.
export async function GET() {
  const semCache = { headers: { 'Cache-Control': 'no-store' } }
  try {
    await prisma.$queryRaw`SELECT 1`
    const drive = !driveConfigurado() ? 'nao_configurado' : await conexaoDrive().then(c => (!c ? 'nao_conectado' : c.erro ? 'parado' : 'ok'))
    return NextResponse.json({ ok: true, banco: 'ok', drive }, semCache)
  } catch (e) {
    console.error('[saude]', e)
    return NextResponse.json({ ok: false, banco: 'fora' }, { status: 503, ...semCache })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { ErroDrive, concluirConexao, conexaoDrive, driveConfigurado, situacaoDrive, urlAutorizacao } from '@/lib/drive'
import { responderErro } from '@/lib/erroApi'

export const dynamic = 'force-dynamic'

async function exigirAdmin() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Só o Administrador configura o Google Drive' }, { status: 403 })
  return user
}

// GET — situação da conexão, para a tela de Configurações
export async function GET() {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  const c = await conexaoDrive()
  const base = { configurado: driveConfigurado(), conta: c?.conta ?? null, conectadoEm: c?.conectadoEm ?? null }
  if (!c || !base.configurado) return NextResponse.json(base)
  try {
    return NextResponse.json({ ...base, ...(await situacaoDrive()) })
  } catch (e) {
    if (!(e instanceof ErroDrive)) console.error('[drive GET]', e)
    return NextResponse.json({ ...base, erro: e instanceof ErroDrive ? e.message : 'Não foi possível falar com o Google Drive.' })
  }
}

// POST — sem corpo: devolve o endereço de autorização do Google.
//        { code, state }: conclui a conexão na volta do Google.
export async function POST(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  if (!driveConfigurado()) {
    return NextResponse.json({ error: 'Faltam GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET na Vercel.' }, { status: 503 })
  }
  if (!process.env.CREDENCIAIS_KEY) {
    return NextResponse.json({ error: 'Falta CREDENCIAIS_KEY na Vercel: sem ela a autorização não pode ser guardada com segurança.' }, { status: 503 })
  }
  try {
    const { code, state } = await request.json().catch(() => ({}))
    if (!code) {
      const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host
      const proto = request.headers.get('x-forwarded-proto')?.split(',')[0] || request.nextUrl.protocol.replace(':', '')
      return NextResponse.json({ url: urlAutorizacao(`${proto}://${host}`, user.id) })
    }
    const conta = await concluirConexao(String(code), String(state || ''), user.id)
    await prisma.log.create({
      data: { usuarioId: user.id, acao: 'CONECTAR_DRIVE', entidade: 'Integracao', entidadeId: 'google-drive', detalhes: `Google Drive conectado: ${conta}` },
    }).catch(() => {})
    return NextResponse.json({ conta })
  } catch (e) {
    if (e instanceof ErroDrive) return NextResponse.json({ error: e.message }, { status: e.status })
    return responderErro('POST /api/drive', e, undefined, 'Erro ao conectar o Google Drive')
  }
}

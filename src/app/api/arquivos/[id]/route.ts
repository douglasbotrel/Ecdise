import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { podeVerArquivo } from '@/lib/arquivos'
import { ErroDrive, baixar } from '@/lib/drive'
import { responderErro } from '@/lib/erroApi'

export const maxDuration = 60

// Abrem no navegador; os demais são baixados
const ABRE_NA_TELA = ['application/pdf', 'image/jpeg', 'image/png']

// GET /api/arquivos/[id] — entrega o arquivo do Drive respeitando as permissões do Ecdise.
// Ninguém precisa ter acesso à pasta no Google.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  try {
    const doc = await prisma.documento.findUnique({ where: { id: params.id } })
    if (!doc?.driveFileId) return NextResponse.json({ error: 'Arquivo não encontrado' }, { status: 404 })
    if (!(await podeVerArquivo(user, doc))) {
      return NextResponse.json({ error: 'Sem permissão para abrir este arquivo' }, { status: 403 })
    }

    const res = await baixar(doc.driveFileId)
    const naTela = ABRE_NA_TELA.includes(doc.tipo || '')
    const nome = encodeURIComponent(doc.nome).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    return new Response(res.body, {
      headers: {
        'content-type': naTela ? doc.tipo! : 'application/octet-stream',
        'content-disposition': `${naTela ? 'inline' : 'attachment'}; filename*=UTF-8''${nome}`,
        'cache-control': 'private, no-store',
      },
    })
  } catch (e) {
    if (e instanceof ErroDrive) return NextResponse.json({ error: e.message }, { status: e.status })
    return responderErro('GET /api/arquivos/[id]', e, undefined, 'Erro ao abrir o arquivo')
  }
}

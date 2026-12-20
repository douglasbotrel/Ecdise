import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { ErroDrive, enviarParaLixeira } from '@/lib/drive'

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const doc = await prisma.documento.findUnique({ where: { id: params.id } })
    if (!doc) return NextResponse.json({ error: 'Documento não encontrado' }, { status: 404 })
    if (doc.uploadadoPor !== user.id && !hasPermission(user.role, 'SUPERVISOR')) {
      return NextResponse.json({ error: 'Só quem enviou o documento ou um supervisor pode excluí-lo' }, { status: 403 })
    }

    // Vai para a lixeira do Drive; se o Drive falhar, o documento continua na lista
    if (doc.driveFileId) await enviarParaLixeira(doc.driveFileId)

    // Exclui do banco
    await prisma.documento.delete({ where: { id: params.id } })

    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof ErroDrive) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('Erro ao excluir documento:', error)
    return NextResponse.json({ error: 'Erro ao excluir documento' }, { status: 500 })
  }
}

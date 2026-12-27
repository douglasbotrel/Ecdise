import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { registrarDocumento } from '@/lib/arquivos'
import { ErroDrive, PARTE_BYTES, enviarParte, lerAssinado } from '@/lib/drive'
import type { EnvioAssinado } from '../iniciar/route'
import { responderErro } from '@/lib/erroApi'

export const maxDuration = 60

// POST /api/upload/parte — corpo: bytes da parte; corpo vazio: pergunta de onde continuar.
// Responde { recebido } enquanto faltar algo, ou o documento pronto no final.
// O envio assinado vem no cabeçalho x-envio.
export async function POST(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  try {
    const envio = lerAssinado<EnvioAssinado>(request.headers.get('x-envio'))
    if (!envio || envio.usuarioId !== user.id) {
      return NextResponse.json({ error: 'O envio expirou. Envie o arquivo novamente.' }, { status: 400 })
    }

    const dados = Buffer.from(await request.arrayBuffer())
    const inicio = Number(request.headers.get('x-inicio')) || 0
    if (dados.length > PARTE_BYTES || inicio < 0 || inicio + dados.length > envio.tamanho) {
      return NextResponse.json({ error: 'Parte inválida do arquivo' }, { status: 400 })
    }

    const r = await enviarParte(envio.sessao, envio.tamanho, inicio, dados.length ? dados : null)
    if ('recebido' in r) return NextResponse.json(r)

    // Repetição após queda de rede no último pedaço: o documento já pode estar registrado
    let doc = await prisma.documento.findFirst({ where: { driveFileId: r.fileId } })
    if (!doc) {
      const id = randomUUID()
      doc = await registrarDocumento({ ...envio, id, url: `/api/arquivos/${id}`, driveFileId: r.fileId })
    }
    return NextResponse.json({ url: doc.url, nome: doc.nome, tamanho: envio.tamanho, documentoId: doc.id }, { status: 201 })
  } catch (e) {
    if (e instanceof ErroDrive) return NextResponse.json({ error: e.message }, { status: e.status })
    return responderErro('POST /api/upload/parte', e, undefined, 'Erro ao enviar o arquivo')
  }
}

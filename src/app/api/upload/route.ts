import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { EXTENSOES_PERMITIDAS, extensaoPermitida, motivoAcaoInvalida, motivoSemPermissaoEnvio, registrarDocumento, tarefaDoProjeto } from '@/lib/arquivos'
import { prisma } from '@/lib/prisma'
import path from 'path'
import { writeFile, mkdir } from 'fs/promises'
import { responderErro } from '@/lib/erroApi'

// POST /api/upload — envio simples, para uso local sem Google Drive.
// Com o Drive conectado as telas usam /api/upload/iniciar e /api/upload/parte.
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const formData   = await request.formData()
    const arquivo    = formData.get('arquivo')   as File   | null
    const projetoId  = formData.get('projetoId') as string | null
    const entidadeId = formData.get('entidadeId') as string | null
    const tipo       = (formData.get('tipo')      as string) || 'documento'
    const categoria  = (formData.get('categoria') as string) || 'GERAL'

    if (!arquivo) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado' }, { status: 400 })
    }

    if (!extensaoPermitida(arquivo.name)) {
      return NextResponse.json({
        error: `Tipo de arquivo não permitido. Use: ${EXTENSOES_PERMITIDAS.join(', ')}`,
      }, { status: 400 })
    }

    const maxSize = parseInt(process.env.MAX_FILE_SIZE || '52428800')
    if (arquivo.size > maxSize) {
      return NextResponse.json({
        error: `Arquivo muito grande. Máximo ${Math.round(maxSize / 1024 / 1024)} MB.`,
      }, { status: 400 })
    }

    if (projetoId && !(await prisma.projeto.count({ where: { id: projetoId, excluido: false } }))) {
      return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })
    }
    const semPermissao = await motivoSemPermissaoEnvio(user, { categoria, tipo, projetoId, entidadeId })
    if (semPermissao) return NextResponse.json({ error: semPermissao }, { status: 403 })

    if (tipo === 'tarefa' && entidadeId && !(await tarefaDoProjeto(entidadeId, projetoId))) {
      return NextResponse.json({ error: 'Tarefa não encontrada neste projeto' }, { status: 400 })
    }

    const acaoInvalida = tipo === 'pendencia' ? await motivoAcaoInvalida(entidadeId, projetoId) : null
    if (acaoInvalida) return NextResponse.json({ error: acaoInvalida }, { status: 400 })

    // Na Vercel o disco é somente leitura: sem um armazenamento externo não há onde gravar.
    if (process.env.VERCEL) {
      return NextResponse.json({
        error: 'O envio de arquivos ainda não está ativo: falta conectar o Google Drive. Avise o Administrador.',
      }, { status: 503 })
    }

    // Salva em public/uploads/
    // O nome inclui um componente aleatório (não previsível) além do timestamp —
    // como a pasta é servida publicamente pelo Next.js (sem exigir login para
    // baixar), um nome adivinhável seria a única barreira contra acesso indevido.
    const timestamp        = Date.now()
    const aleatorio         = Math.random().toString(36).slice(2, 10)
    const nomeSanitizado   = arquivo.name.replace(/[^a-zA-Z0-9._\-()]/g, '_')
    const nomeArquivoFinal = `${timestamp}_${aleatorio}_${nomeSanitizado}`
    const uploadDir        = path.join(process.cwd(), 'public', 'uploads')

    const bytes  = await arquivo.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const url = `/uploads/${nomeArquivoFinal}`
    await mkdir(uploadDir, { recursive: true })
    await writeFile(path.join(uploadDir, nomeArquivoFinal), buffer)

    const documento = projetoId || entidadeId
      ? await registrarDocumento({
          nome: arquivo.name, mime: arquivo.type, categoria, url, tamanho: arquivo.size,
          projetoId, tipo, entidadeId, usuarioId: user.id,
        })
      : null

    return NextResponse.json({
      url,
      nome:        arquivo.name,
      tamanho:     arquivo.size,
      documentoId: documento?.id,
    }, { status: 201 })

  } catch (error: any) {
    return responderErro('POST /api/upload', error, undefined, 'Erro ao fazer upload do arquivo')
  }
}

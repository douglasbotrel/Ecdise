import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { EXTENSOES_PERMITIDAS, extensaoPermitida, motivoAcaoInvalida, motivoSemPermissaoEnvio, tarefaDoProjeto } from '@/lib/arquivos'
import { subpastaDaCategoria } from '@/lib/categoriasArquivo'
import { ErroDrive, PARTE_BYTES, abrirEnvio, assinar, conexaoDrive, driveConfigurado, garantirPasta } from '@/lib/drive'
import { caminhoPastas, pastasDaPendencia, subpastaDoTipo } from '@/lib/drivePastas'
import { pendenciaParaPasta } from '@/lib/processosServer'
import { responderErro } from '@/lib/erroApi'

const MAXIMO = 100 * 1024 * 1024

export type EnvioAssinado = {
  sessao: string; usuarioId: string; nome: string; mime: string; tamanho: number
  projetoId: string | null; tipo: string; categoria: string; entidadeId: string | null
}

// POST /api/upload/iniciar — confere o arquivo, prepara a pasta e abre o envio em partes.
// Sem Drive conectado responde { modo: 'local' } e a tela usa o envio simples (/api/upload).
export async function POST(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  try {
    if (!driveConfigurado() || !(await conexaoDrive())) return NextResponse.json({ modo: 'local' })

    const b = await request.json()
    const nome = String(b.nome || '').trim().slice(-200)
    const tamanho = Number(b.tamanho)
    if (!nome || !extensaoPermitida(nome)) {
      return NextResponse.json({ error: `Tipo de arquivo não permitido. Use: ${EXTENSOES_PERMITIDAS.join(', ')}` }, { status: 400 })
    }
    if (!Number.isInteger(tamanho) || tamanho <= 0) return NextResponse.json({ error: 'O arquivo está vazio' }, { status: 400 })
    if (tamanho > MAXIMO) return NextResponse.json({ error: 'Arquivo muito grande. Máximo 100 MB.' }, { status: 400 })

    const tipo = String(b.tipo || 'documento')
    const categoria = String(b.categoria || 'GERAL')
    const projeto = b.projetoId
      ? await prisma.projeto.findFirst({
          where: { id: String(b.projetoId), excluido: false },
          select: { id: true, codigo: true, imovelNome: true, cliente: { select: { id: true, nome: true } } },
        })
      : null
    if (b.projetoId && !projeto) return NextResponse.json({ error: 'Projeto não encontrado' }, { status: 404 })
    const entidadeId = b.entidadeId ? String(b.entidadeId) : null
    const semPermissao = await motivoSemPermissaoEnvio(user, { categoria, tipo, projetoId: projeto?.id ?? null, entidadeId })
    if (semPermissao) return NextResponse.json({ error: semPermissao }, { status: 403 })
    if (tipo === 'tarefa' && entidadeId && !(await tarefaDoProjeto(entidadeId, projeto?.id ?? null))) {
      return NextResponse.json({ error: 'Tarefa não encontrada neste projeto' }, { status: 400 })
    }
    const acaoInvalida = tipo === 'pendencia' ? await motivoAcaoInvalida(entidadeId, projeto?.id ?? null) : null
    if (acaoInvalida) return NextResponse.json({ error: acaoInvalida }, { status: 400 })
    // Licença sem projeto: vai para a pasta do cliente
    const cliente = !projeto && b.clienteId
      ? await prisma.cliente.findUnique({ where: { id: String(b.clienteId) }, select: { id: true, nome: true } })
      : null

    const mime = String(b.mime || 'application/octet-stream')
    const subpasta = subpastaDaCategoria(categoria) ?? subpastaDoTipo(tipo, categoria)
    const caminho = caminhoPastas(projeto, subpasta, cliente)
    if (tipo === 'pendencia' && projeto && entidadeId && subpasta === 'Operacional') {
      const pendencia = await pendenciaParaPasta({ acoes: { some: { id: entidadeId } } })
      if (pendencia) caminho.push(...pastasDaPendencia(projeto.id, pendencia))
    }
    const pastaId = await garantirPasta(caminho)
    const envio: EnvioAssinado = {
      sessao: await abrirEnvio({ nome, mime, tamanho, pastaId }),
      usuarioId: user.id, nome, mime, tamanho, projetoId: projeto?.id ?? null, tipo, categoria,
      entidadeId,
    }
    return NextResponse.json({ modo: 'drive', token: assinar(envio, '6h'), parte: PARTE_BYTES })
  } catch (e) {
    if (e instanceof ErroDrive) return NextResponse.json({ error: e.message }, { status: e.status })
    return responderErro('POST /api/upload/iniciar', e, undefined, 'Erro ao iniciar o envio')
  }
}

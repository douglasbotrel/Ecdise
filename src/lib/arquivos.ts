import type { JWTPayload } from './auth'
import { podeAcessarModulo } from './permissoes'
import { prisma } from './prisma'
import { pastaDoDocumento, pastaDoEnvio, pastaLiberada } from './categoriasArquivo'

export const EXTENSOES_PERMITIDAS = [
  '.pdf', '.kml', '.kmz',
  '.jpg', '.jpeg', '.png', '.tif', '.tiff',
  '.zip', '.xlsx', '.xls', '.xml', '.docx', '.doc',
]

export function extensaoPermitida(nome: string): boolean {
  return EXTENSOES_PERMITIDAS.some(ext => nome.toLowerCase().endsWith(ext))
}

// Um arquivo de tarefa precisa ser de uma tarefa do mesmo projeto
export async function tarefaDoProjeto(tarefaId: string, projetoId: string | null): Promise<boolean> {
  if (!projetoId) return false
  return (await prisma.tarefa.count({ where: { id: tarefaId, projetoId } })) > 0
}

// Um arquivo de pendência precisa ser de uma ação aberta do mesmo projeto. Devolve o erro, ou null se pode.
export async function motivoAcaoInvalida(acaoId: string | null, projetoId: string | null): Promise<string | null> {
  const acao = acaoId && projetoId
    ? await prisma.acaoPendencia.findFirst({ where: { id: acaoId, pendencia: { projetoId } }, select: { pendencia: { select: { status: true } } } })
    : null
  if (!acao) return 'Ação da pendência não encontrada neste projeto'
  return acao.pendencia.status === 'CONCLUIDA' ? 'Esta pendência já foi concluída e está disponível apenas para leitura' : null
}

type DocPasta = { categoria: string | null; uploadadoPor: string | null; projetoId: string | null; tarefaId?: string | null; vistoriaId?: string | null }

// Quem abre um arquivo: quem enviou, quem tem um módulo da pasta dele (o ADMIN tem
// todos) ou quem trabalha no projeto (só pastas comuns). Regras em categoriasArquivo.
export async function podeVerArquivo(user: JWTPayload, doc: DocPasta): Promise<boolean> {
  if (doc.uploadadoPor === user.id) return true
  const pasta = pastaDoDocumento(doc)
  const temModulo = (m: string) => podeAcessarModulo(user, m)
  if (pastaLiberada(pasta, temModulo, false)) return true
  return !!doc.projetoId && pastaLiberada(pasta, temModulo, await trabalhaNoProjeto(user, doc.projetoId))
}

// Para listas: consulta uma vez em quais projetos a pessoa trabalha e devolve o filtro
export async function filtroDeArquivos(user: JWTPayload, projetoIds: (string | null)[]): Promise<(d: DocPasta) => boolean> {
  const temModulo = (m: string) => podeAcessarModulo(user, m)
  const ids = Array.from(new Set(projetoIds.filter((x): x is string => !!x)))
  const meus = new Set(ids.length
    ? (await prisma.projeto.findMany({ where: { id: { in: ids }, ...ondeTrabalha(user) }, select: { id: true } })).map(p => p.id)
    : [])
  return d => d.uploadadoPor === user.id || pastaLiberada(pastaDoDocumento(d), temModulo, !!d.projetoId && meus.has(d.projetoId))
}

// Conferido no servidor antes de gravar qualquer arquivo: só envia para uma pasta
// quem poderia abrir o que está nela. Devolve a mensagem de erro, ou null se pode.
// Confere a pasta de destino e a pasta em que o arquivo será mostrado depois.
export async function motivoSemPermissaoEnvio(
  user: JWTPayload,
  alvo: { categoria: string; tipo: string; projetoId: string | null; entidadeId?: string | null },
): Promise<string | null> {
  const pastas = Array.from(new Set([
    pastaDoEnvio(alvo.categoria, alvo.tipo),
    pastaDoDocumento({ categoria: alvo.categoria, tarefaId: alvo.tipo === 'tarefa' ? alvo.entidadeId : null, vistoriaId: alvo.tipo === 'vistoria' ? alvo.entidadeId : null }),
  ]))
  const temModulo = (m: string) => podeAcessarModulo(user, m)
  let trabalha: boolean | null = null
  for (const pasta of pastas) {
    if (pastaLiberada(pasta, temModulo, false)) continue
    if (trabalha === null) trabalha = !!alvo.projetoId && (await trabalhaNoProjeto(user, alvo.projetoId))
    if (!pastaLiberada(pasta, temModulo, trabalha)) {
      return `Você não tem permissão para enviar arquivos para a pasta ${pasta}`
    }
  }
  return null
}

function ondeTrabalha(user: JWTPayload) {
  return {
    OR: [
      { responsavelId: user.id }, { supervisorId: user.id }, { analistaRapidoId: user.id }, { gestorResponsavelId: user.id },
      { tarefas: { some: { responsavelId: user.id } } },
      { vistorias: { some: { responsavelId: user.id } } },
    ],
  }
}

async function trabalhaNoProjeto(user: JWTPayload, projetoId: string): Promise<boolean> {
  return (await prisma.projeto.count({ where: { id: projetoId, ...ondeTrabalha(user) } })) > 0
}

export async function registrarDocumento(d: {
  id?: string; nome: string; mime: string; categoria: string; url: string; driveFileId?: string | null
  tamanho: number; projetoId?: string | null; tipo?: string; entidadeId?: string | null; usuarioId: string
}) {
  return prisma.documento.create({
    data: {
      ...(d.id && { id: d.id }),
      nome: d.nome, tipo: d.mime || 'application/octet-stream', categoria: d.categoria, url: d.url,
      driveFileId: d.driveFileId ?? null, tamanho: d.tamanho,
      projetoId: d.projetoId || null,
      tarefaId: d.tipo === 'tarefa' ? d.entidadeId || null : null,
      vistoriaId: d.tipo === 'vistoria' ? d.entidadeId || null : null,
      acaoPendenciaId: d.tipo === 'pendencia' ? d.entidadeId || null : null,
      uploadadoPor: d.usuarioId,
    },
  })
}

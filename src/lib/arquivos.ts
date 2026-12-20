import type { Documento } from '@prisma/client'
import type { JWTPayload } from './auth'
import { podeAcessarModulo } from './permissoes'
import { prisma } from './prisma'

export const EXTENSOES_PERMITIDAS = [
  '.pdf', '.kml', '.kmz',
  '.jpg', '.jpeg', '.png', '.tif', '.tiff',
  '.zip', '.xlsx', '.xls', '.xml', '.docx', '.doc',
]

export function extensaoPermitida(nome: string): boolean {
  return EXTENSOES_PERMITIDAS.some(ext => nome.toLowerCase().endsWith(ext))
}

const MODULOS: Record<string, string[]> = {
  COMPROVANTE: ['financeiro'],
  CREDITO_RURAL: ['credito-rural'],
  CONTRATO: ['contratos', 'financeiro', 'comercial'],
}
const MODULOS_GERAIS = ['comercial', 'clientes', 'contratos', 'operacional', 'acompanhamento', 'licencas', 'encerramento']

// Quem abre um arquivo: quem enviou, quem tem o módulo, ou quem trabalha no projeto
// (este último só para documentos comuns, não para contrato e comprovante).
// Contrato, comprovante e crédito rural só para quem tem o módulo (ou enviou).
// Usada para esconder esses arquivos das listas de quem não pode abri-los.
export function podeVerCategoria(user: JWTPayload, doc: { categoria: string | null; uploadadoPor: string | null }): boolean {
  const restrito = MODULOS[doc.categoria || '']
  return !restrito || doc.uploadadoPor === user.id || restrito.some(m => podeAcessarModulo(user, m))
}

// Um arquivo de tarefa precisa ser de uma tarefa do mesmo projeto
export async function tarefaDoProjeto(tarefaId: string, projetoId: string | null): Promise<boolean> {
  if (!projetoId) return false
  return (await prisma.tarefa.count({ where: { id: tarefaId, projetoId } })) > 0
}

export async function podeVerArquivo(user: JWTPayload, doc: Documento): Promise<boolean> {
  if (doc.uploadadoPor === user.id) return true
  const restrito = MODULOS[doc.categoria || '']
  if ((restrito || MODULOS_GERAIS).some(m => podeAcessarModulo(user, m))) return true
  if (restrito || !doc.projetoId) return false
  return (await prisma.projeto.count({
    where: {
      id: doc.projetoId,
      OR: [
        { responsavelId: user.id }, { supervisorId: user.id }, { analistaRapidoId: user.id }, { gestorResponsavelId: user.id },
        { tarefas: { some: { responsavelId: user.id } } },
        { vistorias: { some: { responsavelId: user.id } } },
      ],
    },
  })) > 0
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
      uploadadoPor: d.usuarioId,
    },
  })
}

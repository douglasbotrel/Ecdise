import { prisma } from '@/lib/prisma'
import { ehDataPura } from '@/lib/indicadores'
import { tipoPeloCaminhoSigla } from '@/lib/processosTipos'

/**
 * Mantém os campos antigos do projeto (protocoloData / protocoloCodigoOrgao) espelhando o
 * processo MAIS ANTIGO. BI (tempo protocolo→licença), robô do SIGLA, Encerramento e as listas
 * continuam lendo esses campos e seguem funcionando sem alteração.
 */
export async function sincronizarProtocoloLegado(projetoId: string) {
  const primeiro = await prisma.processoOrgao.findFirst({
    where: { projetoId },
    orderBy: [{ data: 'asc' }, { criadoEm: 'asc' }],
  })
  await prisma.projeto.update({
    where: { id: projetoId },
    data: {
      // Data estimada (protocolo antigo sem data) não vira data real: distorceria os tempos do BI
      protocoloData: primeiro && ehDataPura(primeiro.data) ? primeiro.data : null,
      protocoloCodigoOrgao: primeiro?.codigoOrgao ?? null,
    },
  })
}

/**
 * Projetos antigos têm o protocolo só nos campos do projeto. Na primeira consulta criamos o
 * processo correspondente (idempotente: se duas consultas rodarem juntas, a segunda é ignorada
 * pela chave única projeto + código).
 */
export async function garantirProcessoLegado(projeto: {
  id: string
  protocoloCodigoOrgao: string | null
  protocoloData: Date | null
  caminhoSIGLA: string | null
  criadoEm: Date
}) {
  if (!projeto.protocoloCodigoOrgao?.trim()) return
  const qtd = await prisma.processoOrgao.count({ where: { projetoId: projeto.id } })
  if (qtd > 0) return
  try {
    const processo = await prisma.processoOrgao.create({
      data: {
        projetoId: projeto.id,
        tipo: tipoPeloCaminhoSigla(projeto.caminhoSIGLA),
        codigoOrgao: projeto.protocoloCodigoOrgao.trim(),
        data: projeto.protocoloData ?? projeto.criadoEm,
      },
    })
    await vincularPendenciasSoltas(projeto.id, processo.id)
  } catch (error) {
    // Corrida com outra consulta: o processo já foi criado. Qualquer outro erro precisa aparecer.
    if ((error as any)?.code !== 'P2002') throw error
  }
}

/**
 * Chamar quando o projeto ganha o PRIMEIRO protocolo: as pendências registradas antes dele
 * só podem ser desse protocolo.
 */
export async function vincularPendenciasSoltas(projetoId: string, processoId: string) {
  await prisma.pendencia.updateMany({ where: { projetoId, processoId: null }, data: { processoId } })
}

/**
 * Descobre a que protocolo a pendência pertence. Com um só protocolo, usa ele; com vários,
 * exige a escolha (senão a pendência ficaria sem dono na tela de Acompanhamento).
 */
export async function resolverProcessoDaPendencia(
  projetoId: string,
  processoId: string | null | undefined,
): Promise<{ processoId: string | null } | { erro: string }> {
  const processos = await prisma.processoOrgao.findMany({ where: { projetoId }, select: { id: true } })
  if (processoId) {
    return processos.some(p => p.id === processoId)
      ? { processoId }
      : { erro: 'O protocolo escolhido não pertence a este projeto' }
  }
  if (processos.length > 1) return { erro: 'Este projeto tem mais de um protocolo: escolha a qual a pendência pertence' }
  return { processoId: processos[0]?.id ?? null }
}

/** O que identifica a pendência no Drive: o número e, se o projeto tem mais de um protocolo, qual é o dela. */
export async function pendenciaParaPasta(onde: { id: string } | { acoes: { some: { id: string } } }) {
  const p = await prisma.pendencia.findFirst({
    where: onde,
    select: { id: true, numeroPedido: true, processo: { select: { codigoOrgao: true } }, projeto: { select: { _count: { select: { processos: true } } } } },
  })
  return p && { id: p.id, numeroPedido: p.numeroPedido, protocolo: p.projeto._count.processos > 1 ? p.processo?.codigoOrgao : null }
}

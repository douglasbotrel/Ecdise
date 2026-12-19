import { prisma } from '@/lib/prisma'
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
      protocoloData: primeiro?.data ?? null,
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
    await prisma.processoOrgao.create({
      data: {
        projetoId: projeto.id,
        tipo: tipoPeloCaminhoSigla(projeto.caminhoSIGLA),
        codigoOrgao: projeto.protocoloCodigoOrgao.trim(),
        data: projeto.protocoloData ?? projeto.criadoEm,
      },
    })
  } catch {
    // corrida com outra consulta: o processo já foi criado
  }
}

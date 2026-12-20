// Entrada do projeto no Operacional: etapa + histórico + tarefas + aviso aos gestores.
import { prisma } from './prisma'
import { lerListaJson, montarTarefasPadrao } from './tarefasPadrao'

// Só cria se o projeto ainda não tem tarefas (evita duplicar em re-entradas).
export async function criarTarefasPadrao(projetoId: string): Promise<number> {
  const projeto = await prisma.projeto.findUnique({
    where: { id: projetoId },
    select: {
      responsavelId: true, servicosContratados: true,
      contrato: { select: { servicosContratados: true } },
      _count: { select: { tarefas: true } },
    },
  })
  if (!projeto || projeto._count.tarefas > 0) return 0
  let nomes = lerListaJson(projeto.servicosContratados)
  if (nomes.length === 0) nomes = lerListaJson(projeto.contrato?.servicosContratados)
  if (nomes.length === 0) return 0

  const tipos = await prisma.tipoServico.findMany({
    where: { nome: { in: nomes }, ativo: true },
    orderBy: { ordem: 'asc' },
  })
  const tarefas = montarTarefasPadrao(projetoId, projeto.responsavelId, tipos)
  if (tarefas.length > 0) await prisma.tarefa.createMany({ data: tarefas })
  return tarefas.length
}

export async function liberarParaOperacional(
  projetoId: string,
  usuarioId: string,
  texto: { observacao: string; titulo: string; mensagem: string },
): Promise<boolean> {
  // updateMany com a etapa no filtro: duas confirmações simultâneas liberam uma vez só
  const { count } = await prisma.projeto.updateMany({
    where: { id: projetoId, etapaPipeline: 'AGUARDANDO_SINAL' },
    data: { etapaPipeline: 'OPERACIONAL', dataAprovacao: new Date() },
  })
  if (count === 0) return false

  await prisma.historicoStatus.create({
    data: {
      projetoId, usuarioId, campo: 'etapaPipeline',
      statusAnterior: 'AGUARDANDO_SINAL', statusNovo: 'OPERACIONAL',
      observacao: texto.observacao,
    },
  })
  await criarTarefasPadrao(projetoId)

  const projeto = await prisma.projeto.findUnique({
    where: { id: projetoId },
    select: { gestorResponsavelId: true, supervisorId: true },
  })
  let destinatarios = [projeto?.gestorResponsavelId, projeto?.supervisorId].filter(Boolean) as string[]
  if (destinatarios.length === 0) {
    const direcao = await prisma.usuario.findMany({
      where: { ativo: true, role: { in: ['ADMIN', 'GESTOR_GERAL'] } },
      select: { id: true },
    })
    destinatarios = direcao.map(u => u.id)
  }
  await prisma.notificacao.createMany({
    data: Array.from(new Set(destinatarios)).map(uid => ({
      usuarioId: uid, titulo: texto.titulo, mensagem: texto.mensagem,
      tipo: 'sucesso', link: `/operacional/${projetoId}`,
    })),
  })
  return true
}

// Monta as tarefas automáticas a partir dos serviços contratados (sem
// dependências, para poder testar). Toda liberação para o Operacional usa isto.

export type TipoServicoBase = { nome: string; tarefasPadrao?: string | null }

export function lerListaJson(raw: string | null | undefined): any[] {
  try {
    const v = JSON.parse(raw || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function montarTarefasPadrao(projetoId: string, responsavelId: string | null, tipos: TipoServicoBase[]) {
  const tarefas = []
  let ordem = 1
  for (const tipo of tipos) {
    const itens = lerListaJson(tipo.tarefasPadrao)
      .map(item => (typeof item === 'string' ? { titulo: item } : item))
      .filter(item => item?.titulo?.trim())
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    for (const item of itens) {
      tarefas.push({
        projetoId,
        // O prefixo [Serviço] é usado pela tela do Operacional para agrupar
        titulo: `[${tipo.nome}] ${item.titulo.trim()}`,
        etapa: (item.etapa || null) as string | null,
        ordem: ordem++,
        responsavelId,
        status: 'PENDENTE',
        obrigatorio: true,
      })
    }
  }
  return tarefas
}

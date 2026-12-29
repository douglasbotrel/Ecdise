// Organização das pastas no Drive (sem dependências, para poder testar):
//   Ecdise / Cliente / PRJ-0012 - Fazenda / Contrato
//   Ecdise / Cliente / PRJ-0012 - Fazenda / Operacional / Pendências / Pedido 77

export type NivelPasta = { chave: string; nome: string }

const SUBPASTA: Record<string, string> = {
  contrato: 'Contrato',
  pagamento: 'Financeiro',
  tarefa: 'Operacional',
  operacional: 'Operacional',
  pendencia: 'Operacional',
  vistoria: 'Campo',
  campo: 'Campo',
  licenca: 'Licenças',
  credito: 'Crédito Rural',
}

export function subpastaDoTipo(tipo: string | null | undefined, categoria?: string | null): string {
  if (categoria === 'CONTRATO') return 'Contrato'
  return SUBPASTA[tipo || ''] || 'Documentos'
}

const limpar = (s: string) => s.replace(/[\\/\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)

export function caminhoPastas(
  projeto: { id: string; codigo: string; imovelNome?: string | null; cliente: { id: string; nome: string } } | null,
  subpasta: string,
  cliente?: { id: string; nome: string } | null, // licença sem projeto: fica na pasta do cliente
): NivelPasta[] {
  const raiz = { chave: 'raiz', nome: 'Ecdise' }
  if (!projeto && cliente) {
    return [
      raiz,
      { chave: `cliente:${cliente.id}`, nome: limpar(cliente.nome) || 'Cliente' },
      { chave: `cliente:${cliente.id}:${subpasta}`, nome: subpasta },
    ]
  }
  if (!projeto) return [raiz, { chave: 'sem-projeto', nome: 'Sem projeto' }]
  return [
    raiz,
    { chave: `cliente:${projeto.cliente.id}`, nome: limpar(projeto.cliente.nome) || 'Cliente' },
    { chave: `projeto:${projeto.id}`, nome: limpar([projeto.codigo, projeto.imovelNome].filter(Boolean).join(' - ')) },
    { chave: `projeto:${projeto.id}:${subpasta}`, nome: subpasta },
  ]
}

/** Nome da pasta de uma pendência. O protocolo só entra quando o projeto tem mais de um (o número pode repetir). */
export function nomePastaPendencia(p: { numeroPedido: string; protocolo?: string | null }): string {
  const nome = `Pedido ${p.numeroPedido}${p.protocolo ? ` (protocolo ${p.protocolo})` : ''}`
  return limpar(nome.replace(/\s*[\\/]+\s*/g, '-')) // "001/2026" vira "001-2026"
}

export const chavePastaPendencia = (pendenciaId: string) => `pendencia:${pendenciaId}`

/** Dentro da pasta Operacional do projeto: Pendências / uma pasta por pendência. */
export function pastasDaPendencia(projetoId: string, p: { id: string; numeroPedido: string; protocolo?: string | null }): NivelPasta[] {
  return [
    { chave: `projeto:${projetoId}:Pendências`, nome: 'Pendências' },
    { chave: chavePastaPendencia(p.id), nome: nomePastaPendencia(p) },
  ]
}

// Crédito Rural — regras e textos (sem dependências, para poder testar e usar na tela).
// Primeira etapa: estrutura neutra. O que depende dos bancos (documentos de cada um,
// travas entre etapas, honorário em percentual) entra depois, por cadastro ou nova etapa.

export const TIPO_CREDITO = 'Crédito Rural'          // Projeto.tipoServico
export const CATEGORIA_CREDITO = 'credito_rural'     // TipoServico.categoria

export const FINALIDADES: Record<string, string> = {
  CUSTEIO: 'Custeio',
  INVESTIMENTO: 'Investimento',
  COMERCIALIZACAO: 'Comercialização',
  INDUSTRIALIZACAO: 'Industrialização',
}

// Sugestões: o campo aceita outro nome
export const BANCOS = ['Banco do Brasil', 'Bradesco']
export const FASES = [
  'Elegibilidade', 'Documentação', 'Conformidade ambiental', 'Proposta / projeto técnico',
  'Protocolo no banco', 'Formalização', 'Liberação', 'Acompanhamento',
]

export const STATUS_ITEM: Record<string, string> = {
  PENDENTE: 'Pendente',
  RECEBIDO: 'Recebido',
  VALIDADO: 'Validado',
  DISPENSADO: 'Dispensado',
}

// dependeCliente: o documento vem do cliente e entra na cobrança do ADM (o resto é trabalho da equipe)
export type ItemModelo = { titulo: string; fase: string; obrigatorio: boolean; dependeCliente?: boolean }

// Documentação geral do plano (MDA / MCR). Não é a lista de nenhum banco.
export const MODELO_INICIAL: { nome: string; itens: ItemModelo[] } = {
  nome: 'Pronaf — documentação geral (conferir com o banco)',
  itens: [
    { titulo: 'CAF válido', fase: 'Elegibilidade', obrigatorio: true, dependeCliente: true },
    { titulo: 'Documentos pessoais do produtor', fase: 'Documentação', obrigatorio: true, dependeCliente: true },
    { titulo: 'Documento de posse ou propriedade do imóvel', fase: 'Documentação', obrigatorio: true, dependeCliente: true },
    { titulo: 'CAR regular (não cancelado nem suspenso)', fase: 'Conformidade ambiental', obrigatorio: true },
    { titulo: 'Consulta de embargo ambiental', fase: 'Conformidade ambiental', obrigatorio: true },
    { titulo: 'Licença ambiental, se aplicável', fase: 'Conformidade ambiental', obrigatorio: false },
    { titulo: 'Outorga de água, se aplicável', fase: 'Conformidade ambiental', obrigatorio: false },
    { titulo: 'Projeto técnico ou proposta simplificada', fase: 'Proposta / projeto técnico', obrigatorio: true },
    { titulo: 'Orçamento detalhado', fase: 'Proposta / projeto técnico', obrigatorio: true },
  ],
}

// ── Safra: 1º de julho a 30 de junho ───────────────────────────

export function safraDe(dataISO: string): string {
  const [ano, mes] = dataISO.split('-').map(Number)
  const inicio = mes >= 7 ? ano : ano - 1
  return `${inicio}/${inicio + 1}`
}

export function safraValida(s: string): boolean {
  const m = /^(\d{4})\/(\d{4})$/.exec(s)
  return !!m && Number(m[2]) === Number(m[1]) + 1
}

// Anterior, atual e próxima
export function safrasSugeridas(dataISO: string): string[] {
  const inicio = Number(safraDe(dataISO).slice(0, 4))
  return [inicio + 1, inicio, inicio - 1].map(a => `${a}/${a + 1}`)
}

// ── Checklist ──────────────────────────────────────────────────

export type ItemSituacao = { status: string; obrigatorio: boolean; validade?: string | Date | null }

const dia = (d: string | Date) => (typeof d === 'string' ? d : d.toISOString()).slice(0, 10)

export function itemVencido(i: ItemSituacao, hojeISO: string): boolean {
  return !!i.validade && i.status !== 'DISPENSADO' && dia(i.validade) < hojeISO
}

export function itemVencendo(i: ItemSituacao, hojeISO: string, dias = 30): boolean {
  if (!i.validade || i.status === 'DISPENSADO' || itemVencido(i, hojeISO)) return false
  const limite = new Date(Date.parse(hojeISO) + dias * 86_400_000).toISOString().slice(0, 10)
  return dia(i.validade) <= limite
}

// Documento vencido volta a contar como pendência, mesmo já validado
export function itemResolvido(i: ItemSituacao, hojeISO: string): boolean {
  return i.status === 'DISPENSADO' || (i.status === 'VALIDADO' && !itemVencido(i, hojeISO))
}

export function resumoChecklist(itens: ItemSituacao[], hojeISO: string) {
  const obrigatorios = itens.filter(i => i.obrigatorio)
  const resolvidos = obrigatorios.filter(i => itemResolvido(i, hojeISO)).length
  const vencidos = itens.filter(i => itemVencido(i, hojeISO)).length
  return {
    total: itens.length,
    obrigatorios: obrigatorios.length,
    resolvidos,
    faltam: obrigatorios.length - resolvidos,
    vencidos,
    vencendo: itens.filter(i => itemVencendo(i, hojeISO)).length,
    completo: itens.length > 0 && resolvidos === obrigatorios.length && vencidos === 0,
  }
}

// Itens vindos da tela: descarta vazios e títulos repetidos
export function limparItens(bruto: unknown): ItemModelo[] {
  if (!Array.isArray(bruto)) return []
  const vistos = new Set<string>()
  const itens: ItemModelo[] = []
  for (const i of bruto) {
    const titulo = String(i?.titulo ?? '').trim().slice(0, 200)
    const chave = titulo.toLowerCase()
    if (!titulo || vistos.has(chave)) continue
    vistos.add(chave)
    itens.push({ titulo, fase: String(i?.fase ?? '').trim().slice(0, 80) || 'Documentação', obrigatorio: i?.obrigatorio !== false, ...(i?.dependeCliente === true && { dependeCliente: true }) })
  }
  return itens
}

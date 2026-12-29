// O que falta o cliente entregar e a mensagem de cobrança (sem dependências, para poder testar).
// Como no quadro "Para resolver", a lista é recalculada a cada consulta: exigido menos recebido.
// Anexou o arquivo da categoria, o item some sozinho; venceu antes do protocolo, ele volta.

import { TIPO_CREDITO, itemVencendo, itemVencido } from './creditoRural.ts'

// ── Configuração (só o ADMIN altera) ───────────────────────────

export type DocumentoExigido = {
  chave: string
  titulo: string
  instrucao: string
  categorias: string[]          // qualquer uma delas cumpre o item
  validadeDias: number | null   // conta do envio do arquivo; null = não vence
  escopo: 'cliente' | 'imovel'  // do cliente: pede uma vez, mesmo com vários projetos
  pessoa: 'PF' | 'PJ' | 'TODOS'
}

export const DOCUMENTOS_MINIMOS: DocumentoExigido[] = [
  { chave: 'RG', titulo: 'Documento de identidade', instrucao: 'RG ou CNH, frente e verso', categorias: ['RG'], validadeDias: null, escopo: 'cliente', pessoa: 'PF' },
  { chave: 'CPF', titulo: 'CPF', instrucao: '', categorias: ['CPF'], validadeDias: null, escopo: 'cliente', pessoa: 'PF' },
  { chave: 'CONTRATO_SOCIAL', titulo: 'Contrato social', instrucao: 'com a última alteração', categorias: ['CONTRATO_SOCIAL'], validadeDias: null, escopo: 'cliente', pessoa: 'PJ' },
  { chave: 'CARTAO_CNPJ', titulo: 'Cartão CNPJ', instrucao: '', categorias: ['CARTAO_CNPJ'], validadeDias: null, escopo: 'cliente', pessoa: 'PJ' },
  { chave: 'DOC_REPRESENTANTE', titulo: 'Documento do representante legal', instrucao: 'RG e CPF, ou CNH', categorias: ['DOC_REPRESENTANTE', 'RG'], validadeDias: null, escopo: 'cliente', pessoa: 'PJ' },
  { chave: 'COMPROVANTE_ENDERECO', titulo: 'Comprovante de endereço', instrucao: 'dos últimos 90 dias', categorias: ['COMPROVANTE_ENDERECO'], validadeDias: 90, escopo: 'cliente', pessoa: 'TODOS' },
  { chave: 'CAF', titulo: 'CAF', instrucao: 'Cadastro da Agricultura Familiar', categorias: ['CAF'], validadeDias: null, escopo: 'cliente', pessoa: 'TODOS' },
  { chave: 'MATRICULA', titulo: 'Certidão de inteiro teor ou escritura', instrucao: 'certidão emitida nos últimos 30 dias', categorias: ['MATRICULA', 'ESCRITURA', 'DOC_IMOVEL'], validadeDias: 30, escopo: 'imovel', pessoa: 'TODOS' },
  { chave: 'CCIR', titulo: 'CCIR', instrucao: 'atualizado', categorias: ['CCIR'], validadeDias: 365, escopo: 'imovel', pessoa: 'TODOS' },
  { chave: 'RECIBO_CAR', titulo: 'CAR', instrucao: 'recibo da última atualização', categorias: ['RECIBO_CAR'], validadeDias: null, escopo: 'imovel', pessoa: 'TODOS' },
]

export type ConfigCobranca = {
  consultoria: string
  intervaloDias: number // mínimo entre cobranças do mesmo item
  prazoDias: number     // "consegue enviar até ..."
  mensagem: string
  // Ajustes por documento mínimo: desligar, mudar a instrução ou a validade
  documentos: Record<string, { ativo: boolean; instrucao: string; validadeDias: number | null }>
}

export const MENSAGEM_PADRAO =
`Olá, {nome}! Tudo bem? Aqui é {remetente}.

Para dar andamento ao seu processo, precisamos de:

{itens}

Consegue nos enviar por aqui até {prazo}? Pode ser em PDF ou foto bem legível. Obrigado!`

const inteiro = (v: unknown, min: number, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

/** Completa e limpa a configuração guardada (ou vinda da tela). */
export function lerConfig(bruto: any): ConfigCobranca {
  const b = bruto && typeof bruto === 'object' ? bruto : {}
  const mensagem = String(b.mensagem ?? '').trim().slice(0, 2000)
  return {
    consultoria: String(b.consultoria ?? '').trim().slice(0, 120),
    intervaloDias: inteiro(b.intervaloDias, 0, 60) ?? 3,
    prazoDias: inteiro(b.prazoDias, 1, 60) ?? 5,
    // Sem {itens} a mensagem não diria o que falta
    mensagem: mensagem.includes('{itens}') ? mensagem : MENSAGEM_PADRAO,
    documentos: Object.fromEntries(DOCUMENTOS_MINIMOS.map(d => {
      const a = b.documentos?.[d.chave]
      return [d.chave, {
        ativo: a?.ativo !== false,
        instrucao: a?.instrucao === undefined ? d.instrucao : String(a.instrucao ?? '').trim().slice(0, 200),
        validadeDias: a?.validadeDias === undefined ? d.validadeDias : inteiro(a.validadeDias, 1, 3650),
      }]
    })),
  }
}

export type DocumentoExtra = { titulo: string; instrucao: string; categoria: string; validadeDias: number | null }

/** Extras do tipo de serviço (TipoServico.documentosRequeridos). Aceita também uma lista de textos. */
export function lerExtras(bruto: unknown): DocumentoExtra[] {
  let lista: unknown = bruto
  if (typeof bruto === 'string') { try { lista = JSON.parse(bruto) } catch { return [] } }
  if (!Array.isArray(lista)) return []
  const vistos = new Set<string>()
  const extras: DocumentoExtra[] = []
  for (const i of lista) {
    const titulo = String((typeof i === 'string' ? i : i?.titulo) ?? '').trim().slice(0, 200)
    const chave = slug(titulo)
    if (!chave || vistos.has(chave)) continue
    vistos.add(chave)
    extras.push({
      titulo, instrucao: String(i?.instrucao ?? '').trim().slice(0, 200),
      categoria: String(i?.categoria ?? '').trim(), validadeDias: inteiro(i?.validadeDias, 1, 3650),
    })
  }
  return extras
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// ── Cálculo do que falta ───────────────────────────────────────

// Arquivo que vai em anexo na mensagem (ex: a taxa que o cliente precisa pagar)
export type ArquivoCobranca = { id: string; nome: string; url: string; categoria: string | null }

export type ProjetoCobranca = {
  id: string; codigo: string; tipoServico: string; imovelNome: string | null; car: string | null
  etapaPipeline: string; protocolado: boolean; emAcompanhamento: boolean; licenciado: boolean; criadoEm: Date
  servicos: string[]
  documentos: { categoria: string | null; criadoEm: Date }[]
  tarefas: { id: string; aguardandoCliente: string }[]
  acoes: { id: string; descricao: string; prazo: Date | null; pedidoCliente?: string | null; arquivos?: ArquivoCobranca[] }[]
  itensCredito: { id: string; titulo: string; status: string; obrigatorio: boolean; validade: Date | null }[]
}
export type SolicitacaoGuardada = {
  chave: string; projetoId: string | null; titulo: string; instrucao: string | null; prazo: Date | null
  status: string; recebidoEm: Date | null; ultimaCobranca: Date | null; vezesCobrada: number
}
export type ClienteCobranca = {
  id: string; nome: string; cpfCnpj: string
  projetos: ProjetoCobranca[]
  solicitacoes: SolicitacaoGuardada[]
}

export type Origem = 'DOCUMENTO' | 'SERVICO' | 'ORGAO' | 'TAREFA' | 'CREDITO' | 'MANUAL'
export type ItemCobranca = {
  chave: string
  titulo: string
  instrucao: string
  grupo: string              // "Seus documentos" ou o imóvel, para organizar a mensagem
  origem: Origem
  projetoId: string | null   // projeto em que o arquivo recebido é anexado
  codigo: string | null
  categoria: string | null   // categoria do arquivo; null = marcar como recebido à mão
  vencido: boolean           // já foi entregue, mas passou da validade
  prazo: Date | null
  arquivos?: ArquivoCobranca[]
  ultimaCobranca: Date | null
  vezesCobrada: number
  cobrarHoje: boolean        // nunca cobrado, ou o intervalo já passou
}

const DIA = 86_400_000

/** Licença emitida encerra a cobrança, salvo se outro protocolo do projeto ainda aguarda a dele. */
export const jaLicenciado = (licencas: number, protocolos: number) => licencas > 0 && protocolos <= licencas

// Regra do ADM (dez/2026): entrou no Operacional, já se pode cobrar, com ou sem contrato assinado.
// Antes disso (solicitação, análise, contrato, sinal) nada é pedido. A mensagem só sai com o OK do ADM.
const emOperacao = (p: ProjetoCobranca) => !p.licenciado && ['OPERACIONAL', 'EM_EXECUCAO'].includes(p.etapaPipeline)
// Já saiu da operação e está em Acompanhamento, sem licença: só o que o órgão exigir (inclui processos importados, sem contrato no sistema)
const noOrgao = (p: ProjetoCobranca) => !p.licenciado && p.emAcompanhamento && p.etapaPipeline === 'CONCLUIDO'
const podeCobrar = (p: ProjetoCobranca) => emOperacao(p) || noOrgao(p)

export const GRUPO_CLIENTE = 'Seus documentos'

export const ehPessoaJuridica = (cpfCnpj: string) => cpfCnpj.replace(/\D/g, '').length === 14

function instrucaoDosAnexos(arquivos: ArquivoCobranca[] = []): string {
  if (!arquivos.length) return ''
  const anexo = arquivos.length === 1 ? 'arquivo em anexo' : `${arquivos.length} arquivos em anexo`
  return arquivos.some(a => a.categoria === 'TAXA') ? `${anexo}; depois de pagar, envie o comprovante` : anexo
}

const nomeDoProjeto = (p: ProjetoCobranca) => p.imovelNome?.trim() || `Projeto ${p.codigo}`

/** Projetos do mesmo imóvel (mesmo CAR, ou mesmo nome quando não há CAR), do mais antigo ao mais novo. */
function agruparImoveis(projetos: ProjetoCobranca[]): ProjetoCobranca[][] {
  const grupos: { car: string; nome: string; projetos: ProjetoCobranca[] }[] = []
  for (const p of [...projetos].sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime())) {
    const car = slug(p.car || ''), nome = slug(p.imovelNome || '')
    const g = grupos.find(x => (car && x.car ? x.car === car : !!nome && x.nome === nome))
    if (g) { g.projetos.push(p); g.car ||= car } else grupos.push({ car, nome, projetos: [p] })
  }
  return grupos.map(g => g.projetos)
}

export function itensPendentes(c: ClienteCobranca, extrasPorServico: Map<string, DocumentoExtra[]>, cfg: ConfigCobranca, agora: Date): ItemCobranca[] {
  const guardadas = new Map(c.solicitacoes.map(s => [s.chave, s]))
  const itens: ItemCobranca[] = []
  const hoje = agora.toISOString().slice(0, 10)

  const dentroDaValidade = (data: Date, dias: number | null) => dias === null || agora.getTime() - data.getTime() <= dias * DIA

  // Devolve 'ok' (tem documento válido), 'vencido' ou 'falta'
  function situacao(chave: string, docs: ProjetoCobranca['documentos'], categorias: string[], dias: number | null) {
    const datas = docs.filter(d => d.categoria && categorias.includes(d.categoria)).map(d => d.criadoEm)
    const s = guardadas.get(chave)
    if (s?.status === 'RECEBIDA' && s.recebidoEm) datas.push(s.recebidoEm)
    if (datas.some(d => dentroDaValidade(d, dias))) return 'ok'
    return datas.length ? 'vencido' : 'falta'
  }

  function incluir(i: Omit<ItemCobranca, 'ultimaCobranca' | 'vezesCobrada' | 'cobrarHoje'>) {
    const s = guardadas.get(i.chave)
    if (s?.status === 'DISPENSADA') return
    // Itens sem arquivo de categoria: "recebido" à mão encerra a cobrança
    if (s?.status === 'RECEBIDA' && !i.vencido) return
    const ultima = s?.ultimaCobranca ?? null
    itens.push({
      ...i, ultimaCobranca: ultima, vezesCobrada: s?.vezesCobrada ?? 0,
      cobrarHoje: !ultima || diaBR(agora) - diaBR(ultima) >= cfg.intervaloDias,
    })
  }

  // Documentos: só enquanto o projeto está sendo montado. Protocolado, o que foi entregue já serviu.
  const emMontagem = (p: ProjetoCobranca) => emOperacao(p) && !p.protocolado && p.tipoServico !== TIPO_CREDITO
  const pj = ehPessoaJuridica(c.cpfCnpj)
  const minimos = DOCUMENTOS_MINIMOS
    .filter(d => cfg.documentos[d.chave]?.ativo && (d.pessoa === 'TODOS' || d.pessoa === (pj ? 'PJ' : 'PF')))
    .map(d => ({ ...d, ...cfg.documentos[d.chave] }))
  const cobertas = new Set(minimos.flatMap(d => d.categorias))
  const primeiro = c.projetos.filter(emMontagem).sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime())[0]

  if (primeiro) {
    const todosDocs = c.projetos.flatMap(p => p.documentos)
    for (const d of minimos.filter(x => x.escopo === 'cliente')) {
      const chave = `cliente:${d.chave}`
      const s = situacao(chave, todosDocs, d.categorias, d.validadeDias)
      if (s !== 'ok') incluir({
        chave, titulo: d.titulo, instrucao: d.instrucao, grupo: GRUPO_CLIENTE, origem: 'DOCUMENTO',
        projetoId: primeiro.id, codigo: null, categoria: d.categorias[0], vencido: s === 'vencido', prazo: null,
      })
    }
  }

  for (const grupo of agruparImoveis(c.projetos)) {
    const ativo = grupo.find(emMontagem)
    if (!ativo) continue
    const docs = grupo.flatMap(p => p.documentos)
    for (const d of minimos.filter(x => x.escopo === 'imovel')) {
      const chave = `imovel:${grupo[0].id}:${d.chave}`
      const s = situacao(chave, docs, d.categorias, d.validadeDias)
      if (s !== 'ok') incluir({
        chave, titulo: d.titulo, instrucao: d.instrucao, grupo: nomeDoProjeto(ativo), origem: 'DOCUMENTO',
        projetoId: ativo.id, codigo: ativo.codigo, categoria: d.categorias[0], vencido: s === 'vencido', prazo: null,
      })
    }
  }

  for (const p of c.projetos) {
    const base = { grupo: nomeDoProjeto(p), projetoId: p.id, codigo: p.codigo, vencido: false }
    if (emMontagem(p)) {
      const vistos = new Set<string>()
      for (const e of p.servicos.flatMap(s => extrasPorServico.get(s) || [])) {
        // Já pedido na lista mínima, ou repetido em outro serviço do mesmo projeto
        if (vistos.has(slug(e.titulo)) || cobertas.has(e.categoria)) continue
        vistos.add(slug(e.titulo))
        const chave = `servico:${p.id}:${slug(e.titulo)}`
        const s = situacao(chave, p.documentos, e.categoria ? [e.categoria] : [], e.validadeDias)
        if (s !== 'ok') incluir({ ...base, chave, titulo: e.titulo, instrucao: e.instrucao, origem: 'SERVICO', categoria: e.categoria || null, vencido: s === 'vencido', prazo: null })
      }
    }
    if (!podeCobrar(p)) continue
    for (const a of p.acoes) {
      incluir({ ...base, chave: `acao:${a.id}`, titulo: a.pedidoCliente || a.descricao, instrucao: instrucaoDosAnexos(a.arquivos), origem: 'ORGAO', categoria: null, prazo: a.prazo, arquivos: a.arquivos })
    }
    if (!emOperacao(p)) continue
    for (const t of p.tarefas) {
      incluir({ ...base, chave: `tarefa:${t.id}`, titulo: t.aguardandoCliente, instrucao: '', origem: 'TAREFA', categoria: null, prazo: null })
    }
    for (const i of p.itensCredito) {
      const vencido = itemVencido(i, hoje)
      if (i.status !== 'PENDENTE' && !vencido && !itemVencendo(i, hoje)) continue
      incluir({ ...base, chave: `credito:${i.id}`, titulo: i.titulo, instrucao: vencido ? 'o que temos está vencido' : '', origem: 'CREDITO', categoria: null, vencido, prazo: null })
    }
  }

  for (const s of c.solicitacoes) {
    if (!s.chave.startsWith('manual:')) continue
    const p = c.projetos.find(x => x.id === s.projetoId)
    if (p ? !podeCobrar(p) : s.projetoId || !c.projetos.some(podeCobrar)) continue
    incluir({
      chave: s.chave, titulo: s.titulo, instrucao: s.instrucao || '', grupo: p ? nomeDoProjeto(p) : GRUPO_CLIENTE, origem: 'MANUAL',
      projetoId: p?.id ?? null, codigo: p?.codigo ?? null, categoria: null, vencido: false, prazo: s.prazo,
    })
  }
  return itens
}

// Número do dia no calendário de São Paulo (UTC-3), para contar o intervalo em dias inteiros
const diaBR = (d: Date) => Math.floor((d.getTime() - 3 * 3_600_000) / DIA)

/** O que interessa a um processo: o que é dele, os documentos pessoais e os do mesmo imóvel. */
export function itensDoProjeto(itens: ItemCobranca[], p: { id: string; codigo: string; imovelNome: string | null }): ItemCobranca[] {
  const imovel = slug(p.imovelNome?.trim() || `Projeto ${p.codigo}`)
  return itens.filter(i => i.projetoId === p.id || i.chave.startsWith('cliente:') || (i.chave.startsWith('imovel:') && slug(i.grupo) === imovel))
}

// ── Mensagem ───────────────────────────────────────────────────

/** Prazo escrito na mensagem: o padrão, ou o do pedido avulso quando for antes (ou quando só houver pedidos com prazo próprio). */
export function prazoDaMensagem(itens: { origem: string; prazo: Date | string | null }[], hoje: string, prazoDias: number): string {
  const padrao = new Date(Date.parse(hoje) + prazoDias * DIA).toISOString().slice(0, 10)
  const proprios = itens.filter(i => i.origem === 'MANUAL' && i.prazo).map(i => new Date(i.prazo!).toISOString().slice(0, 10))
  const primeiro = proprios.filter(d => d >= hoje).sort()[0]
  if (!primeiro) return padrao
  return proprios.length === itens.length || primeiro < padrao ? primeiro : padrao
}

export type DadosMensagem = {
  nome: string          // quem recebe
  remetente: string     // quem envia
  consultoria: string
  prazo: string         // "30/12/2026"
}

export function montarMensagem(modelo: string, itens: Pick<ItemCobranca, 'titulo' | 'instrucao' | 'grupo'>[], d: DadosMensagem): string {
  const grupos = new Map<string, typeof itens>()
  for (const i of itens) grupos.set(i.grupo, [...(grupos.get(i.grupo) || []), i])
  let n = 0
  const lista = Array.from(grupos, ([grupo, doGrupo]) =>
    `*${grupo}*\n` + doGrupo.map(i => `${++n}. ${i.titulo}${i.instrucao ? ` (${i.instrucao})` : ''}`).join('\n'),
  ).join('\n\n')
  const valores: Record<string, string> = {
    nome: primeiroNome(d.nome), prazo: d.prazo, itens: lista, consultoria: d.consultoria,
    remetente: d.consultoria ? `${primeiroNome(d.remetente)}, da ${d.consultoria}` : primeiroNome(d.remetente),
  }
  // Numa passada só: um título com "{prazo}" escrito não é trocado
  return modelo.replace(/\{(nome|remetente|consultoria|itens|prazo)\}/g, (_, k) => valores[k])
}

// Empresa fica com o nome inteiro; pessoa, só o primeiro
function primeiroNome(nome: string): string {
  const n = nome.trim()
  return /\b(ltda|s\/?a|me|epp|eireli|associa[cç][aã]o|cooperativa|fazenda|agro\w*)\b/i.test(n) ? n : n.split(/\s+/)[0] || n
}

// Confere datas e números digitados, para não gravar valor fora da realidade
// (ex.: digitar "27" no ano grava o ano 0027). Arquivo puro: usado na tela, no servidor e nos testes.
//
// Dois níveis:
//   impossivel — nunca é salvo; a tela só deixa corrigir e o servidor recusa
//   estranho   — pode ser verdade; a tela pergunta antes de salvar
//
// As regras valem pelo NOME do campo enviado à API. Campo novo com data ou número: inclua aqui.

export type Problema = { campo: string; rotulo: string; valor: string; motivo: string; nivel: 'impossivel' | 'estranho' }

const ANO = 365
const DIA_MS = 86_400_000
const ANO_MINIMO = 1990
const ANOS_A_FRENTE = 50

// [rótulo, dias para trás, dias para frente] — a faixa considerada normal
const DATAS: Record<string, [string, number, number]> = {
  data:           ['Data', 5 * ANO, 1],
  protocoloData:  ['Data do protocolo', 5 * ANO, 1],
  prazoResposta:  ['Prazo de resposta', 180, 2 * ANO],
  prazo:          ['Prazo', ANO, 6 * ANO],
  dataPrazo:      ['Prazo do projeto', 3 * ANO, 5 * ANO],
  dataInicio:     ['Data de início', 10 * ANO, ANO],
  dataConclusao:  ['Data de conclusão', 10 * ANO, 1],
  dataAprovacao:  ['Data do pagamento', 2 * ANO, 1],
  dataPagamento:  ['Data do pagamento', 2 * ANO, 1],
  dataAssinatura: ['Data de assinatura', 5 * ANO, 90],
  dataVencimento: ['Vencimento', 5 * ANO, 10 * ANO],
  dataEmissao:    ['Data de emissão', 20 * ANO, 1],
  dataValidade:   ['Validade', 5 * ANO, 36 * ANO],
  validade:       ['Validade do documento', 5 * ANO, 10 * ANO],
  dataAgendada:   ['Data agendada', ANO, 2 * ANO],
  dataSaida:      ['Data de saída', ANO, 2 * ANO],
  dataVolta:      ['Data de volta', ANO, 2 * ANO],
  dataCampo:      ['Data de campo', ANO, 2 * ANO],
  dataRealizada:  ['Data realizada', 2 * ANO, 1],
}

type FaixaNumero = { rotulo: string; possivel: [number, number]; normal: [number, number] }
const faixa = (rotulo: string, possivel: [number, number], normal: [number, number]): FaixaNumero => ({ rotulo, possivel, normal })
const reais = (rotulo: string, normalAte = 1_000_000) => faixa(rotulo, [0, 1e9], [0, normalAte])

const NUMEROS: Record<string, FaixaNumero> = {
  valor:            reais('Valor'),
  valorTotal:       reais('Valor total'),
  valorSinal:       reais('Sinal'),
  valorParcela:     reais('Valor da parcela'),
  valorPrestacao:   reais('Valor da prestação'),
  valorProposto:    reais('Valor proposto'),
  valorRecebido:    reais('Valor recebido'),
  valorSolicitado:  reais('Valor solicitado', 50_000_000),
  valorAprovado:    reais('Valor aprovado', 50_000_000),
  limiteLinha:      reais('Limite da linha', 50_000_000),
  limite:           reais('Limite', 50_000_000),
  numeroParcelas:   faixa('Nº de parcelas', [0, 240], [0, 36]),
  numeroPrestacoes: faixa('Nº de prestações', [0, 240], [0, 36]),
  areaHectares:     faixa('Área (ha)', [0, 10_000_000], [0, 100_000]),
  areaPermitida:    faixa('Área permitida (ha)', [0, 10_000_000], [0, 100_000]),
  vazao:            faixa('Vazão (m³/h)', [0, 1_000_000], [0, 2_000]),
  latitude:         faixa('Latitude', [-90, 90], [-34, 6]),
  longitude:        faixa('Longitude', [-180, 180], [-75, -28]),
  taxaJuros:        faixa('Taxa de juros (% ao ano)', [0, 1_000], [0, 40]),
  prazoMeses:       faixa('Prazo (meses)', [0, 600], [0, 300]),
  carenciaMeses:    faixa('Carência (meses)', [0, 600], [0, 180]),
  kmAtual:          faixa('Km atual', [0, 5_000_000], [0, 600_000]),
  kmSaida:          faixa('Km de saída', [0, 5_000_000], [0, 600_000]),
  kmChegada:        faixa('Km de chegada', [0, 5_000_000], [0, 600_000]),
  diasCampo:        faixa('Dias em campo', [0, 365], [0, 45]),
}

// [campo que vem antes, campo que vem depois, explicação]
const ORDEM: [string, string, string][] = [
  ['data', 'prazoResposta', 'é anterior à data do pedido'],
  ['dataEmissao', 'dataValidade', 'é anterior à emissão'],
  ['dataAssinatura', 'dataVencimento', 'é anterior à assinatura'],
  ['dataSaida', 'dataVolta', 'é anterior à saída'],
]

// Dia do calendário: "2026-12-24" (ou meia-noite UTC) fica como está; instante com hora vai para São Paulo.
function partesData(v: string): { iso: string; ano: number } | null {
  const m = /^(\d{4,6})-(\d{2})-(\d{2})(?:T(.*))?$/.exec(v)
  if (!m) return null
  if (m[1].length === 4 && m[4]?.endsWith('Z') && !/^00:00(:00(\.0+)?)?Z$/.test(m[4])) {
    const t = Date.parse(v)
    if (isNaN(t)) return null
    v = new Date(t - 3 * 3_600_000).toISOString()
  }
  const iso = v.split('T')[0]
  return { iso, ano: Number(iso.split('-')[0]) }
}

const dataBR = (iso: string) => iso.split('-').reverse().join('/')

function numero(v: unknown): number | null {
  if (typeof v === 'number') return v
  if (typeof v !== 'string' || !v.trim()) return null
  const s = v.trim()
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return isNaN(n) ? null : n // texto que não é número: quem trata é a própria rota
}

function conferirData(campo: string, bruto: string, hoje: string): Problema | null {
  const [rotulo, atras, frente] = DATAS[campo]
  const p = partesData(bruto)
  const t = p ? Date.parse(p.iso) : NaN
  if (!p || isNaN(t)) return { campo, rotulo, valor: p ? dataBR(p.iso) : bruto, motivo: 'data inválida', nivel: 'impossivel' }
  const valor = dataBR(p.iso)
  const anoHoje = Number(hoje.slice(0, 4))
  if (p.ano < ANO_MINIMO || p.ano > anoHoje + ANOS_A_FRENTE) {
    return { campo, rotulo, valor, motivo: `o ano ${String(p.ano).padStart(4, '0')} está fora da realidade`, nivel: 'impossivel' }
  }
  const dias = Math.round((t - Date.parse(hoje)) / DIA_MS)
  if (dias >= -atras && dias <= frente) return null
  const n = Math.abs(dias)
  const quanto = n < 60 ? `${n} dia${n > 1 ? 's' : ''}` : n < 2 * ANO ? `${Math.round(n / 30)} meses` : `${Math.round(n / ANO)} anos`
  return { campo, rotulo, valor, motivo: dias < 0 ? `é de ${quanto} atrás` : `é daqui a ${quanto}`, nivel: 'estranho' }
}

function regraNumero(campo: string, url: string, anoHoje: number): FaixaNumero | null {
  if (campo === 'valor' && url.includes('/campo/diarias')) return reais('Valor do gasto', 5_000)
  if (campo === 'ano' && url.includes('/campo/frota')) return faixa('Ano do veículo', [1950, anoHoje + 1], [1990, anoHoje + 1])
  return Object.hasOwn(NUMEROS, campo) ? NUMEROS[campo] : null
}

/** Percorre o que será enviado à API (inclusive listas) e devolve o que está fora do padrão. */
export function conferirCampos(dados: unknown, url: string, hoje: string): Problema[] {
  if (Array.isArray(dados)) return dados.flatMap(d => conferirCampos(d, url, hoje))
  if (!dados || typeof dados !== 'object') return []
  const obj = dados as Record<string, unknown>
  const achados: Problema[] = []

  for (const [campo, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') { achados.push(...conferirCampos(v, url, hoje)); continue }
    if (v === null || v === undefined || v === '') continue
    if (Object.hasOwn(DATAS, campo)) {
      const p = conferirData(campo, String(v), hoje)
      if (p) achados.push(p)
      continue
    }
    const r = regraNumero(campo, url, Number(hoje.slice(0, 4)))
    const n = r && numero(v)
    if (!r || n === null) continue
    const [min, max] = r.possivel, [de, ate] = r.normal
    const base = { campo, rotulo: r.rotulo, valor: campo === 'ano' ? String(n) : n!.toLocaleString('pt-BR', { maximumFractionDigits: 6 }) }
    if (n! < min || n! > max) achados.push({ ...base, motivo: n! < 0 && min === 0 ? 'não pode ser negativo' : 'está fora do possível', nivel: 'impossivel' })
    else if (n! < de || n! > ate) achados.push({ ...base, motivo: n! > ate ? 'é muito alto para este campo' : 'é muito baixo para este campo', nivel: 'estranho' })
  }

  for (const [antes, depois, motivo] of ORDEM) {
    const a = typeof obj[antes] === 'string' ? partesData(obj[antes] as string) : null
    const d = typeof obj[depois] === 'string' ? partesData(obj[depois] as string) : null
    if (a && d && Date.parse(d.iso) < Date.parse(a.iso) && !achados.some(p => p.nivel === 'impossivel')) {
      achados.push({ campo: `${antes}>${depois}`, rotulo: DATAS[depois][0], valor: dataBR(d.iso), motivo: `${motivo} (${dataBR(a.iso)})`, nivel: 'estranho' })
    }
  }
  return achados
}

export const descreverProblema = (p: Problema) => `${p.rotulo}: ${p.valor} (${p.motivo})`

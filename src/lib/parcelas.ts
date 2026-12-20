// Parcelamento do contrato (sem dependências, para poder testar).
// Fonte única: criação do contrato, edição de valores e encerramento usam estas contas.

export type PagamentoBase = {
  status: string
  valor: number
  valorRecebido?: number | null
  aprovadoAdm?: boolean | null
}

export type ParcelaNova = {
  tipo: string
  descricao: string
  valor: number
  dataVencimento: Date
  numeroParcela: number
  status: string
}

// Número vindo de formulário: aceita '', null, '1.234,56', '1234.56'. Vazio/inválido = null.
export function numeroOuNulo(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v).trim()
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return s !== '' && Number.isFinite(n) ? n : null
}

const centavos = (v: number) => Math.round(v * 100)

// Soma meses sem "vazar": 31/01 + 1 mês = 28/02 (e não 03/03).
export function somarMeses(data: Date, meses: number): Date {
  const alvo = new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + meses, 1))
  const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate()
  alvo.setUTCDate(Math.min(data.getUTCDate(), ultimoDia))
  return alvo
}

export function valorDaParcela(total: number, sinal: number, parcelas: number): number {
  return Math.floor(centavos(Math.max(0, total - sinal)) / Math.max(1, parcelas)) / 100
}

// Sinal + parcelas somam sempre exatamente o total; a última absorve os centavos.
export function montarParcelas(total: number, sinal: number, parcelas: number, dataBase: Date): ParcelaNova[] {
  const lista: ParcelaNova[] = []
  if (total <= 0) return lista
  if (sinal > 0) {
    lista.push({
      tipo: 'SINAL', descricao: 'Sinal / Entrada', valor: sinal,
      dataVencimento: dataBase, numeroParcela: 0, status: 'PENDENTE',
    })
  }
  const restante = centavos(total) - centavos(sinal)
  if (restante <= 0) return lista
  const n = Math.max(1, parcelas)
  const cada = Math.floor(restante / n)
  for (let i = 1; i <= n; i++) {
    const ultima = i === n
    lista.push({
      tipo: ultima ? 'PAGAMENTO_FINAL' : 'PARCELA',
      descricao: ultima ? 'Pagamento Final' : `Parcela ${i}/${n}`,
      valor: (ultima ? restante - cada * (n - 1) : cada) / 100,
      dataVencimento: somarMeses(dataBase, i),
      numeroParcela: i,
      status: 'PENDENTE',
    })
  }
  return lista
}

export function somaParcelas(pagamentos: PagamentoBase[]): number {
  return pagamentos.filter(p => p.status !== 'CANCELADO').reduce((s, p) => s + centavos(p.valor), 0) / 100
}

// Alguma parcela já foi recebida? Então o parcelamento não pode ser refeito sozinho.
export function temRecebimento(pagamentos: PagamentoBase[]): boolean {
  return pagamentos.some(p => p.status === 'PAGO' || p.status === 'PARCIAL')
}

// Contrato quitado: tudo pago, ou parcial com o ajuste aprovado pelo ADM.
// Contrato sem valor definido não tem o que cobrar e não trava o encerramento.
export function contratoQuitado(valorTotal: number | null | undefined, pagamentos: PagamentoBase[]): boolean {
  if (!valorTotal || valorTotal <= 0) return true
  const ativos = pagamentos.filter(p => p.status !== 'CANCELADO')
  if (ativos.length === 0) return false
  return ativos.every(p => p.status === 'PAGO' || (p.status === 'PARCIAL' && !!p.aprovadoAdm))
}

// Contrato que já recebeu algo: mantém o recebido e divide o saldo nas parcelas que faltam,
// aproveitando os vencimentos em aberto. null = o total é menor do que o já recebido.
export function refazerEmAberto(
  total: number,
  parcelas: number,
  pagamentos: (PagamentoBase & { dataVencimento: Date; numeroParcela?: number | null })[],
  hoje: Date,
): ParcelaNova[] | null {
  const recebidos = pagamentos.filter(p => p.status === 'PAGO' || p.status === 'PARCIAL')
  const saldo = centavos(total) - recebidos.reduce((s, p) => s + centavos(p.valor), 0)
  if (saldo < 0) return null
  if (saldo === 0) return []
  const parcelasRecebidas = recebidos.filter(p => (p.numeroParcela ?? 0) > 0)
  const n = Math.max(1, parcelas - parcelasRecebidas.length)
  const ultimoNumero = Math.max(0, ...parcelasRecebidas.map(p => p.numeroParcela ?? 0))
  const datas = pagamentos
    .filter(p => !recebidos.includes(p) && p.status !== 'CANCELADO')
    .map(p => p.dataVencimento)
    .sort((a, b) => a.getTime() - b.getTime())
    .slice(-n)
  const base = datas[datas.length - 1] ?? hoje
  const cada = Math.floor(saldo / n)
  return Array.from({ length: n }, (_, i) => {
    const ultima = i === n - 1
    const numero = ultimoNumero + i + 1
    return {
      tipo: ultima ? 'PAGAMENTO_FINAL' : 'PARCELA',
      descricao: ultima ? 'Pagamento Final' : `Parcela ${numero}/${ultimoNumero + n}`,
      valor: (ultima ? saldo - cada * (n - 1) : cada) / 100,
      dataVencimento: datas[i] ?? somarMeses(base, i - datas.length + 1),
      numeroParcela: numero,
      status: 'PENDENTE',
    }
  })
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contratoQuitado, montarParcelas, numeroOuNulo, refazerEmAberto, somaParcelas, somarMeses, valorDaParcela } from '../src/lib/parcelas.ts'
import { montarTarefasPadrao } from '../src/lib/tarefasPadrao.ts'

const base = new Date('2026-01-31T00:00:00Z')

test('parcelas + sinal somam exatamente o total, com a última absorvendo os centavos', () => {
  const p = montarParcelas(1000, 100, 7, base)
  assert.equal(p.length, 8)
  assert.equal(somaParcelas(p), 1000)
  assert.equal(p[1].valor, 128.57)
  assert.equal(p[7].valor, 128.58)
  assert.equal(p[7].tipo, 'PAGAMENTO_FINAL')
})

test('sinal igual ao total não gera parcela zerada; contrato sem valor não gera nada', () => {
  assert.deepEqual(montarParcelas(500, 500, 3, base).map(p => p.valor), [500])
  assert.deepEqual(montarParcelas(0, 0, 3, base), [])
})

test('vencimento no dia 31 não pula mês', () => {
  assert.equal(somarMeses(base, 1).toISOString().slice(0, 10), '2026-02-28')
  assert.equal(somarMeses(base, 2).toISOString().slice(0, 10), '2026-03-31')
})

test('número de formulário: vazio é nulo, zero é zero, aceita formato brasileiro', () => {
  assert.equal(numeroOuNulo(''), null)
  assert.equal(numeroOuNulo('abc'), null)
  assert.equal(numeroOuNulo('0'), 0)
  assert.equal(numeroOuNulo('1.234,56'), 1234.56)
  assert.equal(numeroOuNulo('1234.56'), 1234.56)
})

test('contrato só está quitado quando tudo foi pago', () => {
  const pago = { status: 'PAGO', valor: 100 }
  assert.equal(contratoQuitado(200, [pago, { status: 'PENDENTE', valor: 100 }]), false)
  assert.equal(contratoQuitado(200, [pago, pago]), true)
  assert.equal(contratoQuitado(200, [pago, { status: 'PARCIAL', valor: 100 }]), false)
  assert.equal(contratoQuitado(200, [pago, { status: 'PARCIAL', valor: 100, aprovadoAdm: true }]), true)
  assert.equal(contratoQuitado(200, []), false)
  assert.equal(contratoQuitado(0, []), true)
})

test('valor da parcela exibido na tela é o mesmo gravado', () => {
  assert.equal(valorDaParcela(1000, 100, 7), 128.57)
})

test('tarefas padrão: prefixo do serviço, ordem contínua, aceita texto simples e ignora JSON inválido', () => {
  const t = montarTarefasPadrao('p1', null, [
    { nome: 'Outorga', tarefasPadrao: JSON.stringify([{ titulo: 'B', ordem: 2 }, { titulo: 'A', etapa: 'CAMPO', ordem: 1 }]) },
    { nome: 'Quebrado', tarefasPadrao: '{' },
    { nome: 'CAR', tarefasPadrao: '["C"]' },
  ])
  assert.deepEqual(t.map(x => [x.titulo, x.etapa, x.ordem]), [['[Outorga] A', 'CAMPO', 1], ['[Outorga] B', null, 2], ['[CAR] C', null, 3]])
})

test('refazer com recebimento: mantém o pago, divide o saldo e aproveita os vencimentos', () => {
  const d = (s: string) => new Date(s + 'T00:00:00Z')
  const pags = [
    { status: 'PAGO', valor: 200, numeroParcela: 0, dataVencimento: d('2026-01-10') },
    { status: 'PAGO', valor: 300, numeroParcela: 1, dataVencimento: d('2026-02-10') },
    { status: 'PENDENTE', valor: 300, numeroParcela: 2, dataVencimento: d('2026-03-10') },
  ]
  const novas = refazerEmAberto(1100, 3, pags, base)!
  assert.deepEqual(novas.map(p => [p.valor, p.numeroParcela, p.dataVencimento.toISOString().slice(0, 10)]),
    [[300, 2, '2026-03-10'], [300, 3, '2026-04-10']])
  assert.equal(refazerEmAberto(400, 3, pags, base), null)
  assert.deepEqual(refazerEmAberto(500, 3, pags, base), [])
})

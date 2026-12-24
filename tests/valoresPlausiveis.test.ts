import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conferirCampos } from '../src/lib/valoresPlausiveis.ts'

const hoje = '2026-12-24'
const niveis = (dados: unknown, url = '/api/x') => conferirCampos(dados, url, hoje).map(p => `${p.campo}:${p.nivel}`)

test('o caso real: ano digitado "27" vira 0027 e é impossível', () => {
  const [p] = conferirCampos({ prazoResposta: '0027-02-20' }, '/api/pendencias', hoje)
  assert.equal(p.nivel, 'impossivel')
  assert.equal(p.valor, '20/02/0027')
  assert.deepEqual(niveis({ prazoResposta: '1927-02-20' }), ['prazoResposta:impossivel'])
  assert.deepEqual(niveis({ prazoResposta: '20270-02-20' }), ['prazoResposta:impossivel'])
  assert.deepEqual(niveis({ prazoResposta: 'abc' }), ['prazoResposta:impossivel'])
})

test('uso normal não incomoda ninguém', () => {
  assert.deepEqual(niveis({ data: '2026-12-24', prazoResposta: '2027-02-20', numeroPedido: '001/2026', acoes: [{ descricao: 'x' }] }), [])
  assert.deepEqual(niveis({ valorTotal: '15000', valorSinal: '', numeroParcelas: 10, areaHectares: '1.250,5' }), [])
  assert.deepEqual(niveis({ latitude: '-4.96', longitude: '-47.5', vazao: '20', dataEmissao: '2026-01-10', dataValidade: '2031-01-10' }), [])
  assert.deepEqual(niveis({ prazo: null, dataVolta: undefined, dataCampo: '' }), [])
})

test('possível, mas estranho: pergunta', () => {
  assert.deepEqual(niveis({ prazoResposta: '2035-01-01' }), ['prazoResposta:estranho'])
  assert.deepEqual(niveis({ valorTotal: 15_000_000 }), ['valorTotal:estranho'])
  assert.deepEqual(niveis({ latitude: 40 }), ['latitude:estranho'])
})

test('número impossível, faixas por rota e listas aninhadas', () => {
  assert.deepEqual(niveis({ areaHectares: -5, latitude: '200' }), ['areaHectares:impossivel', 'latitude:impossivel'])
  assert.deepEqual(niveis({ valor: 8000 }, '/api/campo/diarias'), ['valor:estranho'])
  assert.deepEqual(niveis({ valor: 8000 }, '/api/pre-cadastros'), [])
  assert.deepEqual(niveis({ ano: 20 }, '/api/campo/frota'), ['ano:impossivel'])
  assert.deepEqual(niveis({ planoAcao: [{ prazo: '2027-01-01' }, { prazo: '0002-01-01' }] }), ['prazo:impossivel'])
})

test('datas fora de ordem são perguntadas', () => {
  assert.deepEqual(niveis({ data: '2026-12-20', prazoResposta: '2026-12-01' }), ['data>prazoResposta:estranho'])
})

test('instante com hora usa o dia de São Paulo', () => {
  assert.deepEqual(niveis({ dataPagamento: '2026-12-26T02:00:00.000Z' }), []) // 25/12 às 23h
  assert.deepEqual(niveis({ dataPagamento: '2026-12-26T00:00:00.000Z' }), ['dataPagamento:estranho'])
})

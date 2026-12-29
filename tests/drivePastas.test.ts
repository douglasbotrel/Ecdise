import { test } from 'node:test'
import assert from 'node:assert/strict'
import { caminhoPastas, nomePastaPendencia, pastasDaPendencia, subpastaDoTipo } from '../src/lib/drivePastas.ts'

const projeto = { id: 'p1', codigo: 'PRJ-0012', imovelNome: 'Fazenda A/B', cliente: { id: 'c1', nome: ' Maria  da Silva ' } }

test('pastas: Ecdise / cliente / projeto / subpasta', () => {
  assert.deepEqual(caminhoPastas(projeto, 'Contrato').map(n => n.nome), ['Ecdise', 'Maria da Silva', 'PRJ-0012 - Fazenda A B', 'Contrato'])
  assert.deepEqual(caminhoPastas({ ...projeto, imovelNome: null }, 'Campo').map(n => n.nome)[2], 'PRJ-0012')
  assert.deepEqual(caminhoPastas(null, 'Documentos').map(n => n.nome), ['Ecdise', 'Sem projeto'])
})

test('clientes com o mesmo nome têm pastas diferentes', () => {
  const outro = { ...projeto, id: 'p2', cliente: { id: 'c2', nome: 'Maria da Silva' } }
  assert.notEqual(caminhoPastas(projeto, 'Campo')[1].chave, caminhoPastas(outro, 'Campo')[1].chave)
})

test('subpasta vem do tipo do envio; contrato anexado pela tela de documentos vai para Contrato', () => {
  assert.equal(subpastaDoTipo('pagamento'), 'Financeiro')
  assert.equal(subpastaDoTipo('licenca'), 'Licenças')
  assert.equal(subpastaDoTipo('documento', 'CONTRATO'), 'Contrato')
  assert.equal(subpastaDoTipo('documento', 'RG'), 'Documentos')
  assert.equal(subpastaDoTipo(undefined), 'Documentos')
})

test('licença sem projeto fica na pasta do cliente', () => {
  const nomes = caminhoPastas(null, 'Licenças', { id: 'c1', nome: 'Maria da Silva' }).map(n => n.nome)
  assert.deepEqual(nomes, ['Ecdise', 'Maria da Silva', 'Licenças'])
  // mesma pasta de cliente usada pelos projetos dele
  assert.equal(caminhoPastas(null, 'Licenças', { id: 'c1', nome: 'x' })[1].chave, caminhoPastas(projeto, 'Campo')[1].chave)
})

test('arquivo do operacional sem tarefa vai para Operacional', () => {
  assert.equal(subpastaDoTipo('operacional'), 'Operacional')
  assert.equal(subpastaDoTipo('tarefa'), 'Operacional')
})

test('pendência: Pendências / uma pasta por número; protocolo só quando informado', () => {
  const a = pastasDaPendencia('p1', { id: 'x', numeroPedido: '001/2026' })
  assert.deepEqual(a.map(n => n.nome), ['Pendências', 'Pedido 001-2026'])
  const b = pastasDaPendencia('p1', { id: 'y', numeroPedido: '001/2026', protocolo: '55/26' })
  assert.equal(b[1].nome, 'Pedido 001-2026 (protocolo 55-26)')
  assert.equal(a[0].chave, b[0].chave)
  assert.notEqual(a[1].chave, b[1].chave)
  assert.equal(nomePastaPendencia({ numeroPedido: '77' }), 'Pedido 77')
})

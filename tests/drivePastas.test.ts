import { test } from 'node:test'
import assert from 'node:assert/strict'
import { caminhoPastas, subpastaDoTipo } from '../src/lib/drivePastas.ts'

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

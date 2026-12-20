import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CATEGORIAS_OPERACIONAL, infoCategoria, subpastaDaCategoria } from '../src/lib/categoriasArquivo.ts'

test('taxa, documento emitido e ofício vão para Operacional; licença para Licenças', () => {
  assert.equal(subpastaDaCategoria('TAXA'), 'Operacional')
  assert.equal(subpastaDaCategoria('DOCUMENTO_EMITIDO'), 'Operacional')
  assert.equal(subpastaDaCategoria('OFICIO'), 'Operacional')
  assert.equal(subpastaDaCategoria('LICENCA'), 'Licenças')
  assert.equal(subpastaDaCategoria('CONTRATO'), 'Contrato')
  assert.equal(subpastaDaCategoria('COMPROVANTE'), 'Financeiro')
})

test('categoria sem pasta própria deixa o tipo do envio decidir', () => {
  assert.equal(subpastaDaCategoria('OUTROS'), null)
  assert.equal(subpastaDaCategoria('RG'), null)
  assert.equal(subpastaDaCategoria(undefined), null)
})

test('categorias do operacional têm valores únicos e rótulo', () => {
  const valores = CATEGORIAS_OPERACIONAL.map(c => c.value)
  assert.equal(new Set(valores).size, valores.length)
  assert.equal(infoCategoria('TAXA').label, 'Taxa / boleto do órgão')
  assert.equal(infoCategoria('DESCONHECIDA').label, 'DESCONHECIDA')
})

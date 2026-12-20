import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modulosExigidosNoEnvio } from '../src/lib/categoriasArquivo.ts'

test('pastas restritas exigem o módulo pela categoria', () => {
  assert.deepEqual(modulosExigidosNoEnvio('COMPROVANTE', 'pagamento'), [['financeiro']])
  assert.deepEqual(modulosExigidosNoEnvio('CREDITO_RURAL', 'credito'), [['credito-rural']])
  assert.deepEqual(modulosExigidosNoEnvio('CONTRATO', 'documento'), [['contratos', 'financeiro', 'comercial']])
})

test('o tipo também conta: não dá para pôr um arquivo comum na pasta Contrato', () => {
  assert.deepEqual(modulosExigidosNoEnvio('GERAL', 'contrato'), [['contratos', 'financeiro', 'comercial']])
  assert.deepEqual(modulosExigidosNoEnvio('RG', 'pagamento'), [['financeiro']])
  assert.deepEqual(modulosExigidosNoEnvio('CONTRATO', 'pagamento'), [['contratos', 'financeiro', 'comercial'], ['financeiro']])
})

test('pastas comuns não exigem módulo específico', () => {
  assert.deepEqual(modulosExigidosNoEnvio('TAXA', 'operacional'), [])
  assert.deepEqual(modulosExigidosNoEnvio('LICENCA', 'licenca'), [])
  assert.deepEqual(modulosExigidosNoEnvio(null, undefined), [])
})

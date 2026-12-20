import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pastaDoDocumento, pastaDoEnvio, pastaLiberada } from '../src/lib/categoriasArquivo.ts'

const com = (...mods: string[]) => (m: string) => mods.includes(m)
const admin = () => true

test('pasta do envio: categoria manda, depois o tipo', () => {
  assert.equal(pastaDoEnvio('COMPROVANTE', 'pagamento'), 'Financeiro')
  assert.equal(pastaDoEnvio('GERAL', 'contrato'), 'Contrato')
  assert.equal(pastaDoEnvio('TAXA', 'tarefa'), 'Operacional')
  assert.equal(pastaDoEnvio('LICENCA', 'operacional'), 'Licenças')
  assert.equal(pastaDoEnvio('RG', 'documento'), 'Documentos')
  assert.equal(pastaDoEnvio('SOLICITACAO', undefined), 'Documentos')
})

test('pasta de um arquivo gravado', () => {
  assert.equal(pastaDoDocumento({ categoria: 'CREDITO_RURAL' }), 'Crédito Rural')
  assert.equal(pastaDoDocumento({ categoria: 'OUTROS' }), 'Operacional')
  assert.equal(pastaDoDocumento({ categoria: 'GERAL', vistoriaId: 'v1' }), 'Campo')
  assert.equal(pastaDoDocumento({ categoria: 'MATRICULA' }), 'Documentos')
})

test('ADMIN abre todas as pastas', () => {
  for (const p of ['Documentos', 'Contrato', 'Financeiro', 'Crédito Rural', 'Operacional', 'Licenças', 'Campo']) {
    assert.ok(pastaLiberada(p, admin, false), p)
  }
})

test('cada módulo abre só as suas pastas', () => {
  const comercial = com('comercial')
  assert.ok(pastaLiberada('Documentos', comercial, false))
  assert.ok(pastaLiberada('Contrato', comercial, false))
  assert.ok(!pastaLiberada('Operacional', comercial, false))
  assert.ok(!pastaLiberada('Financeiro', comercial, false))
  assert.ok(!pastaLiberada('Campo', comercial, false))

  const analista = com('operacional', 'acompanhamento')
  assert.ok(pastaLiberada('Documentos', analista, false))
  assert.ok(pastaLiberada('Licenças', analista, false))
  assert.ok(pastaLiberada('Campo', analista, false))
  assert.ok(!pastaLiberada('Contrato', analista, false))

  const tecnico = com('tecnico')
  assert.ok(pastaLiberada('Campo', tecnico, false))
  assert.ok(!pastaLiberada('Documentos', tecnico, false))
})

test('quem trabalha no projeto vê as pastas comuns dele, nunca as restritas', () => {
  const tecnico = com('tecnico')
  assert.ok(pastaLiberada('Documentos', tecnico, true))
  assert.ok(pastaLiberada('Operacional', tecnico, true))
  assert.ok(!pastaLiberada('Contrato', tecnico, true))
  assert.ok(!pastaLiberada('Financeiro', tecnico, true))
  assert.ok(!pastaLiberada('Crédito Rural', tecnico, true))
})

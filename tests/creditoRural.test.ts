import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemVencendo, limparItens, MODELO_INICIAL, resumoChecklist, safraDe, safrasSugeridas, safraValida } from '../src/lib/creditoRural.ts'

const hoje = '2026-12-20'

test('safra vira em 1º de julho', () => {
  assert.equal(safraDe('2026-06-30'), '2025/2026')
  assert.equal(safraDe('2026-07-01'), '2026/2027')
  assert.deepEqual(safrasSugeridas(hoje), ['2027/2028', '2026/2027', '2025/2026'])
  assert.equal(safraValida('2026/2027'), true)
  assert.equal(safraValida('2026/2028'), false)
  assert.equal(safraValida('26/27'), false)
})

test('checklist: só obrigatório conta; dispensado resolve; vencido volta a ser pendência', () => {
  const r = resumoChecklist([
    { status: 'VALIDADO', obrigatorio: true, validade: '2027-06-01T00:00:00.000Z' },
    { status: 'VALIDADO', obrigatorio: true, validade: new Date('2026-12-19T00:00:00Z') },
    { status: 'DISPENSADO', obrigatorio: true, validade: '2020-01-01' },
    { status: 'RECEBIDO', obrigatorio: true },
    { status: 'PENDENTE', obrigatorio: false },
  ], hoje)
  assert.deepEqual(r, { total: 5, obrigatorios: 4, resolvidos: 2, faltam: 2, vencidos: 1, vencendo: 0, completo: false })
})

test('checklist vazio não é completo; tudo validado é', () => {
  assert.equal(resumoChecklist([], hoje).completo, false)
  assert.equal(resumoChecklist([{ status: 'VALIDADO', obrigatorio: true }, { status: 'PENDENTE', obrigatorio: false }], hoje).completo, true)
})

test('vence hoje ou em até 30 dias = vencendo', () => {
  const i = (validade: string) => ({ status: 'VALIDADO', obrigatorio: true, validade })
  assert.equal(itemVencendo(i(hoje), hoje), true)
  assert.equal(itemVencendo(i('2027-01-19'), hoje), true)
  assert.equal(itemVencendo(i('2027-01-20'), hoje), false)
  assert.equal(itemVencendo(i('2026-12-19'), hoje), false)
})

test('itens do modelo: limpa vazios e repetidos', () => {
  assert.deepEqual(limparItens([{ titulo: ' CAF ' }, { titulo: 'caf' }, { titulo: '' }, { titulo: 'X', fase: 'F', obrigatorio: false }]), [
    { titulo: 'CAF', fase: 'Documentação', obrigatorio: true },
    { titulo: 'X', fase: 'F', obrigatorio: false },
  ])
  assert.deepEqual(limparItens('lixo'), [])
  assert.equal(limparItens(MODELO_INICIAL.itens).length, MODELO_INICIAL.itens.length)
})

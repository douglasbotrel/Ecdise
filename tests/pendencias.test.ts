import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agruparPorProcesso, categoriaPendencia, diasParaPrazo } from '../src/lib/pendencias.ts'

const HOJE = '2026-12-19'
const pend = (id: string, processoId: string | null, prazo: string, status = 'ABERTA') =>
  ({ id, processoId, status, prazoResposta: `${prazo}T00:00:00.000Z` })

test('prazo que vence hoje não é atraso', () => {
  assert.equal(diasParaPrazo('2026-12-19T00:00:00.000Z', HOJE), 0)
  assert.equal(categoriaPendencia(pend('a', null, '2026-12-19'), HOJE), 'a_vencer')
  assert.equal(categoriaPendencia(pend('a', null, '2026-12-18'), HOJE), 'atrasada')
  assert.equal(categoriaPendencia(pend('a', null, '2026-12-27'), HOJE), 'ativa')
  assert.equal(categoriaPendencia(pend('a', null, '2020-01-01', 'CONCLUIDA'), HOJE), 'respondida')
})

test('cada protocolo mostra só as suas pendências', () => {
  const g = agruparPorProcesso([{ id: 'A' }, { id: 'B' }], [
    pend('1', 'A', '2026-12-30'), pend('2', 'A', '2026-12-22'), pend('3', 'A', '2026-12-01', 'CONCLUIDA'),
  ], HOJE)
  assert.equal(g.length, 2)
  assert.equal(g[0].pendencias.length, 3)
  assert.equal(g[0].abertas.length, 2)
  assert.equal(g[0].dias, 3)
  assert.equal(g[1].pendencias.length, 0)
  assert.equal(g[1].dias, null)
})

test('pendência sem protocolo (ou de protocolo inexistente) continua visível', () => {
  const g = agruparPorProcesso([{ id: 'A' }], [pend('1', null, '2026-12-30'), pend('2', 'X', '2026-12-30')], HOJE)
  assert.equal(g[1].processo, null)
  assert.equal(g[1].pendencias.length, 2)
})

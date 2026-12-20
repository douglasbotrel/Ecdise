import { test } from 'node:test'
import assert from 'node:assert/strict'
import { montarRevisao } from '../src/lib/revisaoAdm.ts'

const agora = new Date('2026-12-20T12:00:00Z')
const projeto = { id: 'p1', codigo: 'PRJ-1', nome: 'Fazenda' }
const contrato = { id: 'c1', codigo: 'CT-1', statusContrato: 'ASSINADO', criadoEm: new Date('2026-01-01T00:00:00Z'), valorTotal: 1000, somaParcelas: 1000, projeto }
const vazio = { contratos: [], parciais: [], semContrato: [], semResponsavel: [], servicosSemPreco: [], driveParado: false }

test('tudo certo não gera aviso; diferença de centavos também não', () => {
  assert.deepEqual(montarRevisao({ ...vazio, contratos: [contrato, { ...contrato, somaParcelas: 999.99 }] }, agora), [])
})

test('cada problema gera um aviso com o link da correção', () => {
  const itens = montarRevisao({
    contratos: [
      { ...contrato, id: 'zero', valorTotal: 0, somaParcelas: 0 },
      { ...contrato, id: 'soma', somaParcelas: 600 },
      { ...contrato, id: 'ass', statusContrato: 'AGUARDANDO_ASSINATURA', criadoEm: new Date('2026-12-10T12:00:00Z') },
      { ...contrato, id: 'novo', statusContrato: 'AGUARDANDO_ASSINATURA', criadoEm: new Date('2026-12-18T12:00:00Z') },
    ],
    parciais: [{ id: 'pg', residual: 50, projeto }],
    semContrato: [projeto], semResponsavel: [projeto], servicosSemPreco: ['CAR', 'Outorga'], driveParado: true,
  }, agora)
  assert.deepEqual(itens.map(i => i.link), [
    '/configuracoes?aba=arquivos',
    '/contratos?abrir=zero&editar=1', '/contratos?abrir=soma&editar=1', '/financeiro?aprovar=pg',
    '/contratos?projeto=p1', '/operacional/p1', '/contratos?abrir=ass', '/configuracoes?aba=servicos',
  ])
})

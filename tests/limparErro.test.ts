import { test } from 'node:test'
import assert from 'node:assert/strict'
import { limparTextoErro } from '../src/lib/limparErro.ts'

test('erro guardado não leva senha, documento, e-mail, telefone nem endereço do banco', () => {
  const t = limparTextoErro(new Error('falha senha: "abc 123" cpf 123.456.789-09 email a.b@c.com tel (99) 98123-4567 em postgresql://u:s@h:5432/x'))
  for (const segredo of ['abc 123', '456', 'a.b@c.com', '98123', 'u:s@h']) assert.ok(!t.includes(segredo), `${segredo} em: ${t}`)
  assert.ok(t.startsWith('falha'))
})

test('erro do Prisma: fica só a explicação, sem os dados enviados', () => {
  const t = limparTextoErro(new Error('\nInvalid `prisma.cliente.create()` invocation:\n\n{ data: { nome: "Fulano" } }\n\nArgument `cpfCnpj` is missing.'))
  assert.equal(t, 'Argument `cpfCnpj` is missing.')
})

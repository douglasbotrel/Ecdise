import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erroWhatsapp, linkWhatsapp, mascararWhatsapp, normalizarWhatsapp } from '../src/lib/whatsapp.ts'

test('aceita celular com DDD, com ou sem +55, e grava normalizado', () => {
  for (const v of ['(99) 98123-4567', '+55 99 98123-4567', '99981234567']) assert.equal(normalizarWhatsapp(v), '+5599981234567')
  assert.equal(normalizarWhatsapp('(55) 99123-4567'), '+5555991234567') // 55 também é DDD
})

test('recusa vazio, fixo, DDD inexistente, incompleto e repetido', () => {
  for (const v of ['', null, '(99) 3523-1234', '(20) 98123-4567', '(99) 8123-4567', '(99) 99999-9999', '999812345671']) {
    assert.ok(erroWhatsapp(v), String(v)); assert.equal(normalizarWhatsapp(v), null)
  }
})

test('máscara e link', () => {
  assert.equal(mascararWhatsapp('+5599981234567'), '(99) 98123-4567')
  assert.equal(mascararWhatsapp(null), '')
  assert.equal(linkWhatsapp('+5599981234567', 'Olá & tchau\n1'), 'https://wa.me/5599981234567?text=Ol%C3%A1%20%26%20tchau%0A1')
})

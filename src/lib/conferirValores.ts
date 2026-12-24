'use client'

// Pop-up "Esses valores estão corretos?". Chamado sozinho para tudo o que as telas enviam
// à API (ver o fetch em (dashboard)/layout.tsx). Chame direto só quando a tela faz algo
// antes de salvar, como enviar um arquivo.

import { confirmar } from '@/components/ui/dialogo'
import { conferirCampos, descreverProblema } from './valoresPlausiveis'
import { hojeISO } from './utils'

// Já confirmados nesta sessão: não pergunta de novo o mesmo valor
const confirmados = new Set<string>()
// Envios em paralelo com o mesmo valor (ex.: fazenda com vários projetos) abrem um pop-up só
const abertos = new Map<string, Promise<boolean>>()

/** true = pode salvar; false = o usuário vai corrigir */
export async function conferirValores(url: string, dados: unknown): Promise<boolean> {
  const problemas = conferirCampos(dados, url, hojeISO())
  const chave = (p: { campo: string; valor: string }) => `${p.campo}=${p.valor}`
  const impossivel = problemas.some(p => p.nivel === 'impossivel')
  const mostrar = problemas.filter(p => p.nivel === 'impossivel' || !confirmados.has(chave(p)))
  if (!mostrar.length) return true

  const lista = Array.from(new Set(mostrar.map(p => `• ${descreverProblema(p)}`))).join('\n')
  let resposta = abertos.get(lista)
  if (!resposta) {
    resposta = confirmar({
      titulo: 'Esses valores estão corretos?',
      mensagem: `${lista}\n\n${impossivel
        ? 'Não dá para salvar assim. Volte e preencha o valor certo.'
        : 'Estão fora do que é comum no sistema. Confira antes de salvar.'}`,
      textoCancelar: 'Corrigir',
      textoConfirmar: 'Estão corretos, salvar',
      soCancelar: impossivel,
      focarCancelar: true,
    }).finally(() => abertos.delete(lista))
    abertos.set(lista, resposta)
  }
  const ok = await resposta
  if (ok) mostrar.forEach(p => confirmados.add(chave(p)))
  return ok
}

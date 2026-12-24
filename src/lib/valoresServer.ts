import { NextResponse } from 'next/server'
import { conferirCampos, descreverProblema } from './valoresPlausiveis'
import { hojeISO } from './utils'

/**
 * Última barreira: recusa datas e números impossíveis mesmo que a tela deixe passar.
 * Os valores apenas estranhos já foram confirmados pelo usuário na tela (lib/conferirValores).
 *   const recusa = recusarImpossiveis(body, request.url)
 *   if (recusa) return recusa
 */
export function recusarImpossiveis(body: unknown, url: string): NextResponse | null {
  const ruins = conferirCampos(body, url, hojeISO()).filter(p => p.nivel === 'impossivel')
  if (!ruins.length) return null
  return NextResponse.json({ error: `Corrija antes de salvar. ${ruins.map(descreverProblema).join('; ')}` }, { status: 400 })
}

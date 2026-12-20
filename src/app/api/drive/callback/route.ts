import { NextRequest } from 'next/server'

// Volta do Google. Rota pública: o cookie de login é SameSite=strict e não vem em navegação
// iniciada por outro site. Esta página só leva o navegador para a tela de Configurações
// (agora partindo do próprio Ecdise, com o cookie), que conclui a conexão.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const destino = new URLSearchParams({ aba: 'arquivos' })
  if (q.get('code')) {
    destino.set('code', q.get('code')!)
    destino.set('state', q.get('state') || '')
  } else {
    destino.set('cancelado', '1')
  }
  // URLSearchParams já codifica aspas e < >; resta escapar o &
  const url = `/configuracoes?${destino}`.replace(/&/g, '&amp;')
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${url}"><title>Ecdise</title><p>Concluindo a conexão… <a href="${url}">Continuar</a></p></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } },
  )
}

// Envio de arquivo pelo navegador — único ponto que fala com /api/upload.
// Lança Error com mensagem pronta para mostrar ao usuário.

export type ArquivoEnviado = { url: string; nome: string; tamanho: number; documentoId?: string }

type Dados = { projetoId?: string; clienteId?: string; tipo?: string; categoria?: string; entidadeId?: string }

const TENTATIVAS = 3

export async function enviarArquivo(arquivo: File, dados: Dados = {}): Promise<ArquivoEnviado> {
  const inicio = await fetch('/api/upload/iniciar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...dados, nome: arquivo.name, mime: arquivo.type, tamanho: arquivo.size }),
  })
  const envio = await inicio.json().catch(() => ({}))
  if (!inicio.ok) throw new Error(envio.error || 'Erro ao enviar arquivo')
  return envio.modo === 'drive' ? enviarEmPartes(arquivo, envio) : enviarSimples(arquivo, dados)
}

// Google Drive: em partes, para passar do limite de tamanho da hospedagem.
// Se a rede cair, pergunta ao Google até onde chegou e continua dali.
async function enviarEmPartes(arquivo: File, envio: { token: string; parte: number }): Promise<ArquivoEnviado> {
  let posicao = 0
  let falhas = 0
  let consultar = false
  while (true) {
    let res: Response | null = null
    try {
      res = await fetch('/api/upload/parte', {
        method: 'POST',
        headers: { 'x-envio': envio.token, 'x-inicio': String(posicao), 'Content-Type': 'application/octet-stream' },
        body: consultar ? null : arquivo.slice(posicao, posicao + envio.parte),
      })
    } catch { /* rede caiu: tenta de novo abaixo */ }
    const corpo = res ? await res.json().catch(() => ({})) : {}

    if (res?.ok && corpo.url) return corpo
    if (res?.ok && corpo.recebido > posicao) {
      posicao = corpo.recebido
      falhas = 0
      consultar = false
      continue
    }
    if (res?.ok && consultar) { consultar = false; continue } // nada novo chegou: reenvia a parte

    // Só vale insistir em falha passageira
    const passageira = !res || res.ok || [500, 502, 504].includes(res.status)
    if (!passageira || ++falhas >= TENTATIVAS) {
      throw new Error(corpo.error || 'A conexão caiu durante o envio. Tente novamente.')
    }
    consultar = true
    await new Promise(r => setTimeout(r, 1000 * falhas))
  }
}

// Sem Drive conectado (uso local)
async function enviarSimples(arquivo: File, dados: Dados): Promise<ArquivoEnviado> {
  const fd = new FormData()
  fd.append('arquivo', arquivo)
  for (const [campo, valor] of Object.entries(dados)) if (valor) fd.append(campo, valor)

  const res = await fetch('/api/upload', { method: 'POST', body: fd })
  // Acima do limite, quem responde é a hospedagem (sem JSON)
  if (res.status === 413) throw new Error('Arquivo grande demais para envio enquanto o Google Drive não estiver conectado.')
  const corpo = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(corpo.error || 'Erro ao enviar arquivo')
  return corpo
}

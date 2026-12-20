// Envio de arquivo pelo navegador — único ponto que fala com /api/upload.
// Lança Error com mensagem pronta para mostrar ao usuário.

export type ArquivoEnviado = { url: string; nome: string; tamanho: number; documentoId?: string }

export async function enviarArquivo(
  arquivo: File,
  dados: { projetoId?: string; tipo?: string; categoria?: string; entidadeId?: string } = {},
): Promise<ArquivoEnviado> {
  const fd = new FormData()
  fd.append('arquivo', arquivo)
  for (const [campo, valor] of Object.entries(dados)) if (valor) fd.append(campo, valor)

  const res = await fetch('/api/upload', { method: 'POST', body: fd })
  // Acima do limite, quem responde é a hospedagem (sem JSON)
  if (res.status === 413) throw new Error('Arquivo grande demais para envio (limite de cerca de 4 MB). Reduza ou divida o arquivo.')
  const corpo = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(corpo.error || 'Erro ao enviar arquivo')
  return corpo
}

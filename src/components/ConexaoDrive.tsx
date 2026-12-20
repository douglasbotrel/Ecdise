'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, ExternalLink, HardDrive, Loader2 } from 'lucide-react'
import { formatDate } from '@/lib/utils'

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`

// Aba "Arquivos" das Configurações: conecta o Google Drive da empresa
export function ConexaoDrive() {
  const [dados, setDados] = useState<any>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const res = await fetch('/api/drive')
      const d = await res.json()
      if (res.ok) setDados(d)
      else setErro(d.error || 'Erro ao consultar o Google Drive')
    } catch { setErro('Erro ao consultar o Google Drive') }
  }, [])

  useEffect(() => {
    // Volta do Google (/api/drive/callback): conclui a conexão e limpa o código do endereço
    const q = new URLSearchParams(window.location.search)
    const code = q.get('code')
    if (code || q.get('cancelado')) window.history.replaceState(null, '', '/configuracoes')
    if (q.get('cancelado')) toast.error('A autorização foi cancelada no Google.')
    if (!code) { carregar(); return }
    setOcupado(true)
    fetch('/api/drive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, state: q.get('state') }),
    }).then(async r => {
      const d = await r.json().catch(() => ({}))
      if (r.ok) toast.success(`Google Drive conectado: ${d.conta}`)
      else toast.error(d.error || 'Erro ao conectar', { duration: 12000 })
    }).catch(() => toast.error('Erro ao conectar')).finally(() => { setOcupado(false); carregar() })
  }, [carregar])

  async function conectar() {
    setOcupado(true)
    try {
      const res = await fetch('/api/drive', { method: 'POST' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(d.error || 'Erro ao conectar'); setOcupado(false); return }
      window.location.href = d.url
    } catch { toast.error('Erro ao conectar'); setOcupado(false) }
  }

  if (erro) return <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-6">{erro}</p>
  if (!dados) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-300" /></div>

  const conectado = !!dados.conta
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-6 max-w-2xl space-y-4">
      <div className="flex items-start gap-3">
        <HardDrive className="w-5 h-5 text-green-600 mt-0.5" />
        <div>
          <h2 className="font-semibold text-gray-900">Google Drive</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Os arquivos do sistema ficam na pasta <strong>Ecdise</strong> da conta conectada, separados por cliente e projeto.
          </p>
        </div>
      </div>

      {conectado && (
        <div className={`rounded-xl border p-4 text-sm ${dados.erro ? 'bg-red-50 border-red-200 text-red-800' : 'bg-green-50 border-green-200 text-green-900'}`}>
          <p className="font-medium flex items-center gap-2">
            {dados.erro ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            {dados.erro ? dados.erro : `Conectado: ${dados.conta}`}
          </p>
          <p className="mt-1 opacity-80">
            {dados.erro ? `Conta: ${dados.conta}` : `Desde ${formatDate(dados.conectadoEm)}`}
            {!dados.erro && dados.usado !== undefined && ` · ${gb(dados.usado)} usados${dados.limite ? ` de ${gb(dados.limite)}` : ''}`}
          </p>
        </div>
      )}

      {!dados.configurado ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-4">
          Falta o cadastro no Google Cloud. Siga o guia <strong>docs/google-drive.md</strong> e depois volte aqui para conectar.
        </p>
      ) : (
        <div className="flex items-center gap-3 flex-wrap">
          <button onClick={conectar} disabled={ocupado}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white rounded-xl text-sm font-semibold">
            {ocupado && <Loader2 className="w-4 h-4 animate-spin" />}
            {conectado ? 'Reconectar' : 'Conectar Google Drive'}
          </button>
          {dados.pastaUrl && (
            <a href={dados.pastaUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm text-green-700 hover:underline">
              Abrir a pasta no Drive <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
      <p className="text-xs text-gray-500">
        O Ecdise só enxerga os arquivos que ele mesmo cria; o restante do seu Drive continua privado.
        A equipe abre os documentos por aqui, sem precisar de acesso à pasta.
      </p>
    </div>
  )
}

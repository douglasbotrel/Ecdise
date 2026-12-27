'use client'

import { useEffect, useState } from 'react'
import { formatDateTime } from '@/lib/utils'

// Erros registrados pelo sistema: a equipe informa o código que apareceu na tela, o ADM procura aqui.
export function ErrosSistema() {
  const [codigo, setCodigo] = useState('')
  const [erros, setErros] = useState<any[] | null>(null)
  const [falha, setFalha] = useState('')

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/erros?codigo=${encodeURIComponent(codigo.trim())}`)
        const d = await res.json()
        setFalha(res.ok ? '' : d.error || 'Erro ao carregar')
        setErros(d.erros || [])
      } catch { setFalha('Sem conexão. Tente novamente.') }
    }, 300)
    return () => clearTimeout(t)
  }, [codigo])

  return (
    <div className="space-y-4">
      <input value={codigo} onChange={e => setCodigo(e.target.value)} aria-label="Buscar pelo código do erro" placeholder="Buscar pelo código. Ex: E-1A2B3C4D" className="input-field sm:max-w-sm" />
      <div className="divide-y divide-gray-50 rounded-2xl border border-gray-100 bg-white">
        {falha && <p role="alert" className="p-6 text-center text-sm text-red-600">{falha}</p>}
        {!falha && erros?.length === 0 && <p className="p-10 text-center text-sm text-gray-500">{codigo ? 'Nenhum erro com este código.' : 'Nenhum erro registrado.'}</p>}
        {erros?.map(e => (
          <div key={e.id} className="px-5 py-3">
            <p className="text-sm font-medium text-gray-900"><code className="font-mono">{e.codigo}</code> · {e.contexto}</p>
            <p className="text-xs text-gray-500">{formatDateTime(e.criadoEm)}{e.usuario && ` · ${e.usuario}`}{e.tipo && ` · ${e.tipo}`}</p>
            <p className="mt-1 break-words text-sm text-gray-700">{e.mensagem}</p>
            {e.onde && <p className="mt-0.5 break-all font-mono text-xs text-gray-400">{e.onde}</p>}
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-500">Mostra os 100 mais recentes. Senhas, documentos, e-mails e telefones são apagados antes de guardar.</p>
    </div>
  )
}

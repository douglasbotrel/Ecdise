'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, X } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { infoCategoria } from '@/lib/categoriasArquivo'

// O que pedir ao cliente e quais arquivos da ação vão junto
export function ModalSolicitarCliente({ acao, docs, admin, onFechar, onSolicitado }: {
  acao: any; docs: any[]; admin: boolean; onFechar: () => void; onSolicitado: (chave: string) => Promise<void>
}) {
  useLockBodyScroll(true)
  const taxas = docs.filter(d => d.categoria === 'TAXA')
  // Já pedido antes: repete a escolha. Senão, sugere as taxas.
  const jaEscolhidos = docs.filter(d => d.enviarCliente)
  const [pedido, setPedido] = useState<string>(acao.pedidoCliente || (taxas.length ? 'Pagamento das taxas' : acao.descricao))
  const [ids, setIds] = useState<Set<string>>(() => new Set((jaEscolhidos.length ? jaEscolhidos : taxas).map(d => d.id)))
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !salvando) onFechar() }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [salvando, onFechar])

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    try {
      const res = await fetch('/api/acoes/solicitar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: acao.id, pedido, documentoIds: Array.from(ids) }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(d.error || 'Não foi possível salvar'); setSalvando(false); return }
      await onSolicitado(d.chave)
    } catch { toast.error('Sem conexão. Tente novamente.'); setSalvando(false) }
  }

  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={salvar} role="dialog" aria-modal="true" aria-labelledby="solicitar-titulo" className="modal-panel w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h2 id="solicitar-titulo" className="font-bold text-gray-900">Solicitar ao cliente</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 p-5">
          <div>
            <label htmlFor="sc-pedido" className="mb-1 block text-sm font-medium text-gray-700">O que o cliente precisa fazer *</label>
            <input id="sc-pedido" required autoFocus maxLength={300} value={pedido} onChange={e => setPedido(e.target.value)} className="input-field text-sm" />
            <p className="mt-1 text-xs text-gray-500">Este texto vai na mensagem.</p>
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-gray-700">Arquivos para enviar junto</legend>
            {docs.length === 0 ? <p className="text-sm text-gray-500">Nenhum arquivo nesta ação. Para mandar a taxa, feche e use “Anexar arquivo” antes.</p>
              : docs.map(d => (
                <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-800 hover:bg-gray-50">
                  <input type="checkbox" checked={ids.has(d.id)} className="h-4 w-4 accent-green-600"
                    onChange={() => setIds(s => { const n = new Set(s); if (!n.delete(d.id)) n.add(d.id); return n })} />
                  <span className="min-w-0 truncate">{d.nome} <span className="text-xs text-gray-500">· {infoCategoria(d.categoria).label}</span></span>
                </label>
              ))}
          </fieldset>
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-4">
          <button type="button" onClick={onFechar} disabled={salvando} className="rounded-xl px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancelar</button>
          <button type="submit" disabled={salvando} className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />} {admin ? 'Continuar para a mensagem' : 'Avisar o Administrador'}
          </button>
        </div>
      </form>
    </div>
  )
}

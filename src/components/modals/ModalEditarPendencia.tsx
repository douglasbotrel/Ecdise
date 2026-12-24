'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2, X } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { toInputDate } from '@/lib/utils'

// Correção de número, data e prazo de uma pendência. Só o ADMIN (o servidor também confere).
export function ModalEditarPendencia({ pendencia, onClose, onSalvo }: { pendencia: any; onClose: () => void; onSalvo: () => void }) {
  useLockBodyScroll(true)
  const [salvando, setSalvando] = useState(false)
  const [form, setForm] = useState<Record<string, string>>({
    numeroPedido: pendencia.numeroPedido || '',
    data: toInputDate(pendencia.data),
    prazoResposta: toInputDate(pendencia.prazoResposta),
  })

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!form.numeroPedido.trim() || !form.data || !form.prazoResposta) {
      toast.error('Preencha número do pedido, data e prazo de resposta')
      return
    }
    setSalvando(true)
    try {
      const res = await fetch('/api/pendencias', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pendencia.id, ...form, numeroPedido: form.numeroPedido.trim() }),
      })
      if (!res.ok) {
        toast.error((await res.json().catch(() => ({}))).error || 'Erro ao salvar a pendência')
        return
      }
      toast.success('Pendência corrigida!')
      onSalvo()
    } catch { toast.error('Erro ao salvar a pendência') }
    finally { setSalvando(false) }
  }

  const campo = (nome: string, label: string, type: string) => (
    <div>
      <label htmlFor={`pend-${nome}`} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
      <input id={`pend-${nome}`} type={type} value={form[nome]} className="input-field"
        onChange={e => setForm(p => ({ ...p, [nome]: e.target.value }))} />
    </div>
  )

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <form onSubmit={salvar} className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="font-bold text-gray-900">Editar pendência</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {campo('numeroPedido', 'Número do pedido', 'text')}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {campo('data', 'Data', 'date')}
            {campo('prazoResposta', 'Prazo de resposta', 'date')}
          </div>
        </div>
        <div className="px-6 pb-5 flex gap-2">
          <button type="submit" disabled={salvando}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold">
            {salvando && <Loader2 className="w-4 h-4 animate-spin" />} Salvar
          </button>
          <button type="button" onClick={onClose} className="px-5 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-xl text-sm font-medium">
            Cancelar
          </button>
        </div>
      </form>
    </div>
  )
}

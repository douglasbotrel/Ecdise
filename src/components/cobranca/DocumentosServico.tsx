'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Loader2, Plus, Trash2 } from 'lucide-react'
import { CATEGORIAS_DO_CLIENTE } from '@/lib/categoriasArquivo'
import { lerExtras, type DocumentoExtra } from '@/lib/cobranca'

// Documentos que este serviço pede ao cliente, além da lista mínima.
export function DocumentosServico({ servico, onSalvo }: { servico: any; onSalvo: () => void }) {
  const [itens, setItens] = useState<DocumentoExtra[]>(() => lerExtras(servico.documentosRequeridos))
  const [salvando, setSalvando] = useState(false)
  const mudar = (n: number, p: Partial<DocumentoExtra>) => setItens(l => l.map((x, i) => (i === n ? { ...x, ...p } : x)))
  const campo = 'px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 min-w-0'

  async function salvar() {
    setSalvando(true)
    try {
      const limpos = lerExtras(itens)
      const res = await fetch('/api/pre-cadastros', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'servico', id: servico.id, documentosRequeridos: limpos.length ? JSON.stringify(limpos) : null }),
      })
      if (!res.ok) { toast.error((await res.json().catch(() => ({}))).error || 'Erro ao salvar documentos'); return }
      toast.success('Documentos salvos!')
      setItens(limpos)
      onSalvo()
    } catch { toast.error('Erro ao salvar documentos') }
    finally { setSalvando(false) }
  }

  return (
    <div className="space-y-3 border-t border-blue-100 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-gray-800">Documentos do cliente para este serviço</p>
          <p className="mt-0.5 text-xs text-gray-500">Além da lista mínima. Entram na cobrança quando o serviço é contratado.</p>
        </div>
        <div className="flex flex-shrink-0 gap-2">
          <button onClick={() => setItens(l => [...l, { titulo: '', instrucao: '', categoria: '', validadeDias: null }])}
            className="flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"><Plus className="h-3 w-3" /> Adicionar</button>
          <button onClick={salvar} disabled={salvando} className="flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50">
            {salvando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Salvar</button>
        </div>
      </div>
      {itens.map((d, n) => (
        <div key={n} className="grid items-center gap-2 rounded-lg border border-gray-100 bg-white px-3 py-2 sm:grid-cols-[1.4fr_1.4fr_1fr_5rem_auto]">
          <input value={d.titulo} onChange={e => mudar(n, { titulo: e.target.value })} placeholder="Documento" aria-label="Documento" className={campo} />
          <input value={d.instrucao} onChange={e => mudar(n, { instrucao: e.target.value })} placeholder="Instrução (opcional)" aria-label="Instrução" className={campo} />
          <select value={d.categoria} onChange={e => mudar(n, { categoria: e.target.value })} aria-label="Tipo de arquivo que cumpre" title="Ao anexar um arquivo deste tipo, o item é resolvido sozinho" className={`${campo} bg-white`}>
            <option value="">Marcar à mão</option>
            {CATEGORIAS_DO_CLIENTE.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <input type="number" min={1} max={3650} value={d.validadeDias ?? ''} onChange={e => mudar(n, { validadeDias: e.target.value ? Number(e.target.value) : null })} placeholder="Dias" title="Validade em dias (opcional)" aria-label="Validade em dias" className={campo} />
          <button onClick={() => setItens(l => l.filter((_, i) => i !== n))} aria-label={`Tirar ${d.titulo || 'documento'}`} className="p-1 text-red-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ))}
    </div>
  )
}

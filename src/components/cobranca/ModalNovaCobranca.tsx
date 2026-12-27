'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, X } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { hojeISO } from '@/lib/utils'

type Processo = { id: string; codigo: string; imovelNome: string | null; tipoServico: string; cliente: { id: string; nome: string } }

// Pedido avulso, ligado a um processo. Só registra: a mensagem ainda passa pelo OK do ADM.
export function ModalNovaCobranca({ clienteId = '', projetoId = '', onFechar, onCriada }: {
  clienteId?: string; projetoId?: string; onFechar: () => void; onCriada: (item: { clienteId: string; chave: string }) => void
}) {
  useLockBodyScroll(true)
  const [processos, setProcessos] = useState<Processo[] | null>(null)
  const [erro, setErro] = useState('')
  const [form, setForm] = useState({ clienteId, projetoId, titulo: '', instrucao: '', prazo: '' })
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    fetch('/api/cobrancas/itens').then(async r => {
      const d = await r.json()
      if (!r.ok) { setErro(d.error || 'Erro ao carregar'); return }
      const lista: Processo[] = d.processos
      setProcessos(lista)
      setForm(f => {
        const cliente = f.clienteId || lista.find(p => p.id === f.projetoId)?.cliente.id || ''
        const doCliente = lista.filter(p => p.cliente.id === cliente)
        return { ...f, clienteId: cliente, projetoId: f.projetoId || (doCliente.length === 1 ? doCliente[0].id : '') }
      })
    }).catch(() => setErro('Sem conexão. Tente novamente.'))
  }, [])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !salvando) onFechar() }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [salvando, onFechar])

  const clientes = useMemo(() => Array.from(new Map((processos || []).map(p => [p.cliente.id, p.cliente.nome]))), [processos])
  const doCliente = (processos || []).filter(p => p.cliente.id === form.clienteId)

  function escolherCliente(id: string) {
    const dele = (processos || []).filter(p => p.cliente.id === id)
    setForm(f => ({ ...f, clienteId: id, projetoId: dele.length === 1 ? dele[0].id : '' }))
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    try {
      const res = await fetch('/api/cobrancas/itens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(d.error || 'Não foi possível salvar'); return }
      toast.success('Pedido adicionado à cobrança')
      onCriada(d.item)
    } catch { toast.error('Sem conexão. Tente novamente.') }
    finally { setSalvando(false) }
  }

  const rotulo = 'mb-1 block text-sm font-medium text-gray-700'
  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={salvar} role="dialog" aria-modal="true" aria-labelledby="nova-cobranca" className="modal-panel w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h2 id="nova-cobranca" className="font-bold text-gray-900">Nova cobrança</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        {erro ? <p role="alert" className="p-5 text-sm text-red-600">{erro}</p>
          : !processos ? <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-green-600" /></div>
          : processos.length === 0 ? <p className="p-5 text-sm text-gray-600">Nenhum projeto em operação ou acompanhamento no momento.</p>
          : (
            <>
              <div className="space-y-4 p-5">
                {!projetoId && (
                  <>
                    <div>
                      <label htmlFor="nc-cliente" className={rotulo}>Cliente *</label>
                      <select id="nc-cliente" required value={form.clienteId} onChange={e => escolherCliente(e.target.value)} className="input-field text-sm">
                        <option value="">Selecione</option>
                        {clientes.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="nc-processo" className={rotulo}>Processo *</label>
                      <select id="nc-processo" required disabled={!form.clienteId} value={form.projetoId} onChange={e => setForm(f => ({ ...f, projetoId: e.target.value }))} className="input-field text-sm">
                        <option value="">Selecione</option>
                        {doCliente.map(p => <option key={p.id} value={p.id}>{[p.codigo, p.imovelNome, p.tipoServico].filter(Boolean).join(' · ')}</option>)}
                      </select>
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="nc-titulo" className={rotulo}>O que precisa do cliente *</label>
                  <input id="nc-titulo" required autoFocus maxLength={300} value={form.titulo} onChange={e => setForm(f => ({ ...f, titulo: e.target.value }))} placeholder="Ex: foto da placa do poço" className="input-field text-sm" />
                  <p className="mt-1 text-xs text-gray-500">Este texto vai na mensagem.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="nc-instrucao" className={rotulo}>Orientação</label>
                    <input id="nc-instrucao" maxLength={300} value={form.instrucao} onChange={e => setForm(f => ({ ...f, instrucao: e.target.value }))} placeholder="Ex: assinada e datada" className="input-field text-sm" />
                  </div>
                  <div>
                    <label htmlFor="nc-prazo" className={rotulo}>Prazo</label>
                    <input id="nc-prazo" type="date" min={hojeISO()} value={form.prazo} onChange={e => setForm(f => ({ ...f, prazo: e.target.value }))} className="input-field text-sm" />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-4">
                <button type="button" onClick={onFechar} disabled={salvando} className="rounded-xl px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancelar</button>
                <button type="submit" disabled={salvando} className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                  {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Continuar
                </button>
              </div>
            </>
          )}
      </form>
    </div>
  )
}

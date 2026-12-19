'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { X, Loader2, Pencil, Plus } from 'lucide-react'
import { ehDataPura } from '@/lib/indicadores'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { TIPOS_PROCESSO, adivinharTipoProcesso, labelTipoProcesso } from '@/lib/processosTipos'

interface Props {
  projetoId: string
  /** Tarefa "Protocolo" que abriu o popup — reabrir a mesma tarefa edita o MESMO processo. */
  tarefaId?: string | null
  tarefaTitulo?: string | null
  /** Abre já editando este processo (usado na tela de Acompanhamento). */
  processoId?: string | null
  onClose: () => void
  /** Chamado depois de salvar. `primeiroProtocolo` = o projeto acabou de entrar em Acompanhamento. */
  onSaved: (info: { primeiroProtocolo: boolean }) => void
}

function hojeISO() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// Popup de protocolo: um projeto pode ter VÁRIOS processos no órgão (Outorga, LUAR...).
// Salvar nunca sobrescreve outro processo: ou cria um novo, ou edita o que o usuário escolheu.
export default function ProcessoOrgaoModal({ projetoId, tarefaId, tarefaTitulo, processoId, onClose, onSaved }: Props) {
  useLockBodyScroll(true)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [processos, setProcessos] = useState<any[]>([])
  const [projeto, setProjeto] = useState<{ codigo: string; emAcompanhamento: boolean } | null>(null)
  const [editandoId, setEditandoId] = useState<string>('novo')
  const [form, setForm] = useState({ tipo: adivinharTipoProcesso(tarefaTitulo) as string, codigoOrgao: '', data: hojeISO() })
  const [salvando, setSalvando] = useState(false)

  function preencher(p: any | null) {
    if (p) {
      setEditandoId(p.id)
      setForm({ tipo: p.tipo, codigoOrgao: p.codigoOrgao, data: ehDataPura(p.data) ? String(p.data).split('T')[0] : '' })
    } else {
      setEditandoId('novo')
      setForm({ tipo: adivinharTipoProcesso(tarefaTitulo), codigoOrgao: '', data: hojeISO() })
    }
  }

  useEffect(() => {
    let vivo = true
    fetch(`/api/processos?projetoId=${projetoId}`)
      .then(async r => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error([d.error || 'Erro ao carregar os processos do projeto', d.detalhe].filter(Boolean).join(' — '))
        return d
      })
      .then(d => {
        if (!vivo) return
        const lista: any[] = d.processos || []
        setProcessos(lista)
        setProjeto(d.projeto || null)
        // Esta tarefa já gerou um processo → abre ele para edição. Senão, começa um NOVO.
        const alvo = processoId
          ? lista.find(p => p.id === processoId)
          : tarefaId ? lista.find(p => p.tarefaId === tarefaId) : null
        preencher(alvo || null)
      })
      .catch((e: any) => vivo && setErro(e?.message || 'Erro ao carregar os protocolos'))
      .finally(() => vivo && setCarregando(false))
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetoId, tarefaId, processoId])

  const editando = useMemo(() => processos.find(p => p.id === editandoId) || null, [processos, editandoId])

  async function salvar() {
    if (!form.codigoOrgao.trim() || !form.data) {
      toast.error('Informe a data e o código do processo no órgão')
      return
    }
    setSalvando(true)
    try {
      const url = editando ? `/api/processos/${editando.id}` : '/api/processos'
      const res = await fetch(url, {
        method: editando ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editando ? {} : { projetoId }),
          tipo: form.tipo,
          codigoOrgao: form.codigoOrgao.trim(),
          data: form.data,
          ...(tarefaId ? { tarefaId } : {}),
        }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        toast.error([d.error || 'Erro ao salvar o processo', d.detalhe].filter(Boolean).join(' — '), { duration: 15000 })
        return
      }

      // Primeiro protocolo do projeto: mesmo comportamento de antes (Operacional concluído + Acompanhamento)
      const primeiro = !projeto?.emAcompanhamento
      if (primeiro) {
        const r2 = await fetch(`/api/projetos/${projetoId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ statusOperacional: 'CONCLUIDO', emAcompanhamento: true }),
        })
        if (!r2.ok) {
          const d = await r2.json().catch(() => ({}))
          toast.error(d.error || 'Processo salvo, mas não foi possível mover o projeto para Acompanhamento')
        }
      }
      toast.success(editando ? 'Processo atualizado!' : 'Processo registrado!')
      onSaved({ primeiroProtocolo: primeiro })
    } catch {
      toast.error('Erro ao salvar o processo')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md modal-panel" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 sticky top-0 bg-white z-10">
          <div>
            <h2 className="font-bold text-gray-900">📋 Protocolo do Processo</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {projeto ? `Projeto ${projeto.codigo} · ` : ''}um projeto pode ter vários processos (Outorga, LUAR...)
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {carregando ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-green-600" /></div>
        ) : erro ? (
          // Sem a lista não dá para saber se já há protocolo: salvar às cegas poderia duplicar
          <p className="mx-5 my-4 text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 break-words">{erro}</p>
        ) : (
          <div className="px-5 py-4 space-y-4">
            {processos.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-1.5">Processos já registrados neste projeto</p>
                <div className="space-y-1.5">
                  {processos.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => preencher(p)}
                      className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 rounded-xl border text-sm transition-colors ${
                        editandoId === p.id ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block font-mono text-gray-900 truncate">{p.codigoOrgao}</span>
                        <span className="block text-xs text-gray-500">
                          {labelTipoProcesso(p.tipo)} · {ehDataPura(p.data) ? new Date(p.data).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'data não informada'}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 text-xs text-green-700 font-medium flex-shrink-0">
                        <Pencil className="w-3 h-3" /> Editar
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => preencher(null)}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
                      editandoId === 'novo' ? 'border-green-500 bg-green-50 text-green-800' : 'border-dashed border-gray-300 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <Plus className="w-4 h-4" /> Registrar outro processo
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <p className="text-sm font-semibold text-gray-800">
                {editando ? `Editando o processo ${editando.codigoOrgao}` : 'Novo processo'}
              </p>
              {editandoId === 'novo' && processos.length > 0 && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  Este projeto já tem {processos.length} processo{processos.length > 1 ? 's' : ''}. Salvar aqui cria
                  <strong> mais um</strong> — não altera os existentes. Para corrigir um deles, toque em “Editar” acima.
                </p>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Tipo do processo</label>
                <select
                  value={form.tipo}
                  onChange={e => setForm(f => ({ ...f, tipo: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                >
                  {TIPOS_PROCESSO.map(t => <option key={t.valor} value={t.valor}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Data do protocolo</label>
                <input
                  type="date"
                  value={form.data}
                  max={hojeISO()}
                  onChange={e => setForm(f => ({ ...f, data: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Código do processo no órgão</label>
                <input
                  type="text"
                  value={form.codigoOrgao}
                  onChange={e => setForm(f => ({ ...f, codigoOrgao: e.target.value }))}
                  placeholder="Ex: 25100019207/2025"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>
              {!projeto?.emAcompanhamento && (
                <p className="text-xs text-green-700 bg-green-50 rounded-lg px-3 py-2">
                  ✅ Após salvar, este projeto passará a aparecer em <strong>Acompanhamento de Processos</strong>.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="px-5 pb-5 flex gap-2 sticky bottom-0 bg-white pt-2">
          <button
            onClick={salvar}
            disabled={salvando || carregando || !!erro}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors"
          >
            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : '💾'}
            {editando ? 'Salvar alterações' : projeto?.emAcompanhamento ? 'Registrar processo' : 'Salvar e Acompanhar'}
          </button>
          <button onClick={onClose} className="px-5 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-xl text-sm font-medium">
            {tarefaId ? 'Pular' : 'Cancelar'}
          </button>
        </div>
      </div>
    </div>
  )
}

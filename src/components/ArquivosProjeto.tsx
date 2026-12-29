'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { FileText, Loader2, Paperclip, Trash2, Upload, X } from 'lucide-react'
import { enviarArquivo } from '@/lib/enviarArquivo'
import { CATEGORIAS_DO_CLIENTE, CATEGORIAS_OPERACIONAL, infoCategoria } from '@/lib/categoriasArquivo'
import { confirmar } from '@/components/ui/dialogo'
import { formatDate } from '@/lib/utils'

// Mesma regra da rota de exclusão: quem enviou, ou supervisor para cima
export const PODE_EXCLUIR_QUALQUER = ['SUPERVISOR', 'GESTOR_CAMPO', 'GESTOR_OPERACIONAL', 'GESTOR_ADMINISTRATIVO', 'GESTOR_GERAL', 'ADMIN']

interface Props {
  projeto: { id: string; documentos?: any[]; tarefas?: any[]; pendencias?: any[] }
  onAtualizar: () => void
  tarefaId?: string | null                 // mostra só os arquivos desta tarefa e anexa a ela
  onTarefaChange?: (id: string | null) => void
  titulo?: string
  categoriaInicial?: string
}

// Arquivos do processo: taxas, documentos emitidos, ofícios, respostas de pendência.
// Ficam na pasta Operacional do projeto no Drive (a licença vai para Licenças)
// e aparecem para quem trabalha no projeto, para dar sequência.
export function ArquivosProjeto({ projeto, onAtualizar, tarefaId = null, onTarefaChange, titulo = 'Arquivos do processo', categoriaInicial = 'TAXA' }: Props) {
  const [categoria, setCategoria] = useState(categoriaInicial)
  const [tarefaLocal, setTarefaLocal] = useState<string | null>(tarefaId)
  const [enviando, setEnviando] = useState<string | null>(null)
  const [usuario, setUsuario] = useState<{ id: string; role: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setTarefaLocal(tarefaId) }, [tarefaId])
  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => setUsuario(d.usuario || null)).catch(() => {})
  }, [])

  const tarefas = (projeto.tarefas || []).filter((t: any) => t.status !== 'CANCELADA')
  const nomeTarefa = (id: string | null) => tarefas.find((t: any) => t.id === id)?.titulo || (projeto.tarefas || []).find((t: any) => t.id === id)?.titulo
  const docs = (projeto.documentos || []).filter((d: any) => !tarefaId || d.tarefaId === tarefaId)

  const pedidoDaAcao = (acaoId: string) => (projeto.pendencias || []).find((p: any) => p.acoes?.some((a: any) => a.id === acaoId))?.numeroPedido

  function escolherTarefa(id: string | null) {
    setTarefaLocal(id)
    onTarefaChange?.(id)
  }

  async function enviar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files || [])
    if (!arquivos.length) return
    let enviados = 0
    try {
      for (const arquivo of arquivos) {
        setEnviando(arquivo.name)
        try {
          await enviarArquivo(arquivo, tarefaLocal
            ? { projetoId: projeto.id, tipo: 'tarefa', entidadeId: tarefaLocal, categoria }
            : { projetoId: projeto.id, tipo: CATEGORIAS_DO_CLIENTE.some(c => c.value === categoria) ? 'documento' : 'operacional', categoria })
          enviados++
        } catch (err: any) {
          toast.error(`"${arquivo.name}": ${err?.message || 'erro ao enviar'}`)
        }
      }
      if (enviados) toast.success(enviados === 1 ? 'Arquivo enviado' : `${enviados} arquivos enviados`)
    } finally {
      setEnviando(null)
      if (inputRef.current) inputRef.current.value = ''
      if (enviados) onAtualizar()
    }
  }

  async function excluir(doc: any) {
    if (!(await confirmar({ titulo: `Excluir "${doc.nome}"?`, mensagem: 'O arquivo vai para a lixeira do Google Drive.', textoConfirmar: 'Excluir', perigo: true }))) return
    const res = await fetch(`/api/documentos/${doc.id}`, { method: 'DELETE' })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(d.error || 'Erro ao excluir'); return }
    toast.success('Arquivo excluído')
    onAtualizar()
  }

  const podeExcluir = (doc: any) => !!usuario && (doc.uploadadoPor === usuario.id || PODE_EXCLUIR_QUALQUER.includes(usuario.role))

  // Agrupa na ordem das categorias do processo; as demais (documentos do comercial) no fim
  const ordem = CATEGORIAS_OPERACIONAL.map(c => c.value)
  const grupos = new Map<string, any[]>()
  for (const d of docs) {
    const cat = d.categoria || 'OUTROS'
    grupos.set(cat, [...(grupos.get(cat) || []), d])
  }
  const categoriasComArquivo = Array.from(grupos.keys()).sort((a, b) => {
    const ia = ordem.indexOf(a), ib = ordem.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
  })

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="font-semibold text-gray-900 flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-gray-400" /> {titulo}
        </h3>
        {tarefaId && (
          <button type="button" onClick={() => escolherTarefa(null)}
            className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 bg-gray-50 hover:bg-gray-100 px-2.5 py-1 rounded-lg">
            Só da tarefa “{nomeTarefa(tarefaId) || '—'}” <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Envio */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 p-3 bg-gray-50 rounded-xl mb-4">
        <label className="text-xs text-gray-500">
          Tipo de arquivo
          <select value={categoria} onChange={e => setCategoria(e.target.value)}
            className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500">
            <optgroup label="Do processo">
              {CATEGORIAS_OPERACIONAL.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </optgroup>
            <optgroup label="Recebidos do cliente">
              {CATEGORIAS_DO_CLIENTE.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </optgroup>
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Tarefa (opcional)
          <select value={tarefaLocal || ''} onChange={e => escolherTarefa(e.target.value || null)}
            className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500">
            <option value="">Do projeto, sem tarefa</option>
            {tarefas.map((t: any) => <option key={t.id} value={t.id}>{t.titulo}</option>)}
          </select>
        </label>
        <div className="flex items-end">
          <button type="button" disabled={!!enviando} onClick={() => inputRef.current?.click()}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {enviando ? 'Enviando…' : 'Enviar arquivos'}
          </button>
          <input ref={inputRef} type="file" multiple className="hidden" onChange={enviar}
            accept=".pdf,.kml,.kmz,.jpg,.jpeg,.png,.tif,.tiff,.zip,.xlsx,.xls,.xml,.docx,.doc" />
        </div>
        {enviando && <p className="sm:col-span-3 text-xs text-gray-500 truncate">Enviando “{enviando}”…</p>}
      </div>

      {/* Lista */}
      {docs.length === 0 ? (
        <div className="text-center py-6 text-gray-400">
          <FileText className="w-10 h-10 mx-auto mb-2 opacity-40" />
          <p className="text-sm">{tarefaId ? 'Nenhum arquivo nesta tarefa' : 'Nenhum arquivo enviado'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {categoriasComArquivo.map(cat => {
            const info = infoCategoria(cat)
            return (
              <div key={cat}>
                <p className="mb-1"><span className={`text-xs font-medium px-2 py-0.5 rounded-full ${info.cor}`}>{info.label}</span></p>
                <div className="divide-y divide-gray-50">
                  {grupos.get(cat)!.map((doc: any) => (
                    <div key={doc.id} className="flex items-center gap-3 py-2.5">
                      <FileText className="w-5 h-5 text-gray-400 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{doc.nome}</p>
                        <p className="text-xs text-gray-400 truncate">
                          {doc.usuario?.nome || '—'} · {formatDate(doc.criadoEm)}
                          {doc.tarefaId && !tarefaId && nomeTarefa(doc.tarefaId) && ` · Tarefa: ${nomeTarefa(doc.tarefaId)}`}
                          {doc.acaoPendenciaId && ` · Pendência: pedido ${pedidoDaAcao(doc.acaoPendenciaId) || '—'}`}
                        </p>
                      </div>
                      <a href={doc.url} target="_blank" rel="noopener noreferrer"
                        className="text-xs text-green-600 hover:text-green-700 font-medium flex-shrink-0">Abrir</a>
                      {podeExcluir(doc) && (
                        <button type="button" onClick={() => excluir(doc)} aria-label={`Excluir ${doc.nome}`}
                          className="p-1 text-gray-300 hover:text-red-600 flex-shrink-0">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

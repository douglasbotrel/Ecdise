'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { FileText, Loader2, MessageCircle, Paperclip, Trash2 } from 'lucide-react'
import { PODE_EXCLUIR_QUALQUER } from '@/components/ArquivosProjeto'
import { ModalCobrar } from '@/components/cobranca/ModalCobrar'
import { ModalSolicitarCliente } from '@/components/cobranca/ModalSolicitarCliente'
import { confirmar } from '@/components/ui/dialogo'
import { CATEGORIAS_OPERACIONAL, infoCategoria } from '@/lib/categoriasArquivo'
import { enviarArquivo } from '@/lib/enviarArquivo'

// Arquivos de uma ação da pendência (ex: a taxa a pagar) e o pedido ao cliente
export function ArquivosAcao({ projetoId, acao, docs, somenteLeitura, usuario, onAtualizar }: {
  projetoId: string; acao: any; docs: any[]; somenteLeitura: boolean
  usuario: { id: string; role: string } | null; onAtualizar: () => Promise<void> | void
}) {
  const [categoria, setCategoria] = useState('TAXA')
  const [enviando, setEnviando] = useState(false)
  const [solicitando, setSolicitando] = useState(false)
  const [cobranca, setCobranca] = useState<any | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  async function enviar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files || [])
    e.target.value = ''
    if (!arquivos.length) return
    setEnviando(true)
    let enviados = 0
    for (const arquivo of arquivos) {
      try {
        await enviarArquivo(arquivo, { projetoId, tipo: 'pendencia', entidadeId: acao.id, categoria })
        enviados++
      } catch (err: any) { toast.error(`"${arquivo.name}": ${err?.message || 'erro ao enviar'}`) }
    }
    if (enviados) {
      toast.success(enviados === 1 ? 'Arquivo anexado à pendência' : `${enviados} arquivos anexados à pendência`)
      await onAtualizar()
    }
    setEnviando(false)
  }

  async function excluir(doc: any) {
    if (!(await confirmar({ titulo: `Excluir "${doc.nome}"?`, mensagem: 'O arquivo vai para a lixeira do Google Drive.', textoConfirmar: 'Excluir', perigo: true }))) return
    try {
      const res = await fetch(`/api/documentos/${doc.id}`, { method: 'DELETE' })
      if (!res.ok) { toast.error((await res.json().catch(() => ({}))).error || 'Erro ao excluir'); return }
      toast.success('Arquivo excluído')
      await onAtualizar()
    } catch { toast.error('Sem conexão. Tente novamente.') }
  }

  // Pedido gravado. O ADM já segue para a mensagem; os demais deixam o aviso para ele.
  async function solicitado(chave: string) {
    setSolicitando(false)
    if (usuario?.role !== 'ADMIN') {
      toast.success('Pedido registrado. O Administrador recebe o aviso para enviar ao cliente.')
      await onAtualizar()
      return
    }
    try {
      const res = await fetch(`/api/cobrancas/projeto/${projetoId}`)
      const d = await res.json()
      if (!res.ok) toast.error(d.error || 'Pedido salvo, mas a mensagem não abriu. Use “Cobranças do cliente”, abaixo.')
      else if (!d.cobravel) toast.info('Pedido salvo, mas este projeto não está em fase de cobrança (Operacional ou Acompanhamento, sem licença emitida).')
      else if (!d.cliente.whatsapp) toast.info('Pedido salvo. Cadastre o WhatsApp do cliente para enviar a mensagem.')
      else if (d.cliente.itens.some((i: any) => i.chave === chave)) setCobranca({ ...d, chave })
    } catch { toast.error('Pedido salvo, mas a mensagem não abriu. Use “Cobranças do cliente”, abaixo.') }
    await onAtualizar()
  }

  const podeExcluir = (d: any) => !somenteLeitura && !!usuario && (d.uploadadoPor === usuario.id || PODE_EXCLUIR_QUALQUER.includes(usuario.role))
  if (somenteLeitura && docs.length === 0) return null

  return (
    <div className="mt-1.5 space-y-1.5">
      {docs.map(d => {
        const info = infoCategoria(d.categoria)
        return (
          <div key={d.id} className="flex items-center gap-2 rounded-lg bg-gray-50 px-2.5 py-1.5 text-xs">
            <FileText className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-medium text-gray-800 hover:text-green-700 hover:underline">{d.nome}</a>
            <span className={`flex-shrink-0 rounded-full px-2 py-0.5 font-medium ${info.cor}`}>{info.label}</span>
            {d.enviarCliente && <span className="flex-shrink-0 text-blue-700">Vai para o cliente</span>}
            {podeExcluir(d) && (
              <button type="button" onClick={() => excluir(d)} aria-label={`Excluir ${d.nome}`} className="ml-auto flex-shrink-0 p-0.5 text-gray-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
            )}
          </div>
        )
      })}

      {!somenteLeitura && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select aria-label="Tipo do arquivo" value={categoria} onChange={e => setCategoria(e.target.value)} disabled={enviando}
            className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-gray-600 focus:outline-none focus:ring-2 focus:ring-green-500">
            {CATEGORIAS_OPERACIONAL.filter(c => c.value !== 'LICENCA').map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <button type="button" disabled={enviando} onClick={() => inputRef.current?.click()}
            className="flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />} {enviando ? 'Enviando…' : 'Anexar arquivo'}
          </button>
          <input ref={inputRef} type="file" multiple className="hidden" aria-label="Arquivos da ação" onChange={enviar}
            accept=".pdf,.kml,.kmz,.jpg,.jpeg,.png,.tif,.tiff,.zip,.xlsx,.xls,.xml,.docx,.doc" />
          {!acao.concluida && (
            <button type="button" disabled={enviando} onClick={() => setSolicitando(true)}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-green-700 hover:bg-green-50 disabled:opacity-50">
              <MessageCircle className="h-3.5 w-3.5" /> Solicitar ao cliente
            </button>
          )}
        </div>
      )}

      {solicitando && <ModalSolicitarCliente acao={acao} docs={docs} admin={usuario?.role === 'ADMIN'} onFechar={() => setSolicitando(false)} onSolicitado={solicitado} />}
      {cobranca && (
        <ModalCobrar cliente={cobranca.cliente} somente={[cobranca.chave]} config={cobranca.config} remetente={cobranca.remetente}
          onFechar={() => setCobranca(null)} onEnviada={() => { setCobranca(null); onAtualizar() }} />
      )}
    </div>
  )
}

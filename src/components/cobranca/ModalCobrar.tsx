'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Copy, Download, Loader2, MessageCircle, Paperclip, X } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { montarMensagem, prazoDaMensagem, type ConfigCobranca } from '@/lib/cobranca'
import { linkWhatsapp, mascararWhatsapp } from '@/lib/whatsapp'
import { formatDate, hojeISO } from '@/lib/utils'

const LINK_LONGO = 4000 // acima disso alguns aparelhos cortam o texto

// Confere, dá o OK e abre o WhatsApp com o texto pronto. O registro só acontece depois do "Enviei".
export function ModalCobrar({ cliente: c, somente, config, remetente, onFechar, onEnviada }: {
  cliente: any; somente?: string[]; config: ConfigCobranca; remetente: string; onFechar: () => void; onEnviada: () => void
}) {
  useLockBodyScroll(true)
  // `somente`: pedido pontual, já vem só ele marcado. Senão, sugere o que está na hora de cobrar; se tudo já foi cobrado, o ADM pediu para insistir
  const [marcados, setMarcados] = useState<Set<string>>(() => {
    if (somente) return new Set(somente)
    const hoje = c.itens.filter((i: any) => i.cobrarHoje)
    return new Set((hoje.length ? hoje : c.itens).map((i: any) => i.chave))
  })
  // O pedido pontual aparece em primeiro, sem precisar rolar a lista
  const opcoes = somente ? [...c.itens].sort((a: any, b: any) => Number(somente.includes(b.chave)) - Number(somente.includes(a.chave))) : c.itens
  const [editado, setEditado] = useState<string | null>(null)
  const [abriu, setAbriu] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const gerado = useMemo(() => {
    const itens = c.itens.filter((i: any) => marcados.has(i.chave))
    const prazo = prazoDaMensagem(itens, hojeISO(), config.prazoDias)
    return montarMensagem(config.mensagem, itens, {
      nome: c.whatsappContato || c.nome, remetente, consultoria: config.consultoria, prazo: formatDate(prazo),
    })
  }, [marcados, c, config, remetente])
  const texto = editado ?? gerado
  const anexos = c.itens.filter((i: any) => marcados.has(i.chave)).flatMap((i: any) => i.arquivos || [])
  const link = linkWhatsapp(c.whatsapp, texto)
  const pode = marcados.size > 0 && !!texto.trim()

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !abriu) onFechar() }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [abriu, onFechar])

  function alternar(chave: string) {
    setMarcados(m => { const n = new Set(m); if (!n.delete(chave)) n.add(chave); return n })
    if (editado !== null) { setEditado(null); toast.info('A mensagem foi refeita com os itens escolhidos') }
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(texto); toast.success('Mensagem copiada'); setAbriu(true) }
    catch { toast.error('Não foi possível copiar. Selecione o texto e copie.') }
  }

  async function registrar() {
    setSalvando(true)
    try {
      const res = await fetch('/api/cobrancas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clienteId: c.id, chaves: Array.from(marcados), texto }),
      })
      if (!res.ok) { toast.error((await res.json().catch(() => ({}))).error || 'Não foi possível registrar'); return }
      toast.success('Cobrança registrada')
      onEnviada()
    } catch { toast.error('Sem conexão. Tente novamente.') }
    finally { setSalvando(false) }
  }

  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="cobrar-titulo" className="modal-panel w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-gray-100 bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 id="cobrar-titulo" className="truncate font-bold text-gray-900">Cobrar {c.nome}</h2>
            <p className="text-xs text-gray-500">
              {mascararWhatsapp(c.whatsapp)}{c.whatsappContato && ` · ${c.whatsappContato}`}
              {!c.whatsappConfirmado && ' · número ainda não confirmado'}
            </p>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>

        {abriu ? (
          <div className="space-y-4 p-5">
            {anexos.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="mb-2 text-sm font-medium text-amber-900">Falta anexar na conversa: baixe e solte na conversa do WhatsApp, ou use o clipe.</p>
                <div className="space-y-1">
                  {anexos.map((a: any) => (
                    <a key={a.id} href={a.url} download={a.nome} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-medium text-green-700 hover:bg-green-50">
                      <Download className="h-4 w-4 flex-shrink-0" /> <span className="truncate">{a.nome}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
            <p className="text-sm text-gray-700">Você enviou a mensagem{anexos.length > 0 && ' e o anexo'} no WhatsApp? O registro guarda a data e evita cobrar de novo antes de {config.intervaloDias} dia(s).</p>
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <button onClick={registrar} disabled={salvando} className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Enviei
              </button>
              <button onClick={() => setAbriu(false)} disabled={salvando} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Não enviei, voltar</button>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-4 p-5">
              <fieldset>
                <legend className="mb-1 text-sm font-medium text-gray-700">O que cobrar</legend>
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {opcoes.map((i: any) => (
                    <label key={i.chave} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-800 hover:bg-gray-50">
                      <input type="checkbox" checked={marcados.has(i.chave)} onChange={() => alternar(i.chave)} className="mt-0.5 h-4 w-4 accent-green-600" />
                      <span>{i.titulo} <span className="text-xs text-gray-500">· {i.grupo}{!i.cobrarHoje && ` · cobrado em ${formatDate(i.ultimaCobranca)}`}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="cobrar-texto" className="mb-1 block text-sm font-medium text-gray-700">Mensagem (pode editar)</label>
                <textarea id="cobrar-texto" rows={11} value={texto} onChange={e => setEditado(e.target.value)} className="input-field resize-y text-sm" />
              </div>
              {anexos.length > 0 && (
                <p className="flex items-start gap-1.5 text-xs text-gray-600"><Paperclip className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  <span>Para anexar: {anexos.map((a: any) => a.nome).join(', ')}. O WhatsApp abre só com o texto; o arquivo fica pronto para baixar no próximo passo.</span></p>
              )}
              {!config.consultoria && <p className="text-xs text-amber-700">Falta o nome da consultoria na assinatura. Preencha na aba Configurar.</p>}
              {!c.autorizado && <p className="text-xs text-amber-700">Autorização de contato por WhatsApp ainda não registrada. <Link href={`/clientes?editar=${c.id}`} className="underline">Registrar no cadastro</Link></p>}
              {link.length > LINK_LONGO && <p className="text-xs text-amber-700">Mensagem longa: o WhatsApp pode cortar o texto. Desmarque itens ou use “Copiar”.</p>}
            </div>
            <div className="sticky bottom-0 flex flex-col gap-2 border-t border-gray-100 bg-white px-5 py-4 sm:flex-row sm:justify-end">
              <button onClick={copiar} disabled={!pode} className="flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Copy className="h-4 w-4" /> Copiar</button>
              {/* Link de verdade: o navegador não bloqueia como pop-up */}
              <a href={pode ? link : undefined} aria-disabled={!pode} target="_blank" rel="noopener noreferrer" onClick={e => { if (pode) setAbriu(true); else e.preventDefault() }}
                className={`flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 ${pode ? '' : 'pointer-events-none opacity-50'}`}>
                <MessageCircle className="h-4 w-4" /> OK, abrir no WhatsApp
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

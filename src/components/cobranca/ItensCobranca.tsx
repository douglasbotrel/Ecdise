'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Paperclip, XCircle } from 'lucide-react'
import { pedirTexto } from '@/components/ui/dialogo'
import { enviarArquivo } from '@/lib/enviarArquivo'
import { formatDate } from '@/lib/utils'

const ORIGEM: Record<string, string> = {
  ORGAO: 'Exigência do órgão', TAREFA: 'Tarefa parada', CREDITO: 'Crédito Rural', SERVICO: 'Do serviço', MANUAL: 'Pedido avulso',
}

export async function marcarItem(clienteId: string, chave: string, acao: string, motivo?: string): Promise<boolean> {
  try {
    const res = await fetch('/api/cobrancas/itens', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId, chave, acao, motivo }),
    })
    if (!res.ok) toast.error((await res.json().catch(() => ({}))).error || 'Não foi possível salvar')
    return res.ok
  } catch { toast.error('Sem conexão. Tente novamente.'); return false }
}

// O que falta do cliente, por imóvel, com anexar / já recebi / dispensar
export function ItensCobranca({ clienteId, itens: todos, recarregar }: { clienteId: string; itens: any[]; recarregar: () => Promise<any> }) {
  const [ocupado, setOcupado] = useState<string | null>(null)
  const grupos = new Map<string, any[]>()
  for (const i of todos) grupos.set(i.grupo, [...(grupos.get(i.grupo) || []), i])

  async function marcar(i: any, acao: 'RECEBIDA' | 'DISPENSADA') {
    const motivo = acao === 'DISPENSADA'
      ? await pedirTexto({ titulo: 'Dispensar item', mensagem: `${i.titulo}\nO cliente não será mais cobrado por este item.`, label: 'Motivo', textoConfirmar: 'Dispensar' })
      : undefined
    if (motivo === null) return
    setOcupado(i.chave)
    if (await marcarItem(clienteId, i.chave, acao, motivo)) {
      toast.success(acao === 'RECEBIDA' ? 'Marcado como recebido' : 'Item dispensado', {
        action: { label: 'Desfazer', onClick: () => { marcarItem(clienteId, i.chave, 'DESFAZER').then(recarregar) } },
      })
    }
    await recarregar()
    setOcupado(null)
  }

  async function anexar(i: any, arquivo?: File) {
    if (!arquivo) return
    setOcupado(i.chave)
    try {
      await enviarArquivo(arquivo, { projetoId: i.projetoId, tipo: 'documento', categoria: i.categoria })
      toast.success(`${i.titulo}: arquivo guardado, item resolvido`)
    } catch (e: any) { toast.error(e?.message || 'Erro ao enviar arquivo') }
    await recarregar()
    setOcupado(null)
  }

  return (
    <div className="space-y-4">
      {Array.from(grupos, ([grupo, itens]) => (
        <div key={grupo}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{grupo}{itens[0].codigo && ` · ${itens[0].codigo}`}</h3>
          <ul className="divide-y divide-gray-50">
            {itens.map((i: any) => (
              <li key={i.chave} className={`flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center ${ocupado === i.chave ? 'opacity-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-900">{i.titulo}{i.instrucao && <span className="text-gray-500"> ({i.instrucao})</span>}</p>
                  <p className="text-xs text-gray-500">
                    {[
                      i.vencido && 'O que temos passou da validade', ORIGEM[i.origem], i.prazo && `Prazo ${formatDate(i.prazo)}`,
                      i.ultimaCobranca ? `Cobrado ${i.vezesCobrada}x, última em ${formatDate(i.ultimaCobranca)}` : 'Ainda não cobrado',
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex flex-shrink-0 gap-1 text-xs font-medium">
                  {i.categoria && i.projetoId && (
                    <label className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-green-700 focus-within:ring-2 focus-within:ring-green-500 hover:bg-green-50">
                      <Paperclip className="h-3.5 w-3.5" /> Anexar
                      <input type="file" className="sr-only" aria-label={`Anexar ${i.titulo}`} disabled={!!ocupado}
                        accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.zip,.docx,.doc" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; anexar(i, f) }} />
                    </label>
                  )}
                  <button disabled={!!ocupado} onClick={() => marcar(i, 'RECEBIDA')} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-gray-600 hover:bg-gray-50"><Check className="h-3.5 w-3.5" /> Já recebi</button>
                  <button disabled={!!ocupado} onClick={() => marcar(i, 'DISPENSADA')} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-gray-600 hover:bg-gray-50"><XCircle className="h-3.5 w-3.5" /> Dispensar</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

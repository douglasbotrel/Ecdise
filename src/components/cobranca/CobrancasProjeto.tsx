'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { MessageCircle, Plus } from 'lucide-react'
import { ItensCobranca } from './ItensCobranca'
import { ModalCobrar } from './ModalCobrar'
import { ModalNovaCobranca } from './ModalNovaCobranca'
import { formatDateTime } from '@/lib/utils'

// Cobranças do cliente dentro do processo. Só o ADM vê (a rota também recusa os demais).
// `versao` muda quando o projeto é recarregado, para refletir tarefas e pendências alteradas na tela.
export function CobrancasProjeto({ projetoId, versao }: { projetoId: string; versao: unknown }) {
  const [dados, setDados] = useState<any | null>(null)
  const [erro, setErro] = useState('')
  const [nova, setNova] = useState(false)
  const [cobrando, setCobrando] = useState<{ cliente: any; somente?: string[] } | null>(null)

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(`/api/cobrancas/projeto/${projetoId}`)
      const d = await res.json()
      if (!res.ok) { setErro(d.error || 'Erro ao carregar as cobranças'); return null }
      setDados(d); setErro('')
      return d
    } catch { setErro('Sem conexão. Não foi possível carregar as cobranças.'); return null }
  }, [projetoId])
  useEffect(() => { carregar() }, [carregar, versao])

  if (erro) return <p role="alert" className="rounded-2xl border border-gray-100 bg-white p-4 text-sm text-red-600">{erro}</p>
  if (!dados) return null
  const { cliente, cobravel, licenciado, historico } = dados
  const paraHoje = cliente.itens.filter((i: any) => i.cobrarHoje).length

  return (
    <section aria-labelledby="cobrancas-projeto" className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="cobrancas-projeto" className="font-semibold text-gray-900">Cobranças do cliente</h3>
          <p className="text-xs text-gray-500">
            {licenciado ? 'Licença emitida: não há mais o que cobrar neste processo.'
              : !cobravel ? 'Disponível com contrato assinado e projeto em operação.'
              : cliente.itens.length === 0 ? 'Nada pendente do cliente neste processo.'
              : `${cliente.itens.length} pendente(s) · ${paraHoje} para cobrar hoje`}
          </p>
        </div>
        {cobravel && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setNova(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"><Plus className="h-4 w-4" /> Nova cobrança</button>
            {cliente.itens.length > 0 && (cliente.whatsapp ? (
              <button onClick={() => setCobrando({ cliente })} className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700">
                <MessageCircle className="h-4 w-4" /> {paraHoje ? 'Cobrar' : 'Cobrar de novo'}
              </button>
            ) : (
              <Link href={`/clientes?editar=${cliente.id}`} className="inline-flex items-center rounded-xl border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50">Cadastrar WhatsApp</Link>
            ))}
          </div>
        )}
      </div>

      {cliente.itens.length > 0 && <ItensCobranca clienteId={cliente.id} itens={cliente.itens} recarregar={carregar} />}

      {historico.length > 0 && (
        <details className="mt-3 border-t border-gray-100 pt-3">
          <summary className="cursor-pointer text-xs font-medium text-gray-500">Últimas mensagens a este cliente ({historico.length})</summary>
          <ul className="mt-2 space-y-2">
            {historico.map((h: any) => (
              <li key={h.id} className="rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
                <p className="mb-1 text-xs text-gray-500">{formatDateTime(h.enviadaEm)} · {h.usuario?.nome || '—'}</p>
                <p className="whitespace-pre-line">{h.texto}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {nova && (
        <ModalNovaCobranca projetoId={projetoId} onFechar={() => setNova(false)} onCriada={async item => {
          setNova(false)
          const d = await carregar()
          if (d?.cliente.whatsapp && d.cliente.itens.some((i: any) => i.chave === item.chave)) setCobrando({ cliente: d.cliente, somente: [item.chave] })
        }} />
      )}
      {cobrando && (
        <ModalCobrar cliente={cobrando.cliente} somente={cobrando.somente} config={dados.config} remetente={dados.remetente}
          onFechar={() => setCobrando(null)} onEnviada={() => { setCobrando(null); carregar() }} />
      )}
    </section>
  )
}

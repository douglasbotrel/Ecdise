'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ChevronDown, ChevronUp, Loader2, MessageCircle, Plus, Search } from 'lucide-react'
import { ModalCobrar } from '@/components/cobranca/ModalCobrar'
import { ConfigCobrancaForm } from '@/components/cobranca/ConfigCobrancaForm'
import { ItensCobranca, marcarItem } from '@/components/cobranca/ItensCobranca'
import { ModalNovaCobranca } from '@/components/cobranca/ModalNovaCobranca'
import { mascararWhatsapp } from '@/lib/whatsapp'
import { formatDate, formatDateTime } from '@/lib/utils'

type Aba = 'cobrar' | 'aguardando' | 'sem' | 'historico' | 'config'

export default function CobrancasPage() {
  const [dados, setDados] = useState<any | null>(null)
  const [erro, setErro] = useState('')
  const [aba, setAba] = useState<Aba>('cobrar')
  const [busca, setBusca] = useState('')
  const [cobrando, setCobrando] = useState<any | null>(null)
  const [somente, setSomente] = useState<string[] | undefined>()
  const [nova, setNova] = useState<{ clienteId?: string } | null>(null)

  const carregar = useCallback(async () => {
    try {
      const res = await fetch('/api/cobrancas')
      const d = await res.json()
      if (!res.ok) { setErro(d.error || 'Erro ao carregar'); return null }
      setDados(d); setErro('')
      return d
    } catch { setErro('Sem conexão. Tente novamente.'); return null }
  }, [])

  // Vindo do quadro de avisos (?cliente=), já abre a mensagem pronta
  useEffect(() => {
    carregar().then(d => {
      const id = new URLSearchParams(window.location.search).get('cliente')
      if (!id || !d) return
      window.history.replaceState(null, '', '/cobrancas')
      const c = d.clientes.find((x: any) => x.id === id)
      if (!c) toast.info('Este cliente não tem mais nada pendente')
      else if (c.whatsapp) setCobrando(c)
      else setBusca(c.nome)
    })
  }, [carregar])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    const lista: any[] = (dados?.clientes || []).filter((c: any) => !q || c.nome.toLowerCase().includes(q) || c.itens.some((i: any) => i.codigo?.toLowerCase().includes(q)))
    // Mais atrasado primeiro: prazo do órgão mais próximo, depois quem nunca foi cobrado ou espera há mais tempo
    const peso = (c: any) => {
      const prazos = c.itens.map((i: any) => (i.prazo ? Date.parse(i.prazo) : Infinity))
      const cobrancas = c.itens.map((i: any) => (i.ultimaCobranca ? Date.parse(i.ultimaCobranca) : 0))
      return [Math.min(...prazos), Math.min(...cobrancas)]
    }
    return lista.map(c => ({ c, p: peso(c) })).sort((a, b) => (a.p[0] === b.p[0] ? a.p[1] - b.p[1] : a.p[0] < b.p[0] ? -1 : 1)).map(x => x.c)
  }, [dados, busca])

  if (erro) return <p role="alert" className="mt-16 text-center text-sm text-gray-600">{erro}</p>
  if (!dados) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-green-600" /></div>

  const cobrar = filtrados.filter(c => c.itens.some((i: any) => i.cobrarHoje))
  const aguardando = filtrados.filter(c => !c.itens.some((i: any) => i.cobrarHoje))
  const abas: { id: Aba; label: string }[] = [
    { id: 'cobrar', label: `A cobrar hoje (${cobrar.length})` },
    { id: 'aguardando', label: `Já cobrados (${aguardando.length})` },
    { id: 'sem', label: `Sem WhatsApp (${dados.semWhatsapp.length})` },
    { id: 'historico', label: 'Histórico' },
    { id: 'config', label: 'Configurar' },
  ]
  const lista = aba === 'cobrar' ? cobrar : aguardando

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Cobranças</h1>
          <p className="mt-1 text-sm text-gray-500">Projetos em operação ou acompanhamento, sem licença emitida. Nada é enviado sem o seu OK.</p>
        </div>
        <button onClick={() => setNova({})} className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700"><Plus className="h-4 w-4" /> Nova cobrança</button>
      </div>

      <div className="flex overflow-x-auto border-b border-gray-100">
        {abas.map(a => (
          <button key={a.id} onClick={() => setAba(a.id)} aria-current={aba === a.id}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium ${aba === a.id ? 'border-green-600 text-green-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {a.label}
          </button>
        ))}
      </div>

      {(aba === 'cobrar' || aba === 'aguardando') && (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar cliente" placeholder="Buscar por cliente ou código do projeto..."
              className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
          </div>
          {lista.length === 0 ? (
            <p className="rounded-2xl border border-gray-100 bg-white py-12 text-center text-sm text-gray-500">
              {busca ? 'Nenhum cliente encontrado.' : aba === 'cobrar' ? 'Nenhum cliente para cobrar hoje.' : 'Nenhuma cobrança aguardando resposta.'}
            </p>
          ) : lista.map(c => <CartaoCliente key={c.id} cliente={c} recarregar={carregar} onCobrar={() => { setSomente(undefined); setCobrando(c) }} onPedir={() => setNova({ clienteId: c.id })} />)}
          {aba === 'cobrar' && dados.dispensados.length > 0 && <Dispensados itens={dados.dispensados} recarregar={carregar} />}
        </>
      )}

      {aba === 'sem' && (
        <div className="divide-y divide-gray-50 rounded-2xl border border-gray-100 bg-white">
          {dados.semWhatsapp.length === 0 && <p className="py-12 text-center text-sm text-gray-500">Todos os clientes têm WhatsApp cadastrado.</p>}
          {dados.semWhatsapp.map((c: any) => (
            <div key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">{c.nome}</p>
                <p className="text-xs text-gray-500">Telefone: {c.telefone || 'não informado'}</p>
              </div>
              <Link href={`/clientes?editar=${c.id}`} className="flex-shrink-0 rounded-lg bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-100">Cadastrar</Link>
            </div>
          ))}
        </div>
      )}

      {aba === 'historico' && (
        <div className="divide-y divide-gray-50 rounded-2xl border border-gray-100 bg-white">
          {dados.historico.length === 0 && <p className="py-12 text-center text-sm text-gray-500">Nenhuma cobrança registrada.</p>}
          {dados.historico.map((h: any) => (
            <details key={h.id} className="px-5 py-3">
              <summary className="cursor-pointer text-sm text-gray-900">
                <span className="font-medium">{h.cliente.nome}</span>
                <span className="text-xs text-gray-500"> · {formatDateTime(h.enviadaEm)} · {h.usuario?.nome || '—'} · {mascararWhatsapp(h.whatsapp)}</span>
              </summary>
              <p className="mt-2 whitespace-pre-line rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{h.texto}</p>
            </details>
          ))}
        </div>
      )}

      {aba === 'config' && <ConfigCobrancaForm config={dados.config} onSalvo={carregar} />}

      {nova && (
        <ModalNovaCobranca clienteId={nova.clienteId} onFechar={() => setNova(null)} onCriada={async item => {
          setNova(null)
          const c = (await carregar())?.clientes.find((x: any) => x.id === item.clienteId)
          if (!c) return
          setAba('cobrar')
          if (c.whatsapp) { setSomente([item.chave]); setCobrando(c) }
          else { setBusca(c.nome); toast.info('Cadastre o WhatsApp do cliente para enviar a mensagem') }
        }} />
      )}

      {cobrando && (
        <ModalCobrar cliente={cobrando} somente={somente} config={dados.config} remetente={dados.remetente}
          onFechar={() => setCobrando(null)} onEnviada={() => { setCobrando(null); carregar() }} />
      )}
    </div>
  )
}

function CartaoCliente({ cliente: c, recarregar, onCobrar, onPedir }: { cliente: any; recarregar: () => Promise<any>; onCobrar: () => void; onPedir: () => void }) {
  const [aberto, setAberto] = useState(false)
  const prazo = c.itens.map((i: any) => i.prazo).filter(Boolean).sort()[0]
  const paraHoje = c.itens.filter((i: any) => i.cobrarHoje).length

  return (
    <section aria-label={c.nome} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <button onClick={() => setAberto(a => !a)} aria-expanded={aberto} className="min-w-0 flex-1 text-left">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
            <span className="truncate">{c.nome}</span> {aberto ? <ChevronUp className="h-4 w-4 flex-shrink-0 text-gray-400" /> : <ChevronDown className="h-4 w-4 flex-shrink-0 text-gray-400" />}
          </p>
          <p className="truncate text-xs text-gray-500">{c.itens.length} item(ns): {c.itens.map((i: any) => i.titulo).join(', ')}</p>
          <p className="mt-0.5 text-xs text-gray-500">
            {c.whatsapp ? `${mascararWhatsapp(c.whatsapp)}${c.whatsappConfirmado ? ' · confirmado' : ''}` : <span className="font-medium text-amber-700">Sem WhatsApp cadastrado</span>}
            {prazo && <span className="font-medium text-red-600"> · Prazo do órgão ou pedido: {formatDate(prazo)}</span>}
          </p>
        </button>
        {c.whatsapp ? (
          <button onClick={onCobrar} className={`inline-flex flex-shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${paraHoje ? 'bg-green-600 text-white hover:bg-green-700' : 'border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
            <MessageCircle className="h-4 w-4" /> {paraHoje ? 'Cobrar' : 'Cobrar de novo'}
          </button>
        ) : (
          <Link href={`/clientes?editar=${c.id}`} className="inline-flex flex-shrink-0 items-center justify-center rounded-xl border border-amber-300 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-50">Cadastrar WhatsApp</Link>
        )}
      </div>

      {aberto && (
        <div className="space-y-4 border-t border-gray-100 p-4">
          <ItensCobranca clienteId={c.id} itens={c.itens} recarregar={recarregar} />
          <button onClick={onPedir} className="flex items-center gap-1 text-xs font-medium text-green-700 hover:underline"><Plus className="h-3.5 w-3.5" /> Pedir outro item</button>
        </div>
      )}
    </section>
  )
}

function Dispensados({ itens, recarregar }: { itens: any[]; recarregar: () => Promise<any> }) {
  return (
    <details className="rounded-2xl border border-gray-100 bg-white px-4 py-3">
      <summary className="cursor-pointer text-xs font-medium text-gray-500">{itens.length} item(ns) dispensado(s)</summary>
      <ul className="mt-2 divide-y divide-gray-50">
        {itens.map(i => (
          <li key={`${i.clienteId}-${i.chave}`} className="flex items-center justify-between gap-3 py-2">
            <p className="min-w-0 text-sm text-gray-700">{i.cliente.nome}: {i.titulo} <span className="text-xs text-gray-500">({i.motivo})</span></p>
            <button onClick={async () => { await marcarItem(i.clienteId, i.chave, 'DESFAZER'); recarregar() }} className="flex-shrink-0 text-xs font-medium text-green-700 hover:underline">Voltar a cobrar</button>
          </li>
        ))}
      </ul>
    </details>
  )
}

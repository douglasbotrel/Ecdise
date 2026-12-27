'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { AlertTriangle, Landmark, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useFiltrosNaUrl } from '@/hooks/useFiltrosNaUrl'
import { confirmar } from '@/components/ui/dialogo'
import { BANCOS, FASES, FINALIDADES, MODELO_INICIAL, safrasSugeridas, type ItemModelo } from '@/lib/creditoRural'
import { ETAPA_LABELS, formatCurrency, formatDataPura, hojeISO } from '@/lib/utils'

const ABAS = [
  { id: 'operacoes', label: 'Operações' },
  { id: 'modelos', label: 'Modelos de checklist' },
  { id: 'condicoes', label: 'Condições da safra' },
]

export default function CreditoRuralPage() {
  const [aba, setAba] = useState('operacoes')
  useFiltrosNaUrl({ aba: [aba, setAba] })
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Crédito Rural</h1>
        <p className="text-gray-500 text-sm mt-1">Operações de financiamento, documentos exigidos e condições de cada safra</p>
      </div>
      <div className="flex gap-1 border-b border-gray-200 overflow-x-auto" role="tablist">
        {ABAS.map(a => (
          <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${
              aba === a.id ? 'border-green-600 text-green-700' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>{a.label}</button>
        ))}
      </div>
      {aba === 'modelos' ? <Modelos /> : aba === 'condicoes' ? <Condicoes /> : <Operacoes />}
    </div>
  )
}

// Busca simples com estado de carregando/erro, comum às três abas
function useDados(url: string) {
  const [dados, setDados] = useState<any>(null)
  const [erro, setErro] = useState('')
  const carregar = useCallback(async () => {
    setErro('')
    try {
      const res = await fetch(url)
      const corpo = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(corpo.error || 'Não foi possível carregar')
      setDados(corpo)
    } catch (e: any) { setErro(e.message) }
  }, [url])
  useEffect(() => { carregar() }, [carregar])
  return { dados, erro, carregar }
}

async function enviar(url: string, method: string, corpo?: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
    if (res.ok) return true
    toast.error((await res.json().catch(() => ({}))).error || 'Não foi possível salvar')
  } catch { toast.error('Sem conexão. Tente novamente.') }
  return false
}

function Aguarde({ erro, tentar }: { erro: string; tentar: () => void }) {
  return erro ? (
    <div className="text-center py-12 text-sm text-gray-500">{erro}{' '}
      <button onClick={tentar} className="text-green-700 font-medium underline">Tentar de novo</button>
    </div>
  ) : <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-green-600" /></div>
}

const botaoPrincipal = 'inline-flex items-center justify-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold'
const botaoSecundario = 'inline-flex items-center justify-center gap-2 px-4 py-2 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-xl text-sm font-medium'

// ── Operações ──────────────────────────────────────────────────

function Operacoes() {
  const { dados, erro, carregar } = useDados('/api/credito-rural')
  if (!dados) return <Aguarde erro={erro} tentar={carregar} />
  if (dados.operacoes.length === 0) return (
    <div className="text-center py-12 text-gray-500 text-sm">
      <Landmark className="w-12 h-12 mx-auto mb-3 text-gray-300" />
      <p className="font-medium text-gray-700">Nenhuma operação de crédito ainda</p>
      <p className="mt-1">No <Link href="/comercial" className="text-green-700 underline">Comercial</Link>, crie um projeto e escolha o tipo “Crédito Rural”. Ele aparece aqui.</p>
    </div>
  )
  return (
    <div className="grid gap-3">
      {dados.operacoes.map((o: any) => {
        const f = o.operacaoCredito, c = o.checklist
        const pct = c.obrigatorios ? Math.round((c.resolvidos / c.obrigatorios) * 100) : 0
        return (
          <Link key={o.id} href={`/credito-rural/${o.id}`} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:border-green-300 grid gap-3 sm:grid-cols-[2fr_1.5fr_1.5fr] sm:items-center">
            <div className="min-w-0">
              <p className="text-xs text-gray-400"><span className="font-mono">{o.codigo}</span> · {ETAPA_LABELS[o.etapaPipeline] || o.etapaPipeline}</p>
              <p className="font-semibold text-gray-900 truncate">{o.cliente?.nome}</p>
              <p className="text-sm text-gray-500 truncate">{[o.imovelNome, o.municipio].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="text-sm">
              <p className="font-medium text-gray-800">{f ? formatCurrency(f.valorAprovado ?? f.valorSolicitado ?? 0) : 'Ficha não preenchida'}</p>
              <p className="text-gray-500">{f && [f.banco, f.linha, f.safra].filter(Boolean).join(' · ')}</p>
            </div>
            <div>
              {c.total === 0 ? <p className="text-sm text-gray-500">Sem checklist</p> : (<>
                <div className="flex justify-between text-xs text-gray-500 mb-1"><span>Documentos obrigatórios</span><span>{c.resolvidos}/{c.obrigatorios}</span></div>
                <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-green-500" style={{ width: `${pct}%` }} /></div>
              </>)}
              {(c.vencidos > 0 || c.vencendo > 0) && (
                <p className={`text-xs mt-1.5 flex items-center gap-1 ${c.vencidos ? 'text-red-600' : 'text-amber-700'}`}>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {[c.vencidos && `${c.vencidos} vencido(s)`, c.vencendo && `${c.vencendo} vencendo em 30 dias`].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </Link>
        )
      })}
    </div>
  )
}

// ── Modelos ────────────────────────────────────────────────────

type Modelo = { id?: string; nome: string; itens: ItemModelo[] }

function Modelos() {
  const { dados, erro, carregar } = useDados('/api/credito-rural/modelos')
  const [editando, setEditando] = useState<Modelo | null>(null)
  const [salvando, setSalvando] = useState(false)
  if (!dados) return <Aguarde erro={erro} tentar={carregar} />

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    if (await enviar('/api/credito-rural/modelos', 'PUT', editando)) {
      toast.success('Modelo salvo'); setEditando(null); carregar()
    }
    setSalvando(false)
  }
  async function excluir(m: any) {
    if (!(await confirmar({ titulo: `Excluir “${m.nome}”?`, mensagem: 'Os projetos que já usaram este modelo não mudam.', textoConfirmar: 'Excluir', perigo: true }))) return
    if (await enviar(`/api/credito-rural/modelos?id=${m.id}`, 'DELETE')) carregar()
  }
  const mudarItem = (n: number, campo: Partial<ItemModelo>) =>
    setEditando(m => m && ({ ...m, itens: m.itens.map((i, k) => (k === n ? { ...i, ...campo } : i)) }))

  if (editando) return (
    <form onSubmit={salvar} className="bg-white rounded-2xl border border-gray-100 p-4 sm:p-6 space-y-4">
      <div>
        <label htmlFor="mod-nome" className="block text-sm font-medium text-gray-700 mb-1.5">Nome do modelo</label>
        <input id="mod-nome" value={editando.nome} autoFocus className="input-field" placeholder="Ex: Banco do Brasil — Pronaf Investimento"
          onChange={e => setEditando({ ...editando, nome: e.target.value })} />
      </div>
      <datalist id="fases-credito">{FASES.map(f => <option key={f} value={f} />)}</datalist>
      <div className="space-y-2">
        {editando.itens.map((i, n) => (
          <div key={n} className="grid gap-2 sm:grid-cols-[2fr_1.3fr_auto_auto] sm:items-center border-b border-gray-50 pb-2">
            <input aria-label={`Item ${n + 1}`} value={i.titulo} placeholder="Documento ou conferência" className="input-field" onChange={e => mudarItem(n, { titulo: e.target.value })} />
            <input aria-label={`Fase do item ${n + 1}`} value={i.fase} list="fases-credito" placeholder="Fase" className="input-field" onChange={e => mudarItem(n, { fase: e.target.value })} />
            <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={i.obrigatorio} onChange={e => mudarItem(n, { obrigatorio: e.target.checked })} /> Obrigatório</label>
            <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={!!i.dependeCliente} onChange={e => mudarItem(n, { dependeCliente: e.target.checked })} /> Do cliente</label>
            <button type="button" aria-label={`Remover item ${n + 1}`} className="p-2 text-gray-400 hover:text-red-600 justify-self-start"
              onClick={() => setEditando({ ...editando, itens: editando.itens.filter((_, k) => k !== n) })}><X className="w-4 h-4" /></button>
          </div>
        ))}
        <button type="button" className="text-sm text-green-700 font-medium flex items-center gap-1"
          onClick={() => setEditando({ ...editando, itens: [...editando.itens, { titulo: '', fase: editando.itens.at(-1)?.fase || 'Documentação', obrigatorio: true }] })}>
          <Plus className="w-4 h-4" /> Adicionar item
        </button>
      </div>
      <div className="flex gap-2">
        <button disabled={salvando} className={botaoPrincipal}>Salvar modelo</button>
        <button type="button" onClick={() => setEditando(null)} className={botaoSecundario}>Cancelar</button>
      </div>
    </form>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-gray-500">Listas prontas para aplicar em cada operação. Crie uma por banco e linha.</p>
        {dados.podeEditar && dados.modelos.length > 0 && (
          <button onClick={() => setEditando({ nome: '', itens: [{ titulo: '', fase: 'Documentação', obrigatorio: true }] })} className={botaoPrincipal}><Plus className="w-4 h-4" /> Novo modelo</button>
        )}
      </div>
      {dados.modelos.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6 text-sm text-gray-600 space-y-3">
          <p>Ainda não há modelos. Você pode começar por uma lista geral do Pronaf e ajustar com o que cada banco pedir.</p>
          {dados.podeEditar && (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setEditando({ ...MODELO_INICIAL })} className={botaoPrincipal}>Começar pela lista geral</button>
              <button onClick={() => setEditando({ nome: '', itens: [{ titulo: '', fase: 'Documentação', obrigatorio: true }] })} className={botaoSecundario}>Criar do zero</button>
            </div>
          )}
        </div>
      )}
      {dados.modelos.map((m: any) => (
        <details key={m.id} className="bg-white rounded-2xl border border-gray-100 p-4">
          <summary className="cursor-pointer font-medium text-gray-900">{m.nome} <span className="text-sm text-gray-400 font-normal">· {m.itens.length} itens</span></summary>
          <ul className="mt-3 space-y-1 text-sm text-gray-600">
            {m.itens.map((i: ItemModelo) => <li key={i.titulo}>{i.titulo} <span className="text-gray-400">· {i.fase}{i.obrigatorio ? '' : ' · opcional'}</span></li>)}
          </ul>
          {dados.podeEditar && (
            <div className="flex gap-2 mt-4">
              <button onClick={() => setEditando({ id: m.id, nome: m.nome, itens: m.itens })} className={botaoSecundario}><Pencil className="w-4 h-4" /> Editar</button>
              <button onClick={() => excluir(m)} className={`${botaoSecundario} hover:text-red-600`}><Trash2 className="w-4 h-4" /> Excluir</button>
            </div>
          )}
        </details>
      ))}
    </div>
  )
}

// ── Condições da safra ─────────────────────────────────────────

const CAMPOS_CONDICAO = ['safra', 'linha', 'banco', 'finalidade', 'limite', 'taxaJuros', 'prazoMeses', 'carenciaMeses', 'fonte', 'observacoes']

function Condicoes() {
  const { dados, erro, carregar } = useDados('/api/credito-rural/condicoes')
  const [form, setForm] = useState<Record<string, string> | null>(null)
  const [salvando, setSalvando] = useState(false)
  if (!dados) return <Aguarde erro={erro} tentar={carregar} />

  const safras = safrasSugeridas(hojeISO())
  const abrir = (c?: any) => setForm({
    ...Object.fromEntries(CAMPOS_CONDICAO.map(k => [k, c?.[k] == null ? '' : String(c[k])])),
    ...(c ? { id: c.id } : { safra: safras[1] }),
  })
  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    if (await enviar('/api/credito-rural/condicoes', 'PUT', form)) { toast.success('Condição salva'); setForm(null); carregar() }
    setSalvando(false)
  }
  async function excluir(c: any) {
    if (!(await confirmar({ titulo: `Excluir “${c.linha}” da safra ${c.safra}?`, mensagem: 'As fichas já preenchidas não mudam.', textoConfirmar: 'Excluir', perigo: true }))) return
    if (await enviar(`/api/credito-rural/condicoes?id=${c.id}`, 'DELETE')) carregar()
  }
  const campo = (nome: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`cond-${nome}`} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
      <input id={`cond-${nome}`} value={form![nome]} className="input-field" onChange={e => setForm(p => ({ ...p!, [nome]: e.target.value }))} {...props} />
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-2xl">
          Limites, taxas e prazos mudam a cada safra (1º de julho a 30 de junho). São preenchidos à mão pelo Administrador, com a fonte conferida.
        </p>
        {dados.podeEditar && !form && <button onClick={() => abrir()} className={botaoPrincipal}><Plus className="w-4 h-4" /> Nova condição</button>}
      </div>

      {form && (
        <form onSubmit={salvar} className="bg-white rounded-2xl border border-gray-100 p-4 sm:p-6 space-y-4">
          <datalist id="cond-bancos">{BANCOS.map(b => <option key={b} value={b} />)}</datalist>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="cond-safra" className="block text-sm font-medium text-gray-700 mb-1.5">Safra *</label>
              <select id="cond-safra" value={form.safra} className="input-field" onChange={e => setForm({ ...form, safra: e.target.value })}>
                {Array.from(new Set([form.safra, ...safras])).filter(Boolean).map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            {campo('linha', 'Linha de crédito *', { placeholder: 'Ex: Pronaf Mais Alimentos', required: true })}
            {campo('banco', 'Banco', { list: 'cond-bancos', placeholder: 'Vazio = todos' })}
            <div>
              <label htmlFor="cond-finalidade" className="block text-sm font-medium text-gray-700 mb-1.5">Finalidade</label>
              <select id="cond-finalidade" value={form.finalidade} className="input-field" onChange={e => setForm({ ...form, finalidade: e.target.value })}>
                <option value="">Qualquer</option>
                {Object.entries(FINALIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {campo('limite', 'Limite (R$)', { type: 'number', min: 0, step: 'any' })}
            {campo('taxaJuros', 'Taxa (% ao ano)', { type: 'number', min: 0, step: 'any' })}
            {campo('prazoMeses', 'Prazo (meses)', { type: 'number', min: 0, step: 1 })}
            {campo('carenciaMeses', 'Carência (meses)', { type: 'number', min: 0, step: 1 })}
          </div>
          {campo('fonte', 'Fonte', { placeholder: 'Onde foi conferido: link, normativo ou gerente' })}
          {campo('observacoes', 'Observações')}
          <div className="flex gap-2">
            <button disabled={salvando} className={botaoPrincipal}>Salvar condição</button>
            <button type="button" onClick={() => setForm(null)} className={botaoSecundario}>Cancelar</button>
          </div>
        </form>
      )}

      {dados.condicoes.length === 0 ? (
        !form && <p className="text-sm text-gray-500 text-center py-8">Nenhuma condição cadastrada. A ficha da operação pode ser preenchida à mão enquanto isso.</p>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-500 border-b border-gray-100">
              <tr>{['Safra', 'Linha', 'Limite', 'Taxa a.a.', 'Prazo', 'Carência', 'Conferido em', ''].map((t, n) => <th key={n} className="px-4 py-3 font-medium whitespace-nowrap">{t}</th>)}</tr>
            </thead>
            <tbody>
              {dados.condicoes.map((c: any) => (
                <tr key={c.id} className="border-b border-gray-50 last:border-0">
                  <td className="px-4 py-3 whitespace-nowrap">{c.safra}</td>
                  <td className="px-4 py-3"><p className="font-medium text-gray-900">{c.linha}</p><p className="text-xs text-gray-500">{[c.banco || 'Todos os bancos', FINALIDADES[c.finalidade]].filter(Boolean).join(' · ')}</p></td>
                  <td className="px-4 py-3 whitespace-nowrap">{c.limite == null ? '—' : formatCurrency(c.limite)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{c.taxaJuros == null ? '—' : `${c.taxaJuros.toLocaleString('pt-BR')}%`}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{c.prazoMeses == null ? '—' : `${c.prazoMeses} meses`}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{c.carenciaMeses == null ? '—' : `${c.carenciaMeses} meses`}</td>
                  <td className="px-4 py-3 whitespace-nowrap" title={c.fonte || 'Sem fonte informada'}>{formatDataPura(c.conferidoEm)}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">{dados.podeEditar && (<>
                    <button onClick={() => abrir(c)} aria-label={`Editar ${c.linha}`} className="p-1.5 text-gray-400 hover:text-green-700"><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => excluir(c)} aria-label={`Excluir ${c.linha}`} className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                  </>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

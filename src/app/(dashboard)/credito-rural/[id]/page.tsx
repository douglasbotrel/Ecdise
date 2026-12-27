'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, FileText, Loader2, Paperclip, Plus, Save, Trash2 } from 'lucide-react'
import { confirmar, pedirTexto } from '@/components/ui/dialogo'
import { enviarArquivo } from '@/lib/enviarArquivo'
import { BANCOS, FASES, FINALIDADES, STATUS_ITEM, itemVencendo, itemVencido, resumoChecklist, safraDe, safrasSugeridas } from '@/lib/creditoRural'
import { ETAPA_LABELS, formatCurrency, hojeISO, toInputDate } from '@/lib/utils'

const CAMPOS = [
  'banco', 'agencia', 'linha', 'safra', 'finalidade', 'objeto', 'valorSolicitado', 'valorAprovado',
  'limiteLinha', 'taxaJuros', 'prazoMeses', 'carenciaMeses', 'condicaoOrigem', 'observacoes',
]
const COR_STATUS: Record<string, string> = {
  PENDENTE: 'bg-gray-100 text-gray-700', RECEBIDO: 'bg-blue-50 text-blue-700',
  VALIDADO: 'bg-green-50 text-green-700', DISPENSADO: 'bg-amber-50 text-amber-700',
}

export default function OperacaoCreditoPage() {
  const { id } = useParams<{ id: string }>()
  const [projeto, setProjeto] = useState<any>(null)
  const [souAdmin, setSouAdmin] = useState(false)
  const [erro, setErro] = useState('')
  const [condicoes, setCondicoes] = useState<any[]>([])
  const [modelos, setModelos] = useState<any[]>([])
  const [usuarios, setUsuarios] = useState<any[]>([])

  const carregar = useCallback(async () => {
    setErro('')
    try {
      const res = await fetch(`/api/credito-rural/${id}`)
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Não foi possível carregar a operação')
      setProjeto(d.projeto)
      setSouAdmin(d.souAdmin)
    } catch (e: any) { setErro(e.message) }
  }, [id])

  useEffect(() => {
    carregar()
    const lista = (url: string, campo: string, set: (v: any[]) => void) =>
      fetch(url).then(r => (r.ok ? r.json() : {})).then((d: any) => set(d[campo] || [])).catch(() => {})
    lista('/api/credito-rural/condicoes', 'condicoes', setCondicoes)
    lista('/api/credito-rural/modelos', 'modelos', setModelos)
    lista('/api/usuarios?ativo=true', 'usuarios', setUsuarios)
  }, [carregar])

  if (!projeto) return erro ? (
    <div className="text-center py-16 text-sm text-gray-500">{erro} · <Link href="/credito-rural" className="text-green-700 underline">Voltar para as operações</Link></div>
  ) : <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-green-600" /></div>

  return (
    <div className="space-y-6">
      <div>
        <Link href="/credito-rural" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-2"><ArrowLeft className="w-4 h-4" /> Crédito Rural</Link>
        <h1 className="text-2xl font-bold text-gray-900">{projeto.cliente?.nome}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {[projeto.codigo, projeto.imovelNome, projeto.municipio, ETAPA_LABELS[projeto.etapaPipeline] || projeto.etapaPipeline].filter(Boolean).join(' · ')}
        </p>
      </div>
      <Ficha projeto={projeto} condicoes={condicoes} />
      <Checklist projeto={projeto} modelos={modelos} usuarios={usuarios} souAdmin={souAdmin} recarregar={carregar} />
    </div>
  )
}

// ── Ficha ──────────────────────────────────────────────────────

function Ficha({ projeto, condicoes }: { projeto: any; condicoes: any[] }) {
  // Estado só na montagem: recarregar o checklist não apaga o que está sendo digitado aqui
  const [form, setForm] = useState<Record<string, string>>(() => {
    const o = projeto.operacaoCredito
    return {
      ...Object.fromEntries(CAMPOS.map(k => [k, o?.[k] == null ? '' : String(o[k])])),
      ...(!o && { safra: safraDe(hojeISO()) }),
    }
  })
  const [salvando, setSalvando] = useState(false)
  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }))

  function usarCondicao(id: string) {
    const c = condicoes.find(x => x.id === id)
    if (!c) return
    const v = (x: any) => (x == null ? '' : String(x))
    setForm(p => ({
      ...p, safra: c.safra, linha: c.linha, banco: c.banco || p.banco, finalidade: c.finalidade || p.finalidade,
      limiteLinha: v(c.limite), taxaJuros: v(c.taxaJuros), prazoMeses: v(c.prazoMeses), carenciaMeses: v(c.carenciaMeses),
      condicaoOrigem: `${c.linha}, safra ${c.safra}`,
    }))
    toast.info('Números copiados da safra. Confira e salve a ficha.')
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    try {
      const res = await fetch(`/api/credito-rural/${projeto.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      if (res.ok) toast.success('Ficha salva')
      else toast.error((await res.json().catch(() => ({}))).error || 'Não foi possível salvar')
    } catch { toast.error('Sem conexão. Tente novamente.') }
    finally { setSalvando(false) }
  }

  const campo = (nome: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`cr-${nome}`} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
      <input id={`cr-${nome}`} value={form[nome]} className="input-field" onChange={e => set(nome, e.target.value)} {...props} />
    </div>
  )
  const numero = { type: 'number', min: 0, step: 'any' } as const
  const acimaDoLimite = !!form.limiteLinha && Number(form.valorSolicitado) > Number(form.limiteLinha)

  return (
    <form onSubmit={salvar} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="font-semibold text-gray-900">Ficha da operação</h2>
        {condicoes.length > 0 && (
          <select aria-label="Usar condição da safra" value="" onChange={e => usarCondicao(e.target.value)} className="input-field sm:max-w-xs">
            <option value="">Preencher com condição da safra…</option>
            {condicoes.map(c => <option key={c.id} value={c.id}>{[c.safra, c.linha, c.banco, FINALIDADES[c.finalidade]].filter(Boolean).join(' · ')}</option>)}
          </select>
        )}
      </div>
      <datalist id="cr-bancos">{BANCOS.map(b => <option key={b} value={b} />)}</datalist>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {campo('banco', 'Banco', { list: 'cr-bancos' })}
        {campo('agencia', 'Agência / gerente')}
        {campo('linha', 'Linha de crédito', { placeholder: 'Ex: Pronaf Mais Alimentos' })}
        <div>
          <label htmlFor="cr-safra" className="block text-sm font-medium text-gray-700 mb-1.5">Safra</label>
          <select id="cr-safra" value={form.safra} onChange={e => set('safra', e.target.value)} className="input-field">
            <option value="">—</option>
            {Array.from(new Set([form.safra, ...safrasSugeridas(hojeISO())])).filter(Boolean).map(s => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="cr-finalidade" className="block text-sm font-medium text-gray-700 mb-1.5">Finalidade</label>
          <select id="cr-finalidade" value={form.finalidade} onChange={e => set('finalidade', e.target.value)} className="input-field">
            <option value="">—</option>
            {Object.entries(FINALIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {campo('valorSolicitado', 'Valor solicitado (R$)', numero)}
        {campo('valorAprovado', 'Valor aprovado (R$)', numero)}
        {campo('limiteLinha', 'Limite da linha (R$)', numero)}
        {campo('taxaJuros', 'Taxa (% ao ano)', numero)}
        {campo('prazoMeses', 'Prazo total (meses)', { ...numero, step: 1 })}
        {campo('carenciaMeses', 'Carência (meses)', { ...numero, step: 1 })}
      </div>
      {acimaDoLimite && (
        <p className="text-sm text-amber-700 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 flex-shrink-0" /> O valor solicitado passa do limite da linha ({formatCurrency(Number(form.limiteLinha))}).</p>
      )}
      {campo('objeto', 'O que será financiado', { placeholder: 'Ex: ordenhadeira e tanque de resfriamento' })}
      <div>
        <label htmlFor="cr-observacoes" className="block text-sm font-medium text-gray-700 mb-1.5">Observações</label>
        <textarea id="cr-observacoes" rows={2} value={form.observacoes} onChange={e => set('observacoes', e.target.value)} className="input-field resize-none" />
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <button disabled={salvando} className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold">
          {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Salvar ficha
        </button>
        {form.condicaoOrigem && <p className="text-xs text-gray-500">Números copiados de {form.condicaoOrigem}. Mudanças na tabela da safra não alteram esta ficha.</p>}
      </div>
    </form>
  )
}

// ── Checklist ──────────────────────────────────────────────────

function Checklist({ projeto, modelos, usuarios, souAdmin, recarregar }: {
  projeto: any; modelos: any[]; usuarios: any[]; souAdmin: boolean; recarregar: () => Promise<void>
}) {
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [novo, setNovo] = useState({ titulo: '', fase: '', obrigatorio: true, dependeCliente: false })
  const hoje = hojeISO()
  const itens: any[] = projeto.itensCredito
  const r = resumoChecklist(itens, hoje)
  const porFase = useMemo(() => {
    const m = new Map<string, any[]>()
    for (const i of itens) m.set(i.fase, [...(m.get(i.fase) || []), i])
    return Array.from(m)
  }, [itens])

  async function chamar(chave: string, method: string, corpo?: any, query = ''): Promise<boolean> {
    setOcupado(chave)
    let ok = false
    try {
      const res = await fetch(`/api/credito-rural/${projeto.id}/checklist${query}`, {
        method, headers: { 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined,
      })
      ok = res.ok
      if (!ok) toast.error((await res.json().catch(() => ({}))).error || 'Não foi possível salvar')
    } catch { toast.error('Sem conexão. Tente novamente.') }
    await recarregar() // também desfaz na tela o que o servidor recusou
    setOcupado(null)
    return ok
  }

  async function mudarStatus(i: any, status: string) {
    if (status !== 'DISPENSADO') return chamar(i.id, 'PATCH', { id: i.id, status })
    const observacao = await pedirTexto({ titulo: 'Dispensar item', mensagem: i.titulo, label: 'Justificativa', obrigatorio: true, multilinha: true, textoConfirmar: 'Dispensar' })
    if (observacao !== null) chamar(i.id, 'PATCH', { id: i.id, status, observacao })
  }

  async function anexar(i: any, arquivo?: File) {
    if (!arquivo) return
    setOcupado(i.id)
    try {
      const doc = await enviarArquivo(arquivo, { projetoId: projeto.id, tipo: 'credito', categoria: 'CREDITO_RURAL' })
      await chamar(i.id, 'PATCH', { id: i.id, documentoId: doc.documentoId, ...(i.status === 'PENDENTE' && { status: 'RECEBIDO' }) })
    } catch (e: any) { toast.error(e?.message || 'Erro ao enviar arquivo'); setOcupado(null) }
  }

  async function excluir(i: any) {
    if (await confirmar({ titulo: `Tirar “${i.titulo}” do checklist?`, mensagem: 'O arquivo anexado continua nos documentos do projeto.', textoConfirmar: 'Tirar', perigo: true })) {
      chamar(i.id, 'DELETE', undefined, `?id=${i.id}`)
    }
  }

  async function adicionar(e: React.FormEvent) {
    e.preventDefault()
    if (await chamar('novo', 'POST', novo)) setNovo({ titulo: '', fase: novo.fase, obrigatorio: true, dependeCliente: false })
  }

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-gray-900">Checklist de documentos</h2>
          <p className="text-sm text-gray-500">
            {r.total === 0 ? 'Escolha um modelo ou adicione os itens abaixo.' : [
              `${r.resolvidos} de ${r.obrigatorios} obrigatórios resolvidos`, r.vencidos && `${r.vencidos} vencido(s)`, r.vencendo && `${r.vencendo} vencendo em 30 dias`,
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
        {modelos.length > 0 ? (
          <select aria-label="Aplicar modelo de checklist" value="" disabled={!!ocupado} onChange={e => e.target.value && chamar('modelo', 'POST', { modeloId: e.target.value })} className="input-field sm:max-w-xs">
            <option value="">Aplicar modelo…</option>
            {modelos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        ) : <Link href="/credito-rural?aba=modelos" className="text-sm text-green-700 underline">Criar um modelo</Link>}
      </div>

      {porFase.map(([fase, lista]) => (
        <div key={fase}>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{fase}</h3>
          <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
            {lista.map(i => {
              const vencido = itemVencido(i, hoje)
              return (
                <li key={i.id} className={`p-3 space-y-2 ${ocupado === i.id ? 'opacity-50' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900">{i.titulo}{!i.obrigatorio && <span className="text-xs text-gray-400 font-normal"> · opcional</span>}</p>
                      {i.observacao && <p className="text-xs text-gray-500 mt-0.5">{i.status === 'DISPENSADO' ? 'Dispensado: ' : ''}{i.observacao}</p>}
                      {vencido && <p className="text-xs text-red-600 mt-0.5 font-medium">Vencido: peça um novo documento e atualize a validade</p>}
                      <label className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500" title="O ADM recebe o aviso para cobrar enquanto o item estiver pendente">
                        <input type="checkbox" checked={i.dependeCliente} disabled={!!ocupado} onChange={e => chamar(i.id, 'PATCH', { id: i.id, dependeCliente: e.target.checked })} /> Depende do cliente
                      </label>
                      {itemVencendo(i, hoje) && <p className="text-xs text-amber-700 mt-0.5">Vence em até 30 dias</p>}
                    </div>
                    {(souAdmin || !i.obrigatorio) && (
                      <button onClick={() => excluir(i)} disabled={!!ocupado} aria-label={`Tirar ${i.titulo}`} className="p-1 text-gray-300 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 items-center">
                    <select aria-label={`Situação de ${i.titulo}`} value={i.status} disabled={!!ocupado} onChange={e => mudarStatus(i, e.target.value)}
                      className={`text-sm rounded-lg px-2 py-1.5 border border-gray-200 ${COR_STATUS[i.status]}`}>
                      {Object.entries(STATUS_ITEM).map(([k, v]) => <option key={k} value={k} disabled={k === 'DISPENSADO' && i.obrigatorio && !souAdmin}>{v}</option>)}
                    </select>
                    <select aria-label={`Responsável por ${i.titulo}`} value={i.responsavelId || ''} disabled={!!ocupado} onChange={e => chamar(i.id, 'PATCH', { id: i.id, responsavelId: e.target.value })}
                      className="text-sm rounded-lg px-2 py-1.5 border border-gray-200 bg-white min-w-0">
                      <option value="">Sem responsável</option>
                      {i.responsavel && !usuarios.some(u => u.id === i.responsavel.id) && <option value={i.responsavel.id}>{i.responsavel.nome}</option>}
                      {usuarios.map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
                    </select>
                    {/* onBlur: digitar a data dispara onChange com anos incompletos */}
                    <label className="col-span-2 sm:col-span-1 flex items-center gap-1.5 text-xs text-gray-500">Validade
                      <input key={i.validade || 'sem'} type="date" aria-label={`Validade de ${i.titulo}`} defaultValue={i.validade ? toInputDate(i.validade) : ''} disabled={!!ocupado}
                        onBlur={e => { if (e.target.value !== (i.validade ? toInputDate(i.validade) : '')) chamar(i.id, 'PATCH', { id: i.id, validade: e.target.value }) }}
                        className="text-sm rounded-lg px-2 py-1.5 border border-gray-200 min-w-0 flex-1" />
                    </label>
                    <div className="flex items-center gap-3 text-sm">
                      {i.documento && <a href={i.documento.url} target="_blank" rel="noreferrer" title={i.documento.nome} className="flex items-center gap-1 text-green-700 underline"><FileText className="w-4 h-4" /> Abrir</a>}
                      <label className="flex items-center gap-1 text-gray-500 hover:text-gray-700 cursor-pointer">
                        <Paperclip className="w-4 h-4" /> {i.documento ? 'Trocar' : 'Anexar'}
                        <input type="file" className="sr-only" aria-label={`Anexar arquivo em ${i.titulo}`} disabled={!!ocupado}
                          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; anexar(i, f) }} />
                      </label>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ))}

      <form onSubmit={adicionar} className="grid gap-2 sm:grid-cols-[2fr_1.3fr_auto_auto_auto] sm:items-center">
        <datalist id="cr-fases">{FASES.map(f => <option key={f} value={f} />)}</datalist>
        <input aria-label="Novo item" value={novo.titulo} onChange={e => setNovo({ ...novo, titulo: e.target.value })} placeholder="Outro documento ou conferência" className="input-field" />
        <input aria-label="Fase do novo item" value={novo.fase} list="cr-fases" onChange={e => setNovo({ ...novo, fase: e.target.value })} placeholder="Fase (opcional)" className="input-field" />
        <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={novo.obrigatorio} onChange={e => setNovo({ ...novo, obrigatorio: e.target.checked })} /> Obrigatório</label>
        <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={novo.dependeCliente} onChange={e => setNovo({ ...novo, dependeCliente: e.target.checked })} /> Do cliente</label>
        <button disabled={!!ocupado || !novo.titulo.trim()} className="inline-flex items-center justify-center gap-1.5 px-4 py-2 border border-gray-200 hover:bg-gray-50 disabled:opacity-50 rounded-xl text-sm font-medium text-gray-700"><Plus className="w-4 h-4" /> Adicionar</button>
      </form>
    </section>
  )
}

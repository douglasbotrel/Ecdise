'use client'

import { useState, useEffect, useCallback } from 'react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { useParams, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import ProcessoOrgaoModal from '@/components/modals/ProcessoOrgaoModal'
import { labelTipoProcesso } from '@/lib/processosTipos'
import {
  ArrowLeft, Plus, Check, FileText, BarChart2, MapPin,
  Calendar, Loader2, Award, Clock, Trash2,
  X, Home, Hash, ChevronDown, ChevronUp, AlertTriangle,
  Pencil, Save,
} from 'lucide-react'
import SenhaRevelavel from '@/components/SenhaRevelavel'
import { formatDate, hojeISO } from '@/lib/utils'
import { ehDataPura } from '@/lib/indicadores'
import { agruparPorProcesso, categoriaPendencia, textoPrazo, type CategoriaPendencia } from '@/lib/pendencias'
import ExcluirProjetoButton from '@/components/ExcluirProjetoButton'

// ── Categorização visual das pendências (calculada a partir de status + prazo) ──

const CATEGORIA_INFO: Record<CategoriaPendencia, {
  label: string; barColor: string; badgeColor: string; headerBg: string
}> = {
  ativa:      { label: 'Ativa',      barColor: 'bg-blue-500',  badgeColor: 'bg-blue-100 text-blue-700',   headerBg: 'bg-blue-50/50' },
  a_vencer:   { label: 'A Vencer',   barColor: 'bg-amber-500', badgeColor: 'bg-amber-100 text-amber-800', headerBg: 'bg-amber-50/50' },
  atrasada:   { label: 'Atrasada',   barColor: 'bg-red-500',   badgeColor: 'bg-red-100 text-red-700',     headerBg: 'bg-red-50/50' },
  respondida: { label: 'Respondida', barColor: 'bg-green-500', badgeColor: 'bg-green-100 text-green-800', headerBg: 'bg-green-50/50' },
}

export default function AcompanhamentoDetalhe() {
  const params = useParams()
  const router = useRouter()
  const id     = params.id as string

  const [projeto, setProjeto] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [usuarios, setUsuarios] = useState<any[]>([])

  // Toggle de ação individual (mostra spinner na linha)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [acaoEditando, setAcaoEditando] = useState<string | null>(null)
  const [formAcaoEdicao, setFormAcaoEdicao] = useState({ descricao: '', responsavelId: '' })
  const [salvandoAcao, setSalvandoAcao] = useState(false)

  // Credenciais de acesso ao SIGLA (CPF + senha do cliente)
  const [editandoCredSigla, setEditandoCredSigla] = useState(false)
  const [credSiglaForm, setCredSiglaForm]         = useState({ login: '', senha: '' })
  const [salvandoCredSigla, setSalvandoCredSigla] = useState(false)

  // Override manual de expandir/retrair cada card de pendência (chave = pendencia.id)
  const [expandedOverride, setExpandedOverride] = useState<Record<string, boolean>>({})

  // Modal Nova Pendência
  const [modalPendencia, setModalPendencia]   = useState(false)
  const [pendenciaForm, setPendenciaForm]     = useState({
    processoId: '', numeroPedido: '', data: '', prazoResposta: '',
    acoes: [{ descricao: '', responsavelId: '' }] as { descricao: string; responsavelId: string }[],
  })
  const [salvandoPendencia, setSalvandoPendencia] = useState(false)

  // Edição inline do tipo de serviço
  const [editandoTipo, setEditandoTipo] = useState(false)
  const [novoTipo, setNovoTipo]         = useState('')

  // Caminho explícito de verificação no SIGLA (substitui a adivinhação por texto)
  const [editandoCaminho, setEditandoCaminho] = useState(false)
  const [novoCaminho, setNovoCaminho]         = useState('')
  const [salvandoCaminho, setSalvandoCaminho] = useState(false)

  const CAMINHOS_SIGLA: { value: string; label: string }[] = [
    { value: '',                        label: 'Não verificar automaticamente' },
    { value: 'recursos_florestais',     label: 'Recursos Florestais (LAUR, LUAR, Supressão)' },
    { value: 'licenciamento_ambiental', label: 'Licenciamento Ambiental (LAU, LAR)' },
    { value: 'recursos_hidricos',       label: 'Recursos Hídricos (Outorga, OSI)' },
  ]

  async function salvarCaminhoSigla() {
    setSalvandoCaminho(true)
    try {
      const res = await fetch(`/api/projetos/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caminhoSIGLA: novoCaminho || null }),
      })
      if (!res.ok) { toast.error('Erro ao salvar'); return }
      toast.success('Caminho de verificação salvo!')
      setEditandoCaminho(false)
      loadProjeto()
    } catch { toast.error('Erro ao salvar') }
    finally { setSalvandoCaminho(false) }
  }
  const [salvandoTipo, setSalvandoTipo] = useState(false)

  // Processos no órgão (um projeto pode ter vários: Outorga, LUAR...)
  const [processos, setProcessos] = useState<any[]>([])
  const [modalProcesso, setModalProcesso] = useState<{ processoId: string | null } | null>(null)
  const [erroProcessos, setErroProcessos] = useState<string | null>(null)
  const [movendoId, setMovendoId] = useState<string | null>(null)
  const [souDirecao, setSouDirecao] = useState(false)
  const [podeLicencas, setPodeLicencas] = useState(false)

  const carregarProcessos = useCallback(async () => {
    try {
      const res = await fetch(`/api/processos?projetoId=${id}`)
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setErroProcessos(d.error || 'Erro ao carregar os protocolos'); return }
      setErroProcessos(null)
      setProcessos(d.processos || [])
    } catch { setErroProcessos('Erro ao carregar os protocolos') }
  }, [id])

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json())
      .then(d => {
        const u = d.usuario || d
        setSouDirecao(['ADMIN', 'GESTOR_GERAL'].includes(u?.role))
        setPodeLicencas(!!u && (!u.modulos || u.modulos.includes('licencas')))
      })
      .catch(() => {})
  }, [])

  async function removerProcesso(p: any) {
    if (!window.confirm(`Remover o processo ${p.codigoOrgao}?\nO projeto e os outros processos não são afetados.`)) return
    const res = await fetch(`/api/processos/${p.id}`, { method: 'DELETE' })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      toast.error(d.error || 'Erro ao remover o processo')
      return
    }
    toast.success('Processo removido')
    carregarProcessos()
    loadProjeto()
  }

  function abrirNovaPendencia(processoId: string) {
    setPendenciaForm(f => ({ ...f, processoId }))
    setModalPendencia(true)
  }

  // Liga a pendência a outro protocolo (ou define o das antigas, registradas sem protocolo)
  async function moverPendencia(pendenciaId: string, processoId: string) {
    if (!processoId) return
    setMovendoId(pendenciaId)
    try {
      const res = await fetch('/api/pendencias', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pendenciaId, processoId }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        toast.error(d.error || 'Erro ao mover a pendência')
        return
      }
      setProjeto((prev: any) => ({
        ...prev,
        pendencias: prev.pendencias.map((p: any) => p.id === pendenciaId ? { ...p, processoId } : p),
      }))
      toast.success('Pendência ligada ao protocolo')
    } catch { toast.error('Erro ao mover a pendência') }
    finally { setMovendoId(null) }
  }

  async function salvarTipoServico() {
    if (!novoTipo.trim()) return
    setSalvandoTipo(true)
    try {
      const res = await fetch(`/api/projetos/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipoServico: novoTipo }),
      })
      if (!res.ok) { toast.error('Erro ao salvar'); return }
      toast.success('Tipo de serviço atualizado!')
      setEditandoTipo(false)
      loadProjeto()
    } catch { toast.error('Erro ao salvar') }
    finally { setSalvandoTipo(false) }
  }

  // ── Salvar credenciais de acesso ao SIGLA (CPF + senha do cliente) ──
  async function salvarCredSigla() {
    const jaTemSenha = (() => { try { return !!JSON.parse(projeto?.credenciais || '{}').SIGLA?.temSenha } catch { return false } })()
    if (!credSiglaForm.login.trim() || (!credSiglaForm.senha.trim() && !jaTemSenha)) {
      toast.error('Preencha CPF e senha')
      return
    }
    setSalvandoCredSigla(true)
    try {
      const credsAtuais = projeto?.credenciais ? (() => { try { return JSON.parse(projeto.credenciais) } catch { return {} } })() : {}
      const novasCreds = { ...credsAtuais, SIGLA: { login: credSiglaForm.login.trim(), senha: credSiglaForm.senha } }
      const res = await fetch(`/api/projetos/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credenciais: JSON.stringify(novasCreds) }),
      })
      if (!res.ok) { toast.error('Erro ao salvar credenciais'); return }
      toast.success('Credenciais do SIGLA salvas!')
      setEditandoCredSigla(false)
      loadProjeto()
    } catch { toast.error('Erro ao salvar credenciais') }
    finally { setSalvandoCredSigla(false) }
  }

  // Modal Licença Concedida
  const [modalLicenca, setModalLicenca]   = useState(false)
  useLockBodyScroll(!!(modalPendencia || modalLicenca))
  const [licencaForm, setLicencaForm]     = useState({
    numero: '', dataEmissao: '', dataValidade: '', condicionantes: '', documentoUrl: '',
  })
  const [salvandoLicenca, setSalvandoLicenca] = useState(false)

  const HOJE_STR = hojeISO()

  const loadProjeto = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/projetos/${id}`)
      if (!res.ok) { router.push('/acompanhamento'); return }
      const data = await res.json()
      if (!data.projeto?.emAcompanhamento) {
        toast.error('Este projeto ainda não está em acompanhamento de processos')
        router.push('/acompanhamento')
        return
      }
      setProjeto(data.projeto)
    } catch {
      toast.error('Erro ao carregar projeto')
    } finally {
      setLoading(false)
    }
  }, [id, router])

  useEffect(() => {
    // Processos primeiro: a consulta pode criar o protocolo de projetos antigos e ligar as pendências a ele
    carregarProcessos().then(loadProjeto)
    fetch('/api/usuarios?ativo=true').then(r => r.json()).then(d => setUsuarios(d.usuarios || []))
  }, [loadProjeto, carregarProcessos])

  function labelUsuario(u: any) {
    const partes = [u.nome]
    if (u.cargo) partes.push(u.cargo)
    return partes.join(' — ')
  }

  function servicoPrestado(p: any) {
    if (p?.servicosContratados) {
      try {
        const lista = JSON.parse(p.servicosContratados)
        if (Array.isArray(lista) && lista.length > 0) return lista.join(', ')
      } catch {}
    }
    return p?.tipoServico
  }

  // ── Expandir/retrair card de pendência (Concluídas iniciam retraídas) ──
  function isExpanded(pendencia: any) {
    if (pendencia.id in expandedOverride) return expandedOverride[pendencia.id]
    return pendencia.status !== 'CONCLUIDA'
  }
  function toggleExpand(pendenciaId: string, atual: boolean) {
    setExpandedOverride(prev => ({ ...prev, [pendenciaId]: !atual }))
  }

  // ── Marcar/desmarcar ação dentro de uma pendência ──────────────
  async function toggleAcao(acaoId: string, atual: boolean, pendenciaStatus: string) {
    if (pendenciaStatus === 'CONCLUIDA') {
      toast.info('Esta pendência já foi concluída e está disponível apenas para leitura')
      return
    }
    setTogglingId(acaoId)
    // Otimista
    setProjeto((prev: any) => ({
      ...prev,
      pendencias: prev.pendencias.map((pd: any) => ({
        ...pd,
        acoes: pd.acoes.map((a: any) => a.id === acaoId ? { ...a, concluida: !atual } : a),
      })),
    }))
    try {
      const res = await fetch('/api/acoes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: acaoId, concluida: !atual }),
      })
      if (!res.ok) {
        const d = await res.json()
        toast.error(d.error || 'Erro ao atualizar ação')
        loadProjeto()
        return
      }
      const data = await res.json()
      if (data.pendencia) {
        toast.success('✅ Todas as ações concluídas — pendência encerrada!')
      }
      loadProjeto()
    } catch {
      toast.error('Erro ao atualizar ação')
      loadProjeto()
    } finally {
      setTogglingId(null)
    }
  }

  // ── Editar descrição e/ou responsável de uma ação ──────────────
  function abrirEdicaoAcao(acao: any) {
    setFormAcaoEdicao({ descricao: acao.descricao, responsavelId: acao.responsavelId || '' })
    setAcaoEditando(acao.id)
  }

  async function salvarEdicaoAcao(acaoId: string, pendenciaStatus: string) {
    if (pendenciaStatus === 'CONCLUIDA') {
      toast.info('Esta pendência já foi concluída e está disponível apenas para leitura')
      setAcaoEditando(null)
      return
    }
    if (!formAcaoEdicao.descricao.trim()) {
      toast.error('A descrição não pode ficar vazia')
      return
    }
    setSalvandoAcao(true)
    try {
      const res = await fetch('/api/acoes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: acaoId,
          descricao: formAcaoEdicao.descricao.trim(),
          responsavelId: formAcaoEdicao.responsavelId || null,
        }),
      })
      if (!res.ok) {
        const d = await res.json()
        toast.error(d.error || 'Erro ao salvar a ação')
        return
      }
      toast.success('Ação atualizada!')
      setAcaoEditando(null)
      loadProjeto()
    } catch {
      toast.error('Erro ao salvar a ação')
    } finally {
      setSalvandoAcao(false)
    }
  }

  // ── Form Nova Pendência: ações dinâmicas ───────────────────────
  function adicionarAcaoForm() {
    setPendenciaForm(p => ({ ...p, acoes: [...p.acoes, { descricao: '', responsavelId: '' }] }))
  }
  function removerAcaoForm(idx: number) {
    setPendenciaForm(p => ({ ...p, acoes: p.acoes.filter((_, i) => i !== idx) }))
  }
  function atualizarAcaoForm(idx: number, campo: 'descricao' | 'responsavelId', valor: string) {
    setPendenciaForm(p => ({
      ...p,
      acoes: p.acoes.map((a, i) => i === idx ? { ...a, [campo]: valor } : a),
    }))
  }

  async function criarPendencia() {
    if (processos.length > 1 && !pendenciaForm.processoId) {
      toast.error('Escolha a qual protocolo a pendência pertence')
      return
    }
    if (!pendenciaForm.numeroPedido.trim() || !pendenciaForm.data || !pendenciaForm.prazoResposta) {
      toast.error('Preencha número do pedido, data e prazo de resposta')
      return
    }
    const acoesValidas = pendenciaForm.acoes.filter(a => a.descricao.trim())
    if (acoesValidas.length === 0) {
      toast.error('Adicione pelo menos uma ação')
      return
    }
    setSalvandoPendencia(true)
    try {
      const res = await fetch('/api/pendencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projetoId: id,
          processoId: pendenciaForm.processoId || null,
          numeroPedido: pendenciaForm.numeroPedido.trim(),
          data: pendenciaForm.data,
          prazoResposta: pendenciaForm.prazoResposta,
          acoes: acoesValidas,
        }),
      })
      if (!res.ok) {
        const d = await res.json()
        toast.error(d.error || 'Erro ao criar pendência')
        return
      }
      toast.success('Pendência criada!')
      setModalPendencia(false)
      setPendenciaForm({ processoId: '', numeroPedido: '', data: '', prazoResposta: '', acoes: [{ descricao: '', responsavelId: '' }] })
      loadProjeto()
    } catch {
      toast.error('Erro ao criar pendência')
    } finally {
      setSalvandoPendencia(false)
    }
  }

  // ── Licença concedida ───────────────────────────────────────────
  function abrirModalLicenca() {
    setLicencaForm({
      numero: projeto?.licenca?.numero || '',
      dataEmissao: projeto?.licenca?.dataEmissao ? projeto.licenca.dataEmissao.split('T')[0] : HOJE_STR,
      dataValidade: projeto?.licenca?.dataValidade ? projeto.licenca.dataValidade.split('T')[0] : '',
      condicionantes: projeto?.licenca?.condicionantes || '',
      documentoUrl: projeto?.licenca?.documentoUrl || '',
    })
    setModalLicenca(true)
  }

  async function salvarLicenca() {
    if (!licencaForm.numero.trim() || !licencaForm.dataEmissao) {
      toast.error('Informe o número da licença e a data de emissão')
      return
    }
    setSalvandoLicenca(true)
    try {
      const res = await fetch('/api/licencas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projetoId: id,
          editarExistente: !!projeto?.licenca,
          numero: licencaForm.numero.trim(),
          dataEmissao: licencaForm.dataEmissao,
          dataValidade: licencaForm.dataValidade || null,
          condicionantes: licencaForm.condicionantes || null,
          documentoUrl: licencaForm.documentoUrl || null,
        }),
      })
      if (!res.ok) {
        const d = await res.json()
        toast.error(d.error || 'Erro ao registrar licença')
        return
      }
      toast.success('🎉 Licença registrada com sucesso!')
      setModalLicenca(false)
      loadProjeto()
    } catch {
      toast.error('Erro ao registrar licença')
    } finally {
      setSalvandoLicenca(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-green-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }
  if (!projeto) return null

  const pendencias = projeto.pendencias || []
  const licenciado  = !!projeto.licenca
  const grupos = agruparPorProcesso<any, any>(processos, pendencias, HOJE_STR)
  // A licença é uma por projeto: com mais de um protocolo, os outros seguem em andamento
  const podeCriarPendencia = !licenciado || processos.length > 1

  function renderPendencia(pendencia: any) {
    const totalAcoes = pendencia.acoes?.length || 0
    const concluidasAcoes = pendencia.acoes?.filter((a: any) => a.concluida).length || 0
    const isConcluida = pendencia.status === 'CONCLUIDA'
    const categoria = categoriaPendencia(pendencia, HOJE_STR)
    const catInfo = CATEGORIA_INFO[categoria]
    const expanded = isExpanded(pendencia)

    return (
      <div key={pendencia.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm flex">
        {/* Barra lateral — categoria da pendência */}
        <div className={`w-1.5 flex-shrink-0 ${catInfo.barColor}`} />

        <div className="flex-1 min-w-0">
          {/* Cabeçalho clicável (expandir/retrair) */}
          <button
            type="button"
            onClick={() => toggleExpand(pendencia.id, expanded)}
            className={`w-full px-4 sm:px-6 py-3 flex items-center gap-3 flex-wrap text-left transition-colors hover:brightness-[0.98] ${expanded ? 'border-b border-gray-50' : ''} ${catInfo.headerBg}`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-gray-900 text-sm">Pedido {pendencia.numeroPedido}</span>
              <span className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full ${catInfo.badgeColor}`}>
                {categoria === 'atrasada' && <AlertTriangle className="w-3 h-3" />}
                {catInfo.label}
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap ml-auto">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> {formatDate(pendencia.data)}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Prazo: {formatDate(pendencia.prazoResposta)}
              </span>
              {pendencia.dataEntrega && (
                <span className="flex items-center gap-1 text-green-700 font-medium">
                  <Check className="w-3.5 h-3.5" /> Entregue: {formatDate(pendencia.dataEntrega)}
                </span>
              )}
            </div>

            {expanded
              ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" />
              : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
          </button>

          {expanded ? (
            <>
              {/* Progresso */}
              <div className="px-4 sm:px-6 pt-3">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-gray-400">{concluidasAcoes} de {totalAcoes} ações concluídas</span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                  <div
                    className={`h-1.5 rounded-full transition-all duration-500 ${isConcluida ? 'bg-green-500' : 'bg-amber-400'}`}
                    style={{ width: totalAcoes > 0 ? `${(concluidasAcoes / totalAcoes) * 100}%` : '0%' }}
                  />
                </div>
              </div>

              {/* Protocolo a que pertence — só quando há o que escolher */}
              {(processos.length > 1 || (!pendencia.processoId && processos.length > 0)) && (
                <label className="px-4 sm:px-6 pt-3 flex items-center gap-2 flex-wrap text-xs text-gray-500">
                  Protocolo:
                  <select
                    value={pendencia.processoId || ''}
                    disabled={movendoId === pendencia.id}
                    onChange={e => moverPendencia(pendencia.id, e.target.value)}
                    className="px-2 py-1 border border-gray-200 rounded-lg text-xs bg-white max-w-full focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-50"
                  >
                    {!pendencia.processoId && <option value="">Definir protocolo...</option>}
                    {processos.map(p => (
                      <option key={p.id} value={p.id}>{labelTipoProcesso(p.tipo)} — {p.codigoOrgao}</option>
                    ))}
                  </select>
                </label>
              )}

              {/* Lista de ações */}
              <div className="px-4 sm:px-6 py-3 space-y-2">
                {(pendencia.acoes || []).map((acao: any) => (
                  acaoEditando === acao.id ? (
                    <div key={acao.id} className="flex flex-col gap-2 py-2 px-2 bg-gray-50 rounded-lg">
                      <input
                        value={formAcaoEdicao.descricao}
                        onChange={e => setFormAcaoEdicao(f => ({ ...f, descricao: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                        placeholder="Descrição da ação"
                      />
                      <select
                        value={formAcaoEdicao.responsavelId}
                        onChange={e => setFormAcaoEdicao(f => ({ ...f, responsavelId: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                      >
                        <option value="">Sem responsável definido</option>
                        {usuarios.map(u => <option key={u.id} value={u.id}>{labelUsuario(u)}</option>)}
                      </select>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setAcaoEditando(null)}
                          className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-100 rounded-lg"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={() => salvarEdicaoAcao(acao.id, pendencia.status)}
                          disabled={salvandoAcao}
                          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
                        >
                          <Save className="w-3 h-3" /> {salvandoAcao ? 'Salvando...' : 'Salvar'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div key={acao.id} className="flex items-start gap-3 py-1.5 group">
                      <button
                        onClick={() => toggleAcao(acao.id, acao.concluida, pendencia.status)}
                        disabled={isConcluida || togglingId === acao.id}
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors ${
                          acao.concluida
                            ? 'bg-green-600 border-green-600'
                            : 'border-gray-300 hover:border-green-500'
                        } ${isConcluida ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
                      >
                        {togglingId === acao.id
                          ? <Loader2 className="w-3 h-3 text-gray-400 animate-spin" />
                          : acao.concluida && <Check className="w-3 h-3 text-white" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm leading-snug ${acao.concluida ? 'text-gray-400 line-through' : 'text-gray-900'}`}>
                          {acao.descricao}
                        </p>
                        {acao.responsavel && (
                          <span className="text-xs text-gray-400">{acao.responsavel.nome}</span>
                        )}
                      </div>
                      {!isConcluida && (
                        <button
                          onClick={() => abrirEdicaoAcao(acao)}
                          className="p-1 text-gray-300 hover:text-blue-600 hover:bg-blue-50 rounded-md flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Editar ação / trocar responsável"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )
                ))}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => toggleExpand(pendencia.id, expanded)}
              className="w-full px-4 sm:px-6 py-2.5 flex items-center justify-between text-left hover:bg-gray-50/60 transition-colors"
            >
              <span className="text-xs text-gray-400">{concluidasAcoes} de {totalAcoes} ações concluídas</span>
              <span className="text-xs text-green-600 font-medium">Ver detalhes</span>
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">

      {/* ── Header ──────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <button
          onClick={() => router.push('/acompanhamento')}
          className="flex items-center gap-2 text-gray-500 hover:text-gray-700 font-medium text-sm w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </button>

        <div className="flex flex-col sm:flex-row sm:items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs text-gray-400">{projeto.codigo}</span>
              <h1 className="text-lg sm:text-xl font-bold text-gray-900 truncate">
                {projeto.imovelNome || projeto.cliente?.nome}
              </h1>
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {licenciado ? (
                <span className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-800">
                  <Award className="w-3.5 h-3.5" /> Licenciado
                </span>
              ) : (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                  ⏳ Em processo
                </span>
              )}
              {/* Tipo de serviço — editável inline */}
              {editandoTipo ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    value={novoTipo}
                    onChange={e => setNovoTipo(e.target.value)}
                    className="text-xs border border-gray-300 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-green-500 bg-white"
                    autoFocus
                  >
                    <option value="">Selecione...</option>
                    <option value="Licenciamento Ambiental (LAU/LAR)">Licenciamento Ambiental (LAU/LAR)</option>
                    <option value="LAUR - Licença Ambiental Única Rural">LAUR - Licença Ambiental Única Rural</option>
                    <option value="Outorga / Recursos Hídricos (OSI)">Outorga / Recursos Hídricos (OSI)</option>
                    <option value="Outros">Outros</option>
                  </select>
                  <button onClick={salvarTipoServico} disabled={salvandoTipo || !novoTipo}
                    className="flex items-center gap-1 text-xs font-medium text-green-600 hover:text-green-700 disabled:opacity-40">
                    {salvandoTipo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Salvar
                  </button>
                  <button onClick={() => setEditandoTipo(false)}
                    className="text-xs text-gray-400 hover:text-gray-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => { setNovoTipo(projeto.tipoServico || ''); setEditandoTipo(true) }}
                  className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 group"
                  title="Clique para alterar o tipo de serviço (define o caminho usado no SIGLA)"
                >
                  <span>{servicoPrestado(projeto)}{projeto.municipio ? ` • ${projeto.municipio}` : ''}</span>
                  <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {!licenciado && podeLicencas && (
              <button
                onClick={abrirModalLicenca}
                className="flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-semibold transition-colors flex-1 sm:flex-none"
              >
                <Award className="w-4 h-4" /> Licença Concedida
              </button>
            )}
            <ExcluirProjetoButton
              projetoId={projeto.id}
              codigo={projeto.codigo}
              nome={projeto.imovelNome || projeto.cliente?.nome}
              onDeleted={() => router.push('/acompanhamento')}
            />
          </div>
        </div>
      </div>

      {/* ── Info Cards ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 text-gray-400 mb-1">
            <Home className="w-3.5 h-3.5" />
            <span className="text-xs">Fazenda</span>
          </div>
          <p className="font-semibold text-sm text-gray-900 truncate">{projeto.imovelNome || '—'}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 text-gray-400 mb-1">
            <MapPin className="w-3.5 h-3.5" />
            <span className="text-xs">Localização</span>
          </div>
          <p className="font-semibold text-sm text-gray-900 truncate">
            {[projeto.municipio, projeto.estado].filter(Boolean).join(' / ') || '—'}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 text-gray-400 mb-1">
            <BarChart2 className="w-3.5 h-3.5" />
            <span className="text-xs">Área</span>
          </div>
          <p className="font-semibold text-sm text-gray-900 truncate">
            {projeto.areaHectares ? `${Number(projeto.areaHectares).toLocaleString('pt-BR')} ha` : '—'}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 text-gray-400 mb-1">
            <Hash className="w-3.5 h-3.5" />
            <span className="text-xs">{processos.length > 1 ? `Processos (${processos.length})` : 'Nº do processo'}</span>
          </div>
          <p className="font-semibold text-sm text-gray-900 truncate font-mono">
            {processos[0]?.codigoOrgao || projeto.protocoloCodigoOrgao || '—'}
          </p>
          {processos.length > 1 && <p className="text-xs text-gray-400 mt-0.5">+{processos.length - 1} outro{processos.length > 2 ? 's' : ''} abaixo</p>}
          {processos.length <= 1 && projeto.protocoloData && <p className="text-xs text-gray-400 mt-0.5">{formatDate(projeto.protocoloData)}</p>}
        </div>
      </div>

      {/* ── Protocolos e pendências: um bloco por protocolo ─── */}
      <section className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="font-semibold text-gray-900">Protocolos e pendências</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {processos.length} protocolo{processos.length === 1 ? '' : 's'} ·{' '}
              {pendencias.filter((p: any) => p.status === 'ABERTA').length} pendência(s) aberta(s) de {pendencias.length}
            </p>
          </div>
          <button
            onClick={() => setModalProcesso({ processoId: null })}
            className="flex items-center gap-1.5 px-3 py-2 text-sm text-green-700 border border-green-200 bg-white hover:bg-green-50 rounded-xl font-medium"
          >
            <Plus className="w-4 h-4" /> Adicionar protocolo
          </button>
        </div>

        {erroProcessos && (
          <div className="flex items-center gap-2 flex-wrap text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {erroProcessos}
            <button onClick={carregarProcessos} className="font-semibold underline">Tentar de novo</button>
          </div>
        )}

        {grupos.length === 0 && !erroProcessos && (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <FileText className="w-9 h-9 mx-auto mb-3 text-gray-300" />
            <p className="text-sm font-semibold text-gray-700 mb-1">Nenhum protocolo registrado</p>
            <p className="text-xs text-gray-500">Adicione o protocolo para acompanhar as pendências dele aqui.</p>
          </div>
        )}

        {grupos.map(({ processo: p, pendencias: lista, abertas, dias }) => (
          <div key={p?.id || 'sem-protocolo'} className={`rounded-2xl border bg-white overflow-hidden ${p ? 'border-gray-200' : 'border-amber-200'}`}>
            <div className={`px-4 py-3 flex items-start justify-between gap-3 flex-wrap ${p ? '' : 'bg-amber-50'}`}>
              {p ? (
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900">{labelTipoProcesso(p.tipo)}</p>
                  <p className="font-mono text-sm text-gray-700 break-all">{p.codigoOrgao}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {ehDataPura(p.data)
                      ? `Protocolado em ${formatDate(p.data)} · há ${Math.max(0, Math.floor((Date.now() - new Date(p.data).getTime()) / 86_400_000))} dias`
                      : <span className="text-amber-700">Data do protocolo não informada: edite para corrigir</span>}
                  </p>
                </div>
              ) : (
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-amber-900">Sem protocolo definido</p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    {processos.length > 0
                      ? 'Abra cada pendência e escolha a qual protocolo ela pertence.'
                      : 'Ao adicionar o primeiro protocolo, estas pendências passam para ele.'}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-1 flex-wrap">
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                  abertas.length === 0 ? 'bg-green-100 text-green-800'
                    : dias !== null && dias < 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                }`}>
                  {abertas.length === 0
                    ? 'Sem pendência aberta'
                    : `${abertas.length} aberta${abertas.length > 1 ? 's' : ''} · ${textoPrazo(dias)}`}
                </span>
                {p && (
                  <>
                    <button
                      onClick={() => setModalProcesso({ processoId: p.id })}
                      className="p-1.5 text-gray-400 hover:text-green-700 hover:bg-green-50 rounded-lg"
                      title="Editar protocolo" aria-label={`Editar protocolo ${p.codigoOrgao}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {souDirecao && (
                      <button
                        onClick={() => removerProcesso(p)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                        title="Remover protocolo (direção)" aria-label={`Remover protocolo ${p.codigoOrgao}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {(lista.length > 0 || (p && podeCriarPendencia)) && (
              <div className="border-t border-gray-100 bg-gray-50/60 p-3 space-y-3">
                {lista.map(renderPendencia)}
                {p && podeCriarPendencia && (
                  <button
                    onClick={() => abrirNovaPendencia(p.id)}
                    className="flex items-center gap-1.5 px-1 text-sm text-green-700 hover:text-green-800 font-medium"
                  >
                    <Plus className="w-4 h-4" /> Nova pendência neste protocolo
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {processos.length === 0 && !licenciado && !erroProcessos && (
          <button
            onClick={() => abrirNovaPendencia('')}
            className="flex items-center gap-1.5 text-sm text-green-700 hover:text-green-800 font-medium"
          >
            <Plus className="w-4 h-4" /> Nova pendência
          </button>
        )}
      </section>

      {/* CAR — linha própria */}
      {projeto.car && (
        <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 text-gray-400 mb-1">
            <FileText className="w-3.5 h-3.5" />
            <span className="text-xs">CAR</span>
          </div>
          <p className="font-semibold text-sm text-gray-900 font-mono" style={{ wordBreak: 'break-all' }}>
            {projeto.car}
          </p>
        </div>
      )}

      {/* ── Caminho explícito de verificação no SIGLA ──────────── */}
      <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
          <span className="text-xs font-medium text-gray-500">🧭 Caminho de verificação no SIGLA</span>
          {!editandoCaminho && (
            <button
              onClick={() => { setNovoCaminho(projeto.caminhoSIGLA || ''); setEditandoCaminho(true) }}
              className="flex items-center gap-1 text-xs text-green-600 hover:text-green-700 font-medium"
            >
              <Pencil className="w-3 h-3" /> Alterar
            </button>
          )}
        </div>

        {editandoCaminho ? (
          <div className="flex flex-col gap-2">
            <select
              value={novoCaminho}
              onChange={e => setNovoCaminho(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-white"
              autoFocus
            >
              {CAMINHOS_SIGLA.map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditandoCaminho(false)} className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-50 rounded-lg">
                Cancelar
              </button>
              <button onClick={salvarCaminhoSigla} disabled={salvandoCaminho}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
                <Save className="w-3 h-3" /> {salvandoCaminho ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-800">
            {CAMINHOS_SIGLA.find(c => c.value === (projeto.caminhoSIGLA || ''))?.label}
          </p>
        )}
        <p className="text-xs text-gray-400 mt-1.5">
          Escolha explícita — o robô usa isso em vez de tentar adivinhar pelo nome do serviço.
        </p>
      </div>

      {/* ── Credenciais de acesso ao SIGLA (CPF + senha do cliente) ── */}
      <div className="bg-white rounded-xl border border-gray-100 p-3 sm:p-4">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
          <span className="text-xs font-medium text-gray-500">🔑 Acesso ao SIGLA (CPF + senha)</span>
          {!editandoCredSigla && (
            <button
              onClick={() => {
                const creds = projeto.credenciais ? (() => { try { return JSON.parse(projeto.credenciais) } catch { return {} } })() : {}
                setCredSiglaForm({ login: creds.SIGLA?.login || '', senha: '' })
                setEditandoCredSigla(true)
              }}
              className="flex items-center gap-1 text-xs text-green-600 hover:text-green-700 font-medium"
            >
              <Pencil className="w-3 h-3" /> {(() => {
                const creds = projeto.credenciais ? (() => { try { return JSON.parse(projeto.credenciais) } catch { return {} } })() : {}
                return creds.SIGLA?.login ? 'Editar' : 'Adicionar'
              })()}
            </button>
          )}
        </div>

        {editandoCredSigla ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={credSiglaForm.login}
              onChange={e => setCredSiglaForm(p => ({ ...p, login: e.target.value }))}
              placeholder="CPF (ex: 000.000.000-00)"
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
            />
            <input
              value={credSiglaForm.senha}
              onChange={e => setCredSiglaForm(p => ({ ...p, senha: e.target.value }))}
              placeholder="Senha (em branco = manter a atual)"
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
            />
            <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
              <button
                onClick={() => setEditandoCredSigla(false)}
                className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-50 rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={salvarCredSigla}
                disabled={salvandoCredSigla}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
              >
                <Save className="w-3 h-3" /> {salvandoCredSigla ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        ) : (() => {
          const creds = projeto.credenciais ? (() => { try { return JSON.parse(projeto.credenciais) } catch { return {} } })() : {}
          return creds.SIGLA?.login ? (
            <div className="flex flex-wrap gap-4 text-sm">
              <span><span className="text-gray-400">CPF:</span> <span className="font-mono text-gray-800">{creds.SIGLA.login}</span></span>
              <span><span className="text-gray-400">Senha:</span> <SenhaRevelavel projetoId={projeto.id} sistema="SIGLA" temSenha={!!creds.SIGLA.temSenha} /></span>
            </div>
          ) : (
            <p className="text-sm text-gray-400 italic">
              Sem credenciais cadastradas — necessário para o robô consultar o SIGLA automaticamente.
            </p>
          )
        })()}
      </div>

      {/* ── Licença concedida (se existir) ─────────────────────── */}
      {licenciado && (
        <div className="bg-white rounded-2xl border border-green-100 p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-green-600" /> Licença
            </h3>
            {podeLicencas && <button
              onClick={abrirModalLicenca}
              className="text-xs text-green-600 hover:text-green-700 font-medium"
            >
              Editar
            </button>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <span className="text-xs text-gray-400">Número</span>
              <p className="font-semibold text-sm text-gray-900">{projeto.licenca.numero}</p>
            </div>
            <div>
              <span className="text-xs text-gray-400">Data de Emissão</span>
              <p className="font-semibold text-sm text-gray-900">{formatDate(projeto.licenca.dataEmissao)}</p>
            </div>
            <div>
              <span className="text-xs text-gray-400">Validade</span>
              <p className="font-semibold text-sm text-gray-900">{projeto.licenca.dataValidade ? formatDate(projeto.licenca.dataValidade) : '—'}</p>
            </div>
            <div>
              <span className="text-xs text-gray-400">Documento</span>
              {projeto.licenca.documentoUrl ? (
                <a href={projeto.licenca.documentoUrl} target="_blank" rel="noopener noreferrer" className="block font-semibold text-sm text-green-600 hover:underline truncate">
                  Abrir arquivo
                </a>
              ) : (
                <p className="font-semibold text-sm text-gray-400">—</p>
              )}
            </div>
          </div>
          {projeto.licenca.condicionantes && (
            <div className="mt-3 pt-3 border-t border-gray-50">
              <span className="text-xs text-gray-400">Condicionantes</span>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{projeto.licenca.condicionantes}</p>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          MODAL VERIFICAR AGORA
          ══════════════════════════════════════════════════════ */}
      {/* ══════════════════════════════════════════════════════
          MODAL NOVA PENDÊNCIA
          ══════════════════════════════════════════════════════ */}
      {modalPendencia && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden modal-panel-flex flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
              <div>
                <h2 className="font-bold text-gray-900">📌 Nova Pendência</h2>
                <p className="text-xs text-gray-500 mt-0.5">Solicitação de informações complementares do órgão</p>
              </div>
              <button
                onClick={() => setModalPendencia(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulário */}
            <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
              {processos.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Protocolo</label>
                  <select
                    value={pendenciaForm.processoId}
                    onChange={e => setPendenciaForm(p => ({ ...p, processoId: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    {!pendenciaForm.processoId && <option value="">Escolha o protocolo...</option>}
                    {processos.map(p => (
                      <option key={p.id} value={p.id}>{labelTipoProcesso(p.tipo)} — {p.codigoOrgao}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Número do Pedido</label>
                  <input
                    type="text"
                    value={pendenciaForm.numeroPedido}
                    onChange={e => setPendenciaForm(p => ({ ...p, numeroPedido: e.target.value }))}
                    placeholder="Ex: 001/2026"
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Data</label>
                  <input
                    type="date"
                    value={pendenciaForm.data}
                    onChange={e => setPendenciaForm(p => ({ ...p, data: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Prazo de Resposta</label>
                  <input
                    type="date"
                    value={pendenciaForm.prazoResposta}
                    onChange={e => setPendenciaForm(p => ({ ...p, prazoResposta: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
              </div>
              <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
                ⚠️ O prazo de resposta é a data final para a entrega de todas as ações listadas abaixo.
              </p>

              {/* Ações */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium text-gray-700">Ações a serem feitas</label>
                  <button
                    onClick={adicionarAcaoForm}
                    className="flex items-center gap-1 text-xs text-green-600 hover:text-green-700 font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar ação
                  </button>
                </div>
                <div className="space-y-2">
                  {pendenciaForm.acoes.map((acao, idx) => (
                    <div key={idx} className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                      <div className="flex items-start gap-2">
                        <div className="flex-1 space-y-2">
                          <input
                            type="text"
                            value={acao.descricao}
                            onChange={e => atualizarAcaoForm(idx, 'descricao', e.target.value)}
                            placeholder="Breve descrição da ação"
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                          />
                          <select
                            value={acao.responsavelId}
                            onChange={e => atualizarAcaoForm(idx, 'responsavelId', e.target.value)}
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                          >
                            <option value="">Responsável...</option>
                            {usuarios.map(u => <option key={u.id} value={u.id}>{labelUsuario(u)}</option>)}
                          </select>
                        </div>
                        {pendenciaForm.acoes.length > 1 && (
                          <button
                            onClick={() => removerAcaoForm(idx)}
                            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg flex-shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Ações do modal */}
            <div className="px-6 pb-5 pt-3 flex gap-2 flex-shrink-0 border-t border-gray-50">
              <button
                onClick={criarPendencia}
                disabled={salvandoPendencia}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors"
              >
                {salvandoPendencia ? <Loader2 className="w-4 h-4 animate-spin" /> : '💾'}
                Salvar Pendência
              </button>
              <button
                onClick={() => setModalPendencia(false)}
                className="px-5 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-xl text-sm font-medium"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          MODAL LICENÇA CONCEDIDA
          ══════════════════════════════════════════════════════ */}
      {modalLicenca && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden modal-panel-flex flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
              <div>
                <h2 className="font-bold text-gray-900">🏅 Licença Concedida</h2>
                <p className="text-xs text-gray-500 mt-0.5">Registre os dados da licença emitida pelo órgão</p>
              </div>
              <button
                onClick={() => setModalLicenca(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulário */}
            <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Número da Licença</label>
                <input
                  type="text"
                  value={licencaForm.numero}
                  onChange={e => setLicencaForm(p => ({ ...p, numero: e.target.value }))}
                  placeholder="Ex: LO 1234/2026"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Data de Emissão</label>
                  <input
                    type="date"
                    value={licencaForm.dataEmissao}
                    onChange={e => setLicencaForm(p => ({ ...p, dataEmissao: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Data de Validade</label>
                  <input
                    type="date"
                    value={licencaForm.dataValidade}
                    onChange={e => setLicencaForm(p => ({ ...p, dataValidade: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Condicionantes</label>
                <textarea
                  value={licencaForm.condicionantes}
                  onChange={e => setLicencaForm(p => ({ ...p, condicionantes: e.target.value }))}
                  placeholder="Condições impostas pelo órgão para a manutenção da licença"
                  rows={3}
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500 resize-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Documento da Licença</label>
                <input
                  type="text"
                  value={licencaForm.documentoUrl}
                  onChange={e => setLicencaForm(p => ({ ...p, documentoUrl: e.target.value }))}
                  placeholder="Link/caminho do arquivo (upload em breve)"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <p className="text-xs text-gray-400 mt-1">
                  O upload direto de arquivo ainda será implementado — por ora, informe um link/caminho.
                </p>
              </div>
            </div>

            {/* Ações do modal */}
            <div className="px-6 pb-5 pt-3 flex gap-2 flex-shrink-0 border-t border-gray-50">
              <button
                onClick={salvarLicenca}
                disabled={salvandoLicenca}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors"
              >
                {salvandoLicenca ? <Loader2 className="w-4 h-4 animate-spin" /> : '💾'}
                Salvar Licença
              </button>
              <button
                onClick={() => setModalLicenca(false)}
                className="px-5 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-xl text-sm font-medium"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {modalProcesso && (
        <ProcessoOrgaoModal
          projetoId={id}
          processoId={modalProcesso.processoId}
          onClose={() => setModalProcesso(null)}
          onSaved={() => { setModalProcesso(null); carregarProcessos().then(loadProjeto) }}
        />
      )}
    </div>
  )
}

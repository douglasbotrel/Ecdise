'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Loader2, Save } from 'lucide-react'
import { DOCUMENTOS_MINIMOS, MENSAGEM_PADRAO, type ConfigCobranca } from '@/lib/cobranca'

const PESSOA = { PF: 'pessoa física', PJ: 'empresa', TODOS: '' }

export function ConfigCobrancaForm({ config, onSalvo }: { config: ConfigCobranca; onSalvo: () => Promise<any> }) {
  const [form, setForm] = useState<ConfigCobranca>(config)
  const [salvando, setSalvando] = useState(false)
  const mudar = (p: Partial<ConfigCobranca>) => setForm(f => ({ ...f, ...p }))
  const mudarDoc = (chave: string, p: any) => setForm(f => ({ ...f, documentos: { ...f.documentos, [chave]: { ...f.documentos[chave], ...p } } }))

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    try {
      const res = await fetch('/api/cobrancas/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(d.error || 'Não foi possível salvar'); return }
      setForm(d.config)
      toast.success('Configuração salva')
      onSalvo()
    } catch { toast.error('Sem conexão. Tente novamente.') }
    finally { setSalvando(false) }
  }

  return (
    <form onSubmit={salvar} className="space-y-6 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium text-gray-700">Nome da consultoria
          <input value={form.consultoria} onChange={e => mudar({ consultoria: e.target.value })} placeholder="Assina a mensagem" className="input-field mt-1.5 font-normal" />
        </label>
        <label className="text-sm font-medium text-gray-700">Dias entre cobranças do mesmo item
          <input type="number" min={0} max={60} value={form.intervaloDias} onChange={e => mudar({ intervaloDias: e.target.value as any })} className="input-field mt-1.5 font-normal" />
        </label>
        <label className="text-sm font-medium text-gray-700">Dias para o cliente responder
          <input type="number" min={1} max={60} value={form.prazoDias} onChange={e => mudar({ prazoDias: e.target.value as any })} className="input-field mt-1.5 font-normal" />
        </label>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="cfg-mensagem" className="text-sm font-medium text-gray-700">Texto da mensagem</label>
          <button type="button" onClick={() => mudar({ mensagem: MENSAGEM_PADRAO })} className="text-xs font-medium text-green-700 hover:underline">Voltar ao texto padrão</button>
        </div>
        <textarea id="cfg-mensagem" rows={9} value={form.mensagem} onChange={e => mudar({ mensagem: e.target.value })} className="input-field resize-y" />
        <p className="mt-1 text-xs text-gray-500">O sistema troca {'{nome}'}, {'{remetente}'} (quem envia e a consultoria), {'{itens}'} e {'{prazo}'}.</p>
      </div>

      <div>
        <h2 className="text-sm font-medium text-gray-700">Documentos pedidos em todo processo ambiental</h2>
        <p className="mb-2 text-xs text-gray-500">
          Pedidos a partir do contrato assinado e do projeto em operação. A validade conta do dia em que o arquivo entrou no sistema e só vale até o protocolo. Em branco, não vence. Documentos de cada serviço ficam em <Link href="/configuracoes?aba=servicos" className="underline">Cadastro Base</Link>.
        </p>
        <ul className="divide-y divide-gray-50">
          {DOCUMENTOS_MINIMOS.map(d => {
            const a = form.documentos[d.chave]
            return (
              <li key={d.chave} className="grid items-center gap-2 py-2.5 sm:grid-cols-[1.3fr_1.5fr_auto]">
                <label className="flex items-center gap-2 text-sm text-gray-800">
                  <input type="checkbox" checked={a.ativo} onChange={e => mudarDoc(d.chave, { ativo: e.target.checked })} className="h-4 w-4 accent-green-600" />
                  <span>{d.titulo}{PESSOA[d.pessoa] && <span className="text-xs text-gray-500"> · {PESSOA[d.pessoa]}</span>}</span>
                </label>
                <input value={a.instrucao} disabled={!a.ativo} onChange={e => mudarDoc(d.chave, { instrucao: e.target.value })} aria-label={`Instrução de ${d.titulo}`} placeholder="Instrução para o cliente" className="input-field disabled:opacity-50" />
                <label className="flex items-center gap-1.5 text-xs text-gray-500">
                  <input type="number" min={1} max={3650} value={a.validadeDias ?? ''} disabled={!a.ativo} aria-label={`Validade de ${d.titulo} em dias`}
                    onChange={e => mudarDoc(d.chave, { validadeDias: e.target.value || null })} className="input-field w-24 disabled:opacity-50" /> dias
                </label>
              </li>
            )
          })}
        </ul>
      </div>

      <button disabled={salvando} className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
        {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar
      </button>
    </form>
  )
}

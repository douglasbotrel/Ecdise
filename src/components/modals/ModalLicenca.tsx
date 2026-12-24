'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Award, Loader2, X } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { TIPOS_LICENCA, ehTipoAgua, infoTipo, normalizarTipoLicenca } from '@/lib/tiposLicenca'
import { enviarArquivo } from '@/lib/enviarArquivo'
import { conferirValores } from '@/lib/conferirValores'
import { hojeISO, toInputDate } from '@/lib/utils'

interface Props {
  projetoId: string
  licenca?: any | null // com licença: edita; sem: registra uma nova no projeto
  onClose: () => void
  onSalvo: () => void
}

const texto = (v: any) => (v === null || v === undefined ? '' : String(v))

// Formulário único de licença dentro do projeto (Operacional e Acompanhamento).
// Monte só quando abrir: o estado inicial vem da licença recebida.
export function ModalLicenca({ projetoId, licenca, onClose, onSalvo }: Props) {
  useLockBodyScroll(true)
  const [salvando, setSalvando] = useState(false)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [form, setForm] = useState<Record<string, string>>({
    tipo: normalizarTipoLicenca(licenca?.tipo),
    numero: texto(licenca?.numero),
    dataEmissao: licenca?.dataEmissao ? toInputDate(licenca.dataEmissao) : hojeISO(),
    dataValidade: licenca?.dataValidade ? toInputDate(licenca.dataValidade) : '',
    areaPermitida: texto(licenca?.areaPermitida),
    atividadePermitida: texto(licenca?.atividadePermitida),
    vazao: texto(licenca?.vazao),
    tipoOutorga: texto(licenca?.tipoOutorga),
    condicionantes: texto(licenca?.condicionantes),
    documentoUrl: texto(licenca?.documentoUrl),
  })
  const agua = ehTipoAgua(form.tipo)

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!form.numero.trim() || !form.dataEmissao) {
      toast.error('Informe o número da licença e a data de emissão')
      return
    }
    if (!(await conferirValores('/api/licencas', { ...form, ...(agua ? { areaPermitida: null } : { vazao: null }) }))) return
    setSalvando(true)
    try {
      let documentoUrl = form.documentoUrl
      if (arquivo) {
        try {
          documentoUrl = (await enviarArquivo(arquivo, { projetoId, tipo: 'licenca', categoria: 'LICENCA' })).url
          // Se salvar falhar depois daqui, a nova tentativa não reenvia o arquivo
          setArquivo(null)
          setForm(p => ({ ...p, documentoUrl }))
        } catch (err: any) {
          toast.error(`Arquivo não enviado: ${err?.message || 'erro'} A licença ainda não foi salva.`)
          return
        }
      }
      // Só os campos do tipo escolhido: trocar de Atividade para Outorga não deixa sobra
      const dados = {
        ...form,
        documentoUrl,
        numero: form.numero.trim(),
        dataValidade: form.dataValidade || null,
        areaPermitida: agua ? null : form.areaPermitida || null,
        atividadePermitida: agua ? null : form.atividadePermitida || null,
        vazao: agua ? form.vazao || null : null,
        tipoOutorga: agua ? form.tipoOutorga || null : null,
      }
      const res = await fetch(licenca ? `/api/licencas/${licenca.id}` : '/api/licencas', {
        method: licenca ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(licenca ? dados : { ...dados, projetoId }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        toast.error(d.error || 'Erro ao salvar licença')
        return
      }
      toast.success(licenca ? 'Licença atualizada!' : '🏅 Licença registrada! Complete o plano de ação na aba Licenças.')
      onSalvo()
    } catch { toast.error('Erro ao salvar licença') }
    finally { setSalvando(false) }
  }

  const campo = (nome: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`lic-${nome}`} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
      <input id={`lic-${nome}`} type="text" value={form[nome]} className="input-field"
        onChange={e => setForm(p => ({ ...p, [nome]: e.target.value }))} {...props} />
    </div>
  )

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <form onSubmit={salvar} className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden modal-panel-flex flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
          <div>
            <h2 className="font-bold text-gray-900">🏅 {licenca ? 'Editar licença' : 'Registrar licença'}</h2>
            <p className="text-xs text-gray-500 mt-0.5">O projeto pode ter mais de uma, de tipos diferentes.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
          <div>
            <label htmlFor="lic-tipo" className="block text-sm font-medium text-gray-700 mb-1.5">Tipo</label>
            <select id="lic-tipo" value={form.tipo} onChange={e => setForm(p => ({ ...p, tipo: e.target.value }))} className="input-field">
              {TIPOS_LICENCA.map(t => <option key={t.chave} value={t.chave}>{t.descricao}</option>)}
            </select>
          </div>
          {campo('numero', 'Número da licença *', { placeholder: infoTipo(form.tipo).placeholderNumero, autoFocus: true })}
          <div className="grid grid-cols-2 gap-3">
            {campo('dataEmissao', 'Data de emissão *', { type: 'date' })}
            {campo('dataValidade', 'Data de validade', { type: 'date' })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {agua ? (<>
              {campo('vazao', 'Vazão (m³/h)', { type: 'number', step: 'any', min: 0 })}
              {campo('tipoOutorga', 'Tipo de outorga', { placeholder: 'Ex: Superficial' })}
            </>) : (<>
              {campo('areaPermitida', 'Área permitida (ha)', { type: 'number', step: 'any', min: 0 })}
              {campo('atividadePermitida', 'Atividade permitida', { placeholder: 'Ex: Pecuária' })}
            </>)}
          </div>
          <div>
            <label htmlFor="lic-condicionantes" className="block text-sm font-medium text-gray-700 mb-1.5">Condicionantes (observações)</label>
            <textarea id="lic-condicionantes" rows={3} value={form.condicionantes} className="input-field resize-none"
              onChange={e => setForm(p => ({ ...p, condicionantes: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="lic-arquivo" className="block text-sm font-medium text-gray-700 mb-1.5">Arquivo da licença</label>
            <input id="lic-arquivo" type="file" accept=".pdf,.jpg,.jpeg,.png,.zip,.doc,.docx" className="block w-full text-sm text-gray-600"
              onChange={e => setArquivo(e.target.files?.[0] || null)} />
            {form.documentoUrl && !arquivo && <p className="text-xs text-gray-500 mt-1">Já há um documento. Escolha outro só para substituir.</p>}
          </div>
        </div>

        <div className="px-6 pb-5 pt-3 flex gap-2 flex-shrink-0 border-t border-gray-50">
          <button type="submit" disabled={salvando}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors">
            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />} Salvar Licença
          </button>
          <button type="button" onClick={onClose} className="px-5 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-xl text-sm font-medium">
            Cancelar
          </button>
        </div>
      </form>
    </div>
  )
}

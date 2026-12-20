'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { DEPARTAMENTO_LABELS, ROLE_LABELS } from '@/lib/utils'

const INPUT = 'w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-500'
const BOTAO = 'px-5 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold rounded-xl text-sm flex items-center gap-2'

export default function PerfilPage() {
  const [usuario, setUsuario] = useState<any>(null)
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [senha, setSenha] = useState({ atual: '', nova: '', repetir: '' })
  const [salvando, setSalvando] = useState<'dados' | 'senha' | null>(null)

  useEffect(() => {
    fetch('/api/perfil')
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(({ usuario: u }) => { setUsuario(u); setNome(u.nome); setTelefone(u.telefone || '') })
      .catch(() => toast.error('Erro ao carregar o perfil'))
  }, [])

  async function salvar(qual: 'dados' | 'senha', body: any, sucesso: string): Promise<boolean> {
    setSalvando(qual)
    try {
      const res = await fetch('/api/perfil', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(d.error || 'Erro ao salvar'); return false }
      setUsuario(d.usuario)
      toast.success(sucesso)
      return true
    } catch {
      toast.error('Erro ao salvar')
      return false
    } finally {
      setSalvando(null)
    }
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault()
    if (senha.nova !== senha.repetir) { toast.error('A repetição não confere com a nova senha'); return }
    if (await salvar('senha', { senhaAtual: senha.atual, novaSenha: senha.nova }, 'Senha alterada!')) {
      setSenha({ atual: '', nova: '', repetir: '' })
    }
  }

  if (!usuario) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-8 h-8 border-4 border-green-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Meu Perfil</h1>
        <p className="text-gray-500 text-sm mt-1">
          {usuario.email} · {ROLE_LABELS[usuario.role] || usuario.role} · {DEPARTAMENTO_LABELS[usuario.departamento] || usuario.departamento}
        </p>
      </div>

      <form
        onSubmit={e => { e.preventDefault(); salvar('dados', { nome, telefone }, 'Perfil atualizado!') }}
        className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4"
      >
        <h2 className="font-semibold text-gray-900">Meus dados</h2>
        <div>
          <label htmlFor="nome" className="block text-sm font-medium text-gray-700 mb-1.5">Nome</label>
          <input id="nome" className={INPUT} value={nome} onChange={e => setNome(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="telefone" className="block text-sm font-medium text-gray-700 mb-1.5">Telefone</label>
          <input id="telefone" className={INPUT} value={telefone} onChange={e => setTelefone(e.target.value)} placeholder="(00) 00000-0000" />
        </div>
        <button type="submit" disabled={salvando !== null} className={BOTAO}>
          {salvando === 'dados' && <Loader2 className="w-4 h-4 animate-spin" />} Salvar dados
        </button>
      </form>

      <form onSubmit={trocarSenha} className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-gray-900">Trocar senha</h2>
          <p className="text-xs text-gray-500 mt-0.5">Pelo menos 8 caracteres, com uma letra maiúscula e um número.</p>
        </div>
        {([
          ['atual', 'Senha atual', 'current-password'],
          ['nova', 'Nova senha', 'new-password'],
          ['repetir', 'Repita a nova senha', 'new-password'],
        ] as const).map(([campo, label, auto]) => (
          <div key={campo}>
            <label htmlFor={campo} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
            <input id={campo} type="password" autoComplete={auto} className={INPUT} required
              value={senha[campo]} onChange={e => setSenha(p => ({ ...p, [campo]: e.target.value }))} />
          </div>
        ))}
        <button type="submit" disabled={salvando !== null} className={BOTAO}>
          {salvando === 'senha' && <Loader2 className="w-4 h-4 animate-spin" />} Trocar senha
        </button>
      </form>
    </div>
  )
}

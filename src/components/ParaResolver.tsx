'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, MessageCircle } from 'lucide-react'
import type { ItemRevisao } from '@/lib/revisaoAdm'

const VISIVEIS = 5

// Quadro do ADM: o que corrigir e quais clientes cobrar. Para os outros perfis (a API responde 403) ou sem nada a resolver, não aparece.
export function ParaResolver() {
  const [itens, setItens] = useState<ItemRevisao[]>([])

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(async d => {
      if (!['ADMIN', 'GESTOR_GERAL'].includes((d.usuario || d)?.role)) return
      const res = await fetch('/api/revisao-adm')
      if (res.ok) setItens((await res.json()).itens || [])
    }).catch(() => {})
  }, [])

  if (itens.length === 0) return null
  const cobrar = itens.filter(i => i.cobranca)
  const resolver = itens.filter(i => !i.cobranca)
  return (
    <div className="space-y-4">
      {resolver.length > 0 && <Bloco titulo="Para resolver" dica="Cada aviso some quando for corrigido." itens={resolver} icone={AlertTriangle} />}
      {cobrar.length > 0 && <Bloco titulo="Cobrar clientes" dica="A mensagem só sai com o seu OK." itens={cobrar} icone={MessageCircle} />}
    </div>
  )
}

function Bloco({ titulo, dica, itens, icone: Icone }: { titulo: string; dica: string; itens: ItemRevisao[]; icone: typeof AlertTriangle }) {
  const [todos, setTodos] = useState(false)
  const lista = todos ? itens : itens.slice(0, VISIVEIS)

  return (
    <section aria-label={titulo} className="bg-white rounded-2xl border border-amber-200 overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3 bg-amber-50 border-b border-amber-200">
        <Icone className="w-4 h-4 text-amber-600 flex-shrink-0" />
        <h2 className="text-sm font-semibold text-amber-900">{titulo} ({itens.length})</h2>
        <p className="text-xs text-amber-700 hidden sm:block">{dica}</p>
      </div>
      <ul className="divide-y divide-gray-50">
        {lista.map(i => (
          <li key={i.id} className="flex items-center gap-3 px-5 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900">{i.titulo}</p>
              <p className="text-xs text-gray-500 truncate" title={i.detalhe}>{i.detalhe}</p>
            </div>
            <Link href={i.link} className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 px-3 py-1.5 rounded-lg flex-shrink-0">
              {i.acao} <ArrowRight className="w-3 h-3" />
            </Link>
          </li>
        ))}
      </ul>
      {itens.length > VISIVEIS && (
        <button onClick={() => setTodos(t => !t)} className="w-full py-2.5 text-xs font-medium text-gray-600 hover:bg-gray-50 border-t border-gray-50">
          {todos ? 'Mostrar menos' : `Ver todos (${itens.length})`}
        </button>
      )}
    </section>
  )
}

'use client'

import { toast } from 'sonner'
import { UserRound } from 'lucide-react'
import { pedirTexto } from '@/components/ui/dialogo'

// Tarefa parada por causa do cliente: o texto vai para a lista de cobrança do ADM.
export function AguardandoCliente({ tarefaId, atual, onSaved }: { tarefaId: string; atual: string | null; onSaved: () => void }) {
  async function salvar(texto: string | null) {
    try {
      const res = await fetch('/api/tarefas', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: tarefaId, aguardandoCliente: texto }),
      })
      if (!res.ok) { toast.error((await res.json().catch(() => ({}))).error || 'Erro ao salvar'); return }
      toast.success(texto ? 'Salvo. O ADM pode cobrar se o contrato estiver assinado' : 'A tarefa não aguarda mais o cliente')
      onSaved()
    } catch { toast.error('Sem conexão. Tente novamente.') }
  }
  async function editar() {
    const texto = await pedirTexto({
      titulo: 'Aguardando cliente', mensagem: 'Escreva como o cliente deve entender: o texto vai na mensagem de cobrança, depois do OK do ADM. Só entra na cobrança com o contrato assinado.',
      label: 'O que preciso do cliente', placeholder: 'Ex: foto da placa do poço', valorInicial: atual || '', textoConfirmar: 'Salvar',
    })
    if (texto) salvar(texto)
  }

  if (!atual) {
    return <button onClick={editar} className="mt-1 flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600"><UserRound className="h-3 w-3" /> Aguardando cliente</button>
  }
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-800">
      <span className="flex items-center gap-1"><UserRound className="h-3 w-3" /> Aguardando cliente: {atual}</span>
      <button onClick={editar} className="font-medium hover:underline">Editar</button>
      <button onClick={() => salvar(null)} className="font-medium hover:underline">Já recebi</button>
    </div>
  )
}

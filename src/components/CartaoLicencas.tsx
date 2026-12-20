import { Award } from 'lucide-react'
import { infoTipo } from '@/lib/tiposLicenca'
import { formatDataPura } from '@/lib/utils'

// Licenças do projeto, uma por linha. Não aparece enquanto não houver nenhuma.
export function CartaoLicencas({ licencas, onEditar }: { licencas: any[]; onEditar?: (l: any) => void }) {
  if (licencas.length === 0) return null
  return (
    <div className="bg-white rounded-2xl border border-green-100 p-4 sm:p-6">
      <h3 className="font-semibold text-gray-900 flex items-center gap-2 mb-3">
        <Award className="w-4 h-4 text-green-600" /> {licencas.length > 1 ? `Licenças (${licencas.length})` : 'Licença'}
      </h3>
      <ul className="divide-y divide-gray-50">
        {licencas.map(l => {
          const tipo = infoTipo(l.tipo)
          // Só vira link se for endereço de verdade (o campo antigo aceitava qualquer texto)
          const temLink = /^(https?:\/\/|\/api\/arquivos\/|\/uploads\/)/i.test(l.documentoUrl || '')
          return (
            <li key={l.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-sm">
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${tipo.selo}`}>{tipo.label}</span>
                <span className="font-semibold text-gray-900">{l.numero}</span>
                <span className="text-gray-500">Emissão {formatDataPura(l.dataEmissao)}</span>
                <span className="text-gray-500">{l.dataValidade ? `Validade ${formatDataPura(l.dataValidade)}` : 'Sem validade informada'}</span>
                {temLink
                  ? <a href={l.documentoUrl} target="_blank" rel="noopener noreferrer" className="text-green-600 hover:underline">Abrir arquivo</a>
                  : l.documentoUrl && <span className="text-gray-500 break-all">{l.documentoUrl}</span>}
                {onEditar && (
                  <button onClick={() => onEditar(l)} className="ml-auto text-xs text-green-600 hover:text-green-700 font-medium">Editar</button>
                )}
              </div>
              {l.condicionantes && <p className="mt-1.5 text-sm text-gray-600 whitespace-pre-wrap">{l.condicionantes}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Categorias de arquivo: nome na tela, cor do selo e pasta do Drive.
// Sem dependências, para poder usar no navegador, no servidor e nos testes.

export type CategoriaArquivo = { value: string; label: string; cor: string; subpasta?: string }

// Arquivos que nascem durante o processo (Operacional e Acompanhamento).
// Vão para a pasta Operacional do projeto, exceto a licença, que vai para Licenças.
export const CATEGORIAS_OPERACIONAL: CategoriaArquivo[] = [
  { value: 'TAXA',              label: 'Taxa / boleto do órgão',      cor: 'bg-red-100 text-red-700',         subpasta: 'Operacional' },
  { value: 'COMPROVANTE_TAXA',  label: 'Comprovante de taxa paga',    cor: 'bg-emerald-100 text-emerald-700', subpasta: 'Operacional' },
  { value: 'REQUERIMENTO',      label: 'Requerimento / protocolo',    cor: 'bg-indigo-100 text-indigo-700',   subpasta: 'Operacional' },
  { value: 'DOCUMENTO_EMITIDO', label: 'Documento emitido',           cor: 'bg-teal-100 text-teal-700',       subpasta: 'Operacional' },
  { value: 'OFICIO',            label: 'Ofício / notificação',        cor: 'bg-yellow-100 text-yellow-800',   subpasta: 'Operacional' },
  { value: 'RESPOSTA_PENDENCIA',label: 'Resposta de pendência',       cor: 'bg-cyan-100 text-cyan-700',       subpasta: 'Operacional' },
  { value: 'LICENCA',           label: 'Licença / outorga',           cor: 'bg-green-100 text-green-700',     subpasta: 'Licenças' },
  { value: 'OUTROS',            label: 'Outros',                      cor: 'bg-gray-100 text-gray-600' },
]

// Documentos de entrada do cliente (Comercial), mais os de outras áreas
export const CATEGORIAS_DOCUMENTOS: CategoriaArquivo[] = [
  { value: 'RG',                   label: 'RG',             cor: 'bg-blue-100 text-blue-700' },
  { value: 'CPF',                  label: 'CPF',            cor: 'bg-blue-100 text-blue-700' },
  { value: 'COMPROVANTE_ENDERECO', label: 'Comp. Endereço', cor: 'bg-purple-100 text-purple-700' },
  { value: 'DOC_IMOVEL',           label: 'Doc. do Imóvel', cor: 'bg-amber-100 text-amber-700' },
  { value: 'RECIBO_CAR',           label: 'Recibo CAR',     cor: 'bg-green-100 text-green-700' },
  { value: 'CCIR',                 label: 'CCIR',           cor: 'bg-green-100 text-green-700' },
  { value: 'ESCRITURA',            label: 'Escritura',      cor: 'bg-amber-100 text-amber-700' },
  { value: 'MATRICULA',            label: 'Matrícula',      cor: 'bg-amber-100 text-amber-700' },
  { value: 'CAF',                  label: 'CAF',            cor: 'bg-lime-100 text-lime-800' },
  { value: 'CONTRATO_SOCIAL',      label: 'Contrato social', cor: 'bg-slate-100 text-slate-700' },
  { value: 'CARTAO_CNPJ',          label: 'Cartão CNPJ',    cor: 'bg-slate-100 text-slate-700' },
  { value: 'DOC_REPRESENTANTE',    label: 'Doc. do representante', cor: 'bg-slate-100 text-slate-700' },
  { value: 'CONTRATO',             label: 'Contrato',       cor: 'bg-pink-100 text-pink-700',       subpasta: 'Contrato' },
  { value: 'CREDITO_RURAL',        label: 'Crédito Rural',  cor: 'bg-orange-100 text-orange-700',   subpasta: 'Crédito Rural' },
  { value: 'COMPROVANTE',          label: 'Comprovante (financeiro)', cor: 'bg-emerald-100 text-emerald-700', subpasta: 'Financeiro' },
  { value: 'SOLICITACAO',          label: 'Solicitação',    cor: 'bg-sky-100 text-sky-700' },
]

// O que o cliente entrega (vai para a pasta Documentos)
export const CATEGORIAS_DO_CLIENTE = CATEGORIAS_DOCUMENTOS.filter(c => !c.subpasta && c.value !== 'SOLICITACAO')

const TODAS = [...CATEGORIAS_DOCUMENTOS, ...CATEGORIAS_OPERACIONAL]

export function infoCategoria(valor: string | null | undefined): CategoriaArquivo {
  return TODAS.find(c => c.value === valor)
    || { value: valor || 'OUTROS', label: valor || 'Outros', cor: 'bg-gray-100 text-gray-600' }
}

// Pasta definida pela categoria (null = decide pelo tipo do envio)
export function subpastaDaCategoria(valor: string | null | undefined): string | null {
  return TODAS.find(c => c.value === valor)?.subpasta ?? null
}

// ── Permissão por pasta ─────────────────────────────────────────────
// Cada pasta do projeto no Drive é liberada por módulos. ADMIN e GESTOR_GERAL têm
// todos os módulos e, portanto, veem tudo. Quem trabalha no projeto (responsável,
// supervisor, tarefa, vistoria) vê também as pastas comuns dele, mas nunca as restritas.
export const MODULOS_DA_PASTA: Record<string, string[]> = {
  'Documentos':    ['comercial', 'clientes', 'contratos', 'operacional', 'acompanhamento', 'licencas', 'campo', 'encerramento'],
  'Contrato':      ['contratos', 'comercial', 'financeiro'],
  'Financeiro':    ['financeiro'],
  'Crédito Rural': ['credito-rural'],
  'Operacional':   ['operacional', 'acompanhamento', 'licencas', 'encerramento'],
  'Licenças':      ['licencas', 'operacional', 'acompanhamento', 'encerramento'],
  'Campo':         ['campo', 'tecnico', 'operacional'],
}
export const PASTAS_RESTRITAS = ['Contrato', 'Financeiro', 'Crédito Rural']

// Pasta para onde o envio vai (mesma regra de drivePastas.subpastaDoTipo)
const PASTA_DO_TIPO: Record<string, string> = {
  contrato: 'Contrato', pagamento: 'Financeiro', tarefa: 'Operacional', operacional: 'Operacional', pendencia: 'Operacional',
  vistoria: 'Campo', campo: 'Campo', licenca: 'Licenças', credito: 'Crédito Rural',
}
export function pastaDoEnvio(categoria: string | null | undefined, tipo: string | null | undefined): string {
  if (categoria === 'CONTRATO') return 'Contrato'
  return subpastaDaCategoria(categoria) ?? PASTA_DO_TIPO[tipo || ''] ?? 'Documentos'
}

// Pasta de um arquivo já gravado (o tipo do envio não fica guardado)
export function pastaDoDocumento(doc: { categoria: string | null; tarefaId?: string | null; vistoriaId?: string | null }): string {
  const daCategoria = subpastaDaCategoria(doc.categoria)
  if (daCategoria) return daCategoria
  if (doc.vistoriaId) return 'Campo'
  if (doc.tarefaId || doc.categoria === 'OUTROS') return 'Operacional'
  return 'Documentos'
}

export function pastaLiberada(pasta: string, temModulo: (m: string) => boolean, trabalhaNoProjeto: boolean): boolean {
  if ((MODULOS_DA_PASTA[pasta] || MODULOS_DA_PASTA['Documentos']).some(temModulo)) return true
  return trabalhaNoProjeto && !PASTAS_RESTRITAS.includes(pasta)
}

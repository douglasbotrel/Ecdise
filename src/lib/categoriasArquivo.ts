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
  { value: 'CONTRATO',             label: 'Contrato',       cor: 'bg-pink-100 text-pink-700',       subpasta: 'Contrato' },
  { value: 'CREDITO_RURAL',        label: 'Crédito Rural',  cor: 'bg-orange-100 text-orange-700',   subpasta: 'Crédito Rural' },
  { value: 'COMPROVANTE',          label: 'Comprovante (financeiro)', cor: 'bg-emerald-100 text-emerald-700', subpasta: 'Financeiro' },
  { value: 'SOLICITACAO',          label: 'Solicitação',    cor: 'bg-sky-100 text-sky-700' },
]

const TODAS = [...CATEGORIAS_DOCUMENTOS, ...CATEGORIAS_OPERACIONAL]

export function infoCategoria(valor: string | null | undefined): CategoriaArquivo {
  return TODAS.find(c => c.value === valor)
    || { value: valor || 'OUTROS', label: valor || 'Outros', cor: 'bg-gray-100 text-gray-600' }
}

// Pasta definida pela categoria (null = decide pelo tipo do envio)
export function subpastaDaCategoria(valor: string | null | undefined): string | null {
  return TODAS.find(c => c.value === valor)?.subpasta ?? null
}

// Categorias que só quem tem o módulo pode ver e enviar (o ADMIN tem todos)
export const MODULOS_RESTRITOS: Record<string, string[]> = {
  COMPROVANTE: ['financeiro'],
  CREDITO_RURAL: ['credito-rural'],
  CONTRATO: ['contratos', 'financeiro', 'comercial'],
}

// O tipo do envio também escolhe a pasta: enviar como 'contrato' põe na pasta Contrato,
// mesmo com outra categoria. Por isso o envio confere as duas coisas.
const CATEGORIA_DO_TIPO: Record<string, string> = { contrato: 'CONTRATO', pagamento: 'COMPROVANTE', credito: 'CREDITO_RURAL' }

// Grupos de módulos exigidos no envio: de cada grupo, a pessoa precisa de pelo menos um.
// Lista vazia = nenhuma pasta restrita (vale a regra geral do projeto).
export function modulosExigidosNoEnvio(categoria: string | null | undefined, tipo: string | null | undefined): string[][] {
  const grupos = [MODULOS_RESTRITOS[categoria || ''], MODULOS_RESTRITOS[CATEGORIA_DO_TIPO[tipo || ''] || '']]
  return grupos.filter((g, i): g is string[] => !!g && grupos.indexOf(g) === i)
}

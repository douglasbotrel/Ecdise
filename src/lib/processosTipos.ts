// Tipos de processo no órgão ambiental — arquivo puro (pode ser importado no cliente).
// Para incluir um tipo novo, acrescente uma linha aqui.

export const TIPOS_PROCESSO = [
  { valor: 'OUTORGA',       label: 'Outorga de uso da água' },
  { valor: 'POCO',          label: 'Perfuração de poço' },
  { valor: 'FLORESTAL',     label: 'LUAR / Recursos florestais' },
  { valor: 'LICENCIAMENTO', label: 'Licenciamento (LAU / LAR)' },
  { valor: 'SUPRESSAO',     label: 'Supressão de vegetação' },
  { valor: 'OUTRO',         label: 'Outro' },
] as const

export type TipoProcesso = typeof TIPOS_PROCESSO[number]['valor']

const VALORES = new Set<string>(TIPOS_PROCESSO.map(t => t.valor))

export function tipoProcessoValido(tipo: unknown): tipo is TipoProcesso {
  return typeof tipo === 'string' && VALORES.has(tipo)
}

export function labelTipoProcesso(tipo: string | null | undefined): string {
  return TIPOS_PROCESSO.find(t => t.valor === tipo)?.label || 'Outro'
}

// Palpite do tipo a partir do título da tarefa ("[Outorga] Protocolo ...", "Protocolo LUAR"...)
export function adivinharTipoProcesso(titulo: string | null | undefined): TipoProcesso {
  const t = (titulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  if (/\bPOCOS?\b|PERFURA/.test(t)) return 'POCO'
  if (/OUTORGA|\bOSI\b|HIDRIC/.test(t)) return 'OUTORGA'
  if (/SUPRESS/.test(t)) return 'SUPRESSAO'
  if (/\bLUAR\b|\bLAUR\b|FLORESTAL/.test(t)) return 'FLORESTAL'
  if (/\bLAU\b|\bLAR\b|LICENCIAMENTO/.test(t)) return 'LICENCIAMENTO'
  return 'OUTRO'
}

// Caminho do SIGLA (campo antigo do projeto) → tipo, usado só para migrar os dados antigos
export function tipoPeloCaminhoSigla(caminho: string | null | undefined): TipoProcesso {
  if (caminho === 'recursos_hidricos') return 'OUTORGA'
  if (caminho === 'recursos_florestais') return 'FLORESTAL'
  if (caminho === 'licenciamento_ambiental') return 'LICENCIAMENTO'
  return 'OUTRO'
}

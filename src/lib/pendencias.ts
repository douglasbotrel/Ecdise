// Regras de prazo e agrupamento das pendências por protocolo.
// Arquivo puro: usado no cliente e nos testes (sem banco, sem React).

export type CategoriaPendencia = 'ativa' | 'a_vencer' | 'atrasada' | 'respondida'

const DIA_MS = 86_400_000

/**
 * Dias de calendário até o prazo: 0 = vence hoje, negativo = vencido.
 * O prazo é gravado como meia-noite UTC, por isso só a parte da data é usada: converter para
 * o fuso local adiantava o vencimento em um dia. `hoje` = "yyyy-mm-dd" (ver hojeISO()).
 */
export function diasParaPrazo(prazo: string | Date | null | undefined, hoje: string): number | null {
  if (!prazo) return null
  const d = new Date(prazo)
  if (isNaN(d.getTime())) return null
  return Math.round((Date.parse(d.toISOString().slice(0, 10)) - Date.parse(hoje)) / DIA_MS)
}

export function categoriaPendencia(
  p: { status: string; prazoResposta?: string | Date | null },
  hoje: string,
): CategoriaPendencia {
  if (p.status === 'CONCLUIDA') return 'respondida'
  const dias = diasParaPrazo(p.prazoResposta, hoje)
  if (dias === null) return 'ativa'
  if (dias < 0) return 'atrasada'
  return dias <= 7 ? 'a_vencer' : 'ativa'
}

export function textoPrazo(dias: number | null): string {
  if (dias === null) return '—'
  if (dias < 0) return `Vencido há ${Math.abs(dias)}d`
  if (dias === 0) return 'Vence hoje'
  return `${dias} dia${dias > 1 ? 's' : ''}`
}

export interface GrupoProcesso<P, D> {
  /** null = pendências que ainda não foram ligadas a um protocolo */
  processo: P | null
  pendencias: D[]
  abertas: D[]
  /** Dias até o prazo mais próximo entre as abertas (null = nenhuma aberta) */
  dias: number | null
}

/**
 * Um grupo por protocolo (mesmo sem pendência) e, só se houver, um grupo final com as
 * pendências sem protocolo definido: nenhuma pendência some da tela.
 */
export function agruparPorProcesso<
  P extends { id: string },
  D extends { status: string; processoId?: string | null; prazoResposta?: string | Date | null },
>(processos: P[], pendencias: D[], hoje: string): GrupoProcesso<P, D>[] {
  const montar = (processo: P | null, lista: D[]): GrupoProcesso<P, D> => {
    const abertas = lista.filter(p => p.status === 'ABERTA')
    const dias = abertas.map(p => diasParaPrazo(p.prazoResposta, hoje)).filter((d): d is number => d !== null)
    return { processo, pendencias: lista, abertas, dias: dias.length ? Math.min(...dias) : null }
  }
  const ids = new Set(processos.map(p => p.id))
  const semProcesso = pendencias.filter(p => !p.processoId || !ids.has(p.processoId))
  return [
    ...processos.map(pr => montar(pr, pendencias.filter(p => p.processoId === pr.id))),
    ...(semProcesso.length ? [montar(null, semProcesso)] : []),
  ]
}

// Celular brasileiro para WhatsApp (sem dependências, para usar na tela, no servidor e nos testes).
// "Válido" aqui é o FORMATO: sem a API oficial não dá para saber se o número tem WhatsApp.

const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
])

// DDD + 9 dígitos, sem o 55 (só tira o 55 quando sobra um número completo: 55 também é DDD)
function digitos(valor: unknown): string {
  const n = String(valor ?? '').replace(/\D/g, '')
  return n.length === 13 && n.startsWith('55') ? n.slice(2) : n
}

/** Mensagem de erro, ou '' quando o número está certo. */
export function erroWhatsapp(valor: unknown): string {
  const n = digitos(valor)
  if (!n) return 'WhatsApp é obrigatório'
  if (n.length < 11) return 'WhatsApp incompleto: use DDD + 9 dígitos'
  if (n.length > 11) return 'WhatsApp com dígitos a mais'
  if (!DDDS.has(Number(n.slice(0, 2)))) return `DDD ${n.slice(0, 2)} não existe`
  if (n[2] !== '9') return 'WhatsApp precisa ser celular (começa com 9 depois do DDD)'
  if (/^(\d)\1+$/.test(n.slice(3))) return 'WhatsApp inválido: confira os dígitos'
  return ''
}

/** "+5599981234567", ou null se o número não for válido. */
export function normalizarWhatsapp(valor: unknown): string | null {
  return erroWhatsapp(valor) ? null : `+55${digitos(valor)}`
}

/** Máscara da tela: (99) 98123-4567 */
export function mascararWhatsapp(valor: unknown): string {
  const n = digitos(valor).slice(0, 11)
  if (n.length <= 2) return n
  if (n.length <= 7) return `(${n.slice(0, 2)}) ${n.slice(2)}`
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`
}

export function linkWhatsapp(numero: string, texto: string): string {
  return `https://wa.me/${numero.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`
}

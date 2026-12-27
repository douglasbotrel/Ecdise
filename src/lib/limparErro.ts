// Prepara um erro para ser guardado: sem senhas, documentos, e-mails ou telefones.
// Sem dependências, para poder testar.

const LIMITE = 600

export function limparTextoErro(bruto: unknown): string {
  const e = bruto as any
  let texto = String(e?.message || bruto || 'erro sem mensagem')
  // O Prisma repete os dados enviados antes de explicar o problema: fica só a explicação
  if (/Invalid `?prisma\./.test(texto) || e?.name === 'PrismaClientValidationError') {
    texto = texto.trim().split(/\n\s*\n/).pop() || ''
  }
  return texto
    .replace(/\b[a-z]+:\/\/[^\s"']+/gi, '[endereço]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]')
    .replace(/((?:senha|password|token|secret|login|authorization)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,}]+)/gi, '$1[oculto]')
    .replace(/\d[\d.\-/() ]{6,}\d/g, '[número]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITE)
}

// Primeira linha do código do sistema onde o erro aconteceu
export function origemDoErro(bruto: unknown): string | null {
  const linhas = String((bruto as any)?.stack || '').split('\n').slice(1)
  const linha = linhas.find(l => !l.includes('node_modules') && !l.includes('node:')) || linhas[0]
  return linha ? linha.trim().replace(/^at /, '').slice(-160) : null
}

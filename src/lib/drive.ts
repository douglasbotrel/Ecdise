// Google Drive da empresa, autorizado uma vez pelo ADMIN (OAuth). Passo a passo: docs/google-drive.md
//
// Permissão pedida: só "drive.file" — o Ecdise enxerga apenas os arquivos e pastas
// que ele mesmo criou, nunca o resto do Drive da conta.

import jwt from 'jsonwebtoken'
import { prisma } from './prisma'
import { cifrar, decifrar } from './credenciais'
import type { NivelPasta } from './drivePastas'

const ID = 'google-drive'
const ESCOPO = 'https://www.googleapis.com/auth/drive.file'
const API = 'https://www.googleapis.com/drive/v3'
const PASTA = 'application/vnd.google-apps.folder'

export const PARTE_BYTES = 3 * 1024 * 1024 // múltiplo de 256 KB (exigência do Google) e abaixo do limite da Vercel

// Erro com mensagem pronta para a tela
export class ErroDrive extends Error {
  constructor(message: string, public status = 502) { super(message) }
}

const RECONECTAR = 'A conexão com o Google Drive parou de funcionar. Peça ao Administrador para reconectar em Cadastro Base → Arquivos.'

export function driveConfigurado(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}

export function conexaoDrive() {
  return prisma.integracao.findUnique({ where: { id: ID } })
}

// ── Autorização ────────────────────────────────────────────────

// Segredo próprio: estes tokens nunca valem como sessão de login
const segredo = () => `${process.env.JWT_SECRET}:drive`

export function assinar(dados: object, expiresIn: '10m' | '6h'): string {
  return jwt.sign(dados, segredo(), { expiresIn })
}
export function lerAssinado<T>(token: string | null | undefined): T | null {
  try { return jwt.verify(token || '', segredo()) as T } catch { return null }
}

export function urlAutorizacao(origem: string, usuarioId: string): string {
  const redirect = `${origem}/api/drive/callback`
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirect,
    response_type: 'code',
    scope: ESCOPO,
    access_type: 'offline',
    prompt: 'consent select_account',
    state: assinar({ usuarioId, redirect }, '10m'),
  })
}

function pedirToken(dados: Record<string, string>) {
  return fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    cache: 'no-store',
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...dados,
    }),
  })
}

export async function concluirConexao(code: string, state: string, usuarioId: string): Promise<string> {
  const pedido = lerAssinado<{ usuarioId: string; redirect: string }>(state)
  if (!pedido || pedido.usuarioId !== usuarioId) throw new ErroDrive('A autorização expirou. Clique em Conectar novamente.', 400)

  const res = await pedirToken({ grant_type: 'authorization_code', code, redirect_uri: pedido.redirect })
  const t = await res.json().catch(() => ({}))
  if (!res.ok || !t.refresh_token) {
    console.error('[drive] troca do código falhou:', t.error)
    throw new ErroDrive('O Google não concluiu a autorização. Clique em Conectar novamente.', 400)
  }
  if (!String(t.scope || '').split(' ').includes(ESCOPO)) {
    throw new ErroDrive('Faltou marcar a permissão do Google Drive na tela do Google. Conecte de novo e marque a caixa.', 400)
  }

  const sobre = await fetch(`${API}/about?fields=user(emailAddress)`, {
    headers: { authorization: `Bearer ${t.access_token}` }, cache: 'no-store',
  })
  const conta = (await sobre.json().catch(() => ({})))?.user?.emailAddress
  if (!sobre.ok || !conta) throw new ErroDrive('Conectou, mas o Drive não respondeu. Confira se a "Google Drive API" está ativada no Google Cloud.', 400)

  const anterior = await conexaoDrive()
  if (anterior && anterior.conta !== conta) {
    // Os arquivos já enviados ficam na conta antiga e deixariam de abrir
    const enviados = await prisma.documento.count({ where: { driveFileId: { not: null } } })
    if (enviados > 0) {
      throw new ErroDrive(`Já há ${enviados} arquivo(s) na conta ${anterior.conta}. Reconecte com essa mesma conta para eles continuarem abrindo.`, 409)
    }
    await prisma.pastaDrive.deleteMany({})
  }

  const dados = { conta, credencial: cifrar(t.refresh_token), erro: null, conectadoPor: usuarioId, conectadoEm: new Date() }
  await prisma.integracao.upsert({ where: { id: ID }, update: dados, create: { id: ID, ...dados } })
  guardarAcesso(t)
  await garantirPasta([{ chave: 'raiz', nome: 'Ecdise' }])
  return conta
}

let acesso: { token: string; vence: number } | null = null

function guardarAcesso(t: { access_token: string; expires_in?: number }): string {
  acesso = { token: t.access_token, vence: Date.now() + (Number(t.expires_in) || 3600) * 1000 }
  return acesso.token
}

async function tokenDeAcesso(): Promise<string> {
  if (acesso && acesso.vence > Date.now() + 60_000) return acesso.token
  const c = await conexaoDrive()
  if (!c) throw new ErroDrive('O Google Drive ainda não foi conectado. Avise o Administrador.', 503)
  const res = await pedirToken({ grant_type: 'refresh_token', refresh_token: decifrar(c.credencial) })
  const t = await res.json().catch(() => ({}))
  if (!res.ok) {
    console.error('[drive] renovação do acesso falhou:', t.error)
    if (t.error !== 'invalid_grant') throw new ErroDrive('O Google Drive não respondeu. Tente de novo em instantes.')
    // Autorização revogada ou vencida: avisa o ADM no quadro "Para resolver"
    await prisma.integracao.update({ where: { id: ID }, data: { erro: 'Autorização vencida ou removida' } })
    throw new ErroDrive(RECONECTAR, 503)
  }
  if (c.erro) await prisma.integracao.update({ where: { id: ID }, data: { erro: null } })
  return guardarAcesso(t)
}

async function google(url: string, init: RequestInit = {}): Promise<Response> {
  const chamar = async () => fetch(url, {
    ...init, cache: 'no-store',
    headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${await tokenDeAcesso()}` },
  })
  let res = await chamar()
  if (res.status === 401) { acesso = null; res = await chamar() }
  return res
}

async function falha(res: Response, contexto: string): Promise<ErroDrive> {
  const corpo = await res.text().catch(() => '')
  console.error(`[drive] ${contexto}: ${res.status}`, corpo.slice(0, 300))
  if (corpo.includes('storageQuotaExceeded')) return new ErroDrive('O Google Drive está sem espaço. Avise o Administrador.', 507)
  if (res.status === 401) return new ErroDrive(RECONECTAR, 503)
  return new ErroDrive('O Google Drive não respondeu. Tente de novo em instantes.')
}

export async function situacaoDrive(): Promise<{ usado: number; limite: number | null; pastaUrl: string | null }> {
  const res = await google(`${API}/about?fields=storageQuota(limit,usage)`)
  if (!res.ok) throw await falha(res, 'situação')
  const q = (await res.json()).storageQuota || {}
  const raiz = await prisma.pastaDrive.findUnique({ where: { chave: 'raiz' } })
  return {
    usado: Number(q.usage) || 0,
    limite: q.limit ? Number(q.limit) : null,
    pastaUrl: raiz ? `https://drive.google.com/drive/folders/${raiz.pastaId}` : null,
  }
}

// ── Pastas ─────────────────────────────────────────────────────

// ID gravado da pasta, se ela ainda existir e não estiver na lixeira
async function pastaValida(chave: string): Promise<string | null> {
  const p = await prisma.pastaDrive.findUnique({ where: { chave } })
  if (!p) return null
  const res = await google(`${API}/files/${p.pastaId}?fields=trashed`)
  if (res.ok && !(await res.json()).trashed) return p.pastaId
  if (!res.ok && res.status !== 404) throw await falha(res, 'consulta de pasta')
  await prisma.pastaDrive.deleteMany({ where: { chave, pastaId: p.pastaId } })
  return null
}

// Garante o caminho inteiro e devolve o ID da última pasta
export async function garantirPasta(niveis: NivelPasta[]): Promise<string> {
  const pronta = await pastaValida(niveis[niveis.length - 1].chave)
  if (pronta) return pronta

  let pai: string | null = null
  for (const { chave, nome } of niveis) {
    let id: string | null = await pastaValida(chave)
    if (!id) {
      const res: Response = await google(`${API}/files?fields=id`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: nome, mimeType: PASTA, ...(pai && { parents: [pai] }) }),
      })
      if (!res.ok) throw await falha(res, 'criação de pasta')
      const nova: string = (await res.json()).id
      id = nova
      // Dois envios ao mesmo tempo: vale a pasta que foi gravada primeiro
      const { count } = await prisma.pastaDrive.createMany({ data: [{ chave, pastaId: nova }], skipDuplicates: true })
      if (count === 0) {
        await enviarParaLixeira(nova)
        id = (await prisma.pastaDrive.findUniqueOrThrow({ where: { chave } })).pastaId
      }
    }
    pai = id
  }
  return pai!
}

// Acompanha a correção do número da pendência. Sem pasta criada, não há o que fazer.
export async function renomearPasta(chave: string, nome: string): Promise<void> {
  const p = await prisma.pastaDrive.findUnique({ where: { chave } })
  if (!p) return
  const res = await google(`${API}/files/${p.pastaId}?fields=id`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: nome }),
  })
  if (!res.ok && res.status !== 404) throw await falha(res, 'renomear pasta')
}

// ── Arquivos ───────────────────────────────────────────────────

// Abre um envio em partes e devolve o endereço da sessão no Google
export async function abrirEnvio(a: { nome: string; mime: string; tamanho: number; pastaId: string }): Promise<string> {
  const res = await google('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'POST',
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': a.mime,
      'x-upload-content-length': String(a.tamanho),
    },
    body: JSON.stringify({ name: a.nome, parents: [a.pastaId] }),
  })
  const sessao = res.headers.get('location')
  if (!res.ok || !sessao) throw await falha(res, 'abertura do envio')
  return sessao
}

// Envia uma parte; sem `dados`, só pergunta até onde o Google já recebeu
export async function enviarParte(
  sessao: string, total: number, inicio: number, dados: Buffer | null,
): Promise<{ recebido: number } | { fileId: string }> {
  const faixa = dados ? `bytes ${inicio}-${inicio + dados.length - 1}/${total}` : `bytes */${total}`
  const res = await fetch(sessao, {
    method: 'PUT', cache: 'no-store', redirect: 'manual',
    headers: { 'content-range': faixa },
    body: new Uint8Array(dados ?? []),
  })
  if (res.status === 308) {
    const ultimo = res.headers.get('range')?.match(/-(\d+)$/)?.[1]
    return { recebido: ultimo ? Number(ultimo) + 1 : 0 }
  }
  if (!res.ok) throw await falha(res, 'envio de parte')
  return { fileId: (await res.json()).id }
}

export async function baixar(fileId: string): Promise<Response> {
  const res = await google(`${API}/files/${fileId}?alt=media`)
  if (res.status === 404) throw new ErroDrive('Este arquivo não existe mais no Google Drive.', 404)
  if (!res.ok) throw await falha(res, 'download')
  return res
}

// Lixeira em vez de exclusão definitiva: dá para recuperar pelo Drive se foi engano
export async function enviarParaLixeira(fileId: string): Promise<void> {
  const res = await google(`${API}/files/${fileId}?fields=id`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }),
  })
  if (!res.ok && res.status !== 404) throw await falha(res, 'lixeira')
}

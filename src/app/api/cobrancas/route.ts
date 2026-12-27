import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { responderErro } from '@/lib/erroApi'
import { clientesPendentes, exigirAdmin, lerConfigCobranca } from '@/lib/cobrancaServer'
import { normalizarWhatsapp } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'

// GET — clientes com itens a entregar, clientes sem WhatsApp e o histórico recente
export async function GET() {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const config = await lerConfigCobranca()
    const [clientes, semWhatsapp, historico, dispensados] = await Promise.all([
      clientesPendentes(config),
      prisma.cliente.findMany({
        where: { ativo: true, whatsapp: null }, orderBy: { nome: 'asc' },
        select: { id: true, nome: true, telefone: true },
      }),
      prisma.cobrancaCliente.findMany({
        orderBy: { enviadaEm: 'desc' }, take: 100,
        select: { id: true, texto: true, itens: true, whatsapp: true, enviadaEm: true, cliente: { select: { id: true, nome: true } }, usuario: { select: { nome: true } } },
      }),
      prisma.solicitacaoCliente.findMany({
        where: { status: 'DISPENSADA' }, orderBy: { atualizadoEm: 'desc' }, take: 200,
        select: { chave: true, titulo: true, motivo: true, clienteId: true, cliente: { select: { nome: true } } },
      }),
    ])
    return NextResponse.json({ clientes, semWhatsapp, historico, dispensados, config, remetente: user.nome })
  } catch (e) {
    return responderErro('GET /api/cobrancas', e, user)
  }
}

// POST { clienteId, chaves, texto } — o ADM confirma que enviou a mensagem.
// O sistema não envia nada sozinho: aqui só fica o registro.
export async function POST(request: NextRequest) {
  const user = await exigirAdmin()
  if (user instanceof NextResponse) return user
  try {
    const b = await request.json()
    const texto = String(b.texto ?? '').trim().slice(0, 10_000)
    const chaves = new Set(Array.isArray(b.chaves) ? b.chaves.map(String) : [])
    if (!b.clienteId || !texto || chaves.size === 0) {
      return NextResponse.json({ error: 'Informe o cliente, a mensagem e ao menos um item' }, { status: 400 })
    }
    const [cliente] = await clientesPendentes(await lerConfigCobranca(), String(b.clienteId))
    const itens = cliente?.itens.filter(i => chaves.has(i.chave)) ?? []
    if (itens.length === 0) return NextResponse.json({ error: 'Estes itens não estão mais pendentes. Atualize a tela.' }, { status: 409 })
    const whatsapp = normalizarWhatsapp(cliente.whatsapp)
    if (!whatsapp) return NextResponse.json({ error: 'Cadastre o WhatsApp do cliente antes de cobrar' }, { status: 400 })

    const agora = new Date()
    await prisma.$transaction([
      prisma.cobrancaCliente.create({
        data: { clienteId: cliente.id, usuarioId: user.id, whatsapp, texto, itens: JSON.stringify(itens.map(i => i.titulo)) },
      }),
      ...itens.map(i => prisma.solicitacaoCliente.upsert({
        where: { clienteId_chave: { clienteId: cliente.id, chave: i.chave } },
        create: { clienteId: cliente.id, chave: i.chave, titulo: i.titulo.slice(0, 500), status: 'PEDIDA', ultimaCobranca: agora, vezesCobrada: 1 },
        update: { status: 'PEDIDA', ultimaCobranca: agora, vezesCobrada: { increment: 1 } },
      })),
      prisma.log.create({
        data: { usuarioId: user.id, acao: 'COBRAR_CLIENTE', entidade: 'Cliente', entidadeId: cliente.id, detalhes: `${itens.length} item(ns) cobrados por WhatsApp` },
      }),
    ])
    return NextResponse.json({ ok: true, itens: itens.length }, { status: 201 })
  } catch (e) {
    return responderErro('POST /api/cobrancas', e, user)
  }
}

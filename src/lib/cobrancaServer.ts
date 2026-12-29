// Busca no banco o que lib/cobranca precisa para calcular o que falta de cada cliente.
import { NextResponse } from 'next/server'
import { prisma } from './prisma'
import { getCurrentUser, type JWTPayload } from './auth'
import { lerListaJson } from './tarefasPadrao'
import { itensPendentes, jaLicenciado, lerConfig, lerExtras, type ConfigCobranca, type ItemCobranca } from './cobranca'

// Decisão do cliente (dez/2026): só o ADMIN cobra. Gestor Geral não entra.
export async function exigirAdmin(): Promise<JWTPayload | NextResponse> {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Só o Administrador acessa as cobranças' }, { status: 403 })
  return user
}

export async function lerConfigCobranca(): Promise<ConfigCobranca> {
  const c = await prisma.configuracao.findUnique({ where: { chave: 'cobranca' } })
  let valor: unknown = null
  try { valor = JSON.parse(c?.valor || 'null') } catch {}
  return lerConfig(valor)
}

// Mesma regra de lib/cobranca (podeCobrar), para consultar no banco
export async function projetosCobraveis(projetoId?: string) {
  const projetos = await prisma.projeto.findMany({
    where: {
      ...(projetoId && { id: projetoId }), excluido: false, cliente: { ativo: true },
      OR: [
        { etapaPipeline: 'CONCLUIDO', emAcompanhamento: true },
        { etapaPipeline: { in: ['OPERACIONAL', 'EM_EXECUCAO'] } },
      ],
    },
    orderBy: [{ cliente: { nome: 'asc' } }, { criadoEm: 'desc' }],
    select: {
      id: true, codigo: true, imovelNome: true, tipoServico: true, cliente: { select: { id: true, nome: true } },
      _count: { select: { licencas: true, processos: true } },
    },
  })
  return projetos.filter(p => !jaLicenciado(p._count.licencas, p._count.processos)).map(({ _count, ...p }) => p)
}

export type ClientePendente = {
  id: string; nome: string; cpfCnpj: string
  whatsapp: string | null; whatsappContato: string | null; whatsappConfirmado: boolean; autorizado: boolean
  itens: ItemCobranca[]
}

/** Clientes com algo a entregar (um só, se clienteId for informado). */
export async function clientesPendentes(cfg: ConfigCobranca, clienteId?: string): Promise<ClientePendente[]> {
  const [clientes, tipos] = await Promise.all([
    prisma.cliente.findMany({
      where: {
        ...(clienteId && { id: clienteId }), ativo: true,
        OR: [{ projetos: { some: { excluido: false } } }, { solicitacoes: { some: { chave: { startsWith: 'manual:' } } } }],
      },
      select: {
        id: true, nome: true, cpfCnpj: true, whatsapp: true, whatsappContato: true, whatsappConfirmado: true, whatsappAutorizadoEm: true,
        solicitacoes: true,
        projetos: {
          where: { excluido: false },
          select: {
            id: true, codigo: true, tipoServico: true, imovelNome: true, car: true, etapaPipeline: true, emAcompanhamento: true, criadoEm: true,
            protocoloData: true, protocoloCodigoOrgao: true, servicosContratados: true,
            contrato: { select: { servicosContratados: true } },
            _count: { select: { processos: true, licencas: true } },
            documentos: { select: { categoria: true, criadoEm: true } },
            tarefas: { where: { aguardandoCliente: { not: null }, status: { notIn: ['CONCLUIDA', 'CANCELADA'] } }, select: { id: true, aguardandoCliente: true } },
            pendencias: {
              where: { status: 'ABERTA' },
              select: { prazoResposta: true, acoes: { where: { dependeCliente: true, concluida: false }, select: {
                id: true, descricao: true, pedidoCliente: true,
                documentos: { where: { enviarCliente: true }, orderBy: { criadoEm: 'asc' }, select: { id: true, nome: true, url: true, categoria: true } },
              } } },
            },
            itensCredito: { where: { dependeCliente: true }, select: { id: true, titulo: true, status: true, obrigatorio: true, validade: true } },
          },
        },
      },
      orderBy: { nome: 'asc' },
    }),
    prisma.tipoServico.findMany({ where: { documentosRequeridos: { not: null } }, select: { nome: true, documentosRequeridos: true } }),
  ])
  const extras = new Map(tipos.map(t => [t.nome, lerExtras(t.documentosRequeridos)]))
  const agora = new Date()

  return clientes.map(c => {
    const itens = itensPendentes({
      id: c.id, nome: c.nome, cpfCnpj: c.cpfCnpj, solicitacoes: c.solicitacoes,
      projetos: c.projetos.map(p => {
        const contratados = lerListaJson(p.servicosContratados)
        return {
          ...p,
          licenciado: jaLicenciado(p._count.licencas, p._count.processos),
          protocolado: !!p.protocoloData || !!p.protocoloCodigoOrgao || p._count.processos > 0,
          servicos: contratados.length ? contratados : lerListaJson(p.contrato?.servicosContratados),
          tarefas: p.tarefas.map(t => ({ id: t.id, aguardandoCliente: t.aguardandoCliente! })),
          acoes: p.pendencias.flatMap(pd => pd.acoes.map(({ documentos, ...a }) => ({ ...a, arquivos: documentos, prazo: pd.prazoResposta }))),
        }
      }),
    }, extras, cfg, agora)
    return {
      id: c.id, nome: c.nome, cpfCnpj: c.cpfCnpj, whatsapp: c.whatsapp, whatsappContato: c.whatsappContato,
      whatsappConfirmado: c.whatsappConfirmado, autorizado: !!c.whatsappAutorizadoEm, itens,
    }
  }).filter(c => c.itens.length > 0)
}

/** O pedido mudou (texto novo, voltou a depender do cliente): esquece o que foi marcado antes. */
export async function reabrirSolicitacao(chave: string) {
  await prisma.solicitacaoCliente.deleteMany({ where: { chave } })
}

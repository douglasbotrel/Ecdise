// Fluxos principais pelas rotas de verdade, contra um banco DESCARTÁVEL criado pelas migrações.
//   DATABASE_URL=postgresql://...@localhost/... TEST_BASE_URL=http://localhost:3100 npm run test:api
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import prismaPkg from '@prisma/client'

const host = new URL(process.env.DATABASE_URL || 'postgresql://nada').hostname
if (!['localhost', '127.0.0.1'].includes(host) || !process.env.TEST_BASE_URL) {
  throw new Error('Os testes de rota só rodam com banco local descartável e TEST_BASE_URL definida.')
}
const BASE = process.env.TEST_BASE_URL
const prisma = new prismaPkg.PrismaClient()
const marca = Date.now().toString(36)
const SENHA = `Teste-${marca}`
const sessao = {}
const ids = {}

async function api(quem, metodo, rota, corpo) {
  const res = await fetch(BASE + rota, {
    method: metodo, headers: { 'Content-Type': 'application/json', ...(quem && { cookie: sessao[quem] }) }, body: corpo ? JSON.stringify(corpo) : undefined,
  })
  return { status: res.status, corpo: await res.json().catch(() => null) }
}
const cobranca = async () => (await api('admin', 'GET', '/api/cobrancas')).corpo.clientes.find(c => c.id === ids.cliente)
const chaves = async () => ((await cobranca())?.itens ?? []).map(i => i.chave)

before(async () => {
  const senha = await bcrypt.hash(SENHA, 4)
  for (const [nome, role, departamento] of [['admin', 'ADMIN', 'GESTAO_GERAL'], ['gestor', 'GESTOR_GERAL', 'GESTAO_GERAL'], ['tecnico', 'TECNICO_CAMPO', 'GESTAO_CAMPO']]) {
    const email = `${nome}-${marca}@teste.local`
    ids[nome] = (await prisma.usuario.create({ data: { nome, email, senha, role, departamento } })).id
    const res = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, senha: SENHA }) })
    assert.equal(res.status, 200, `login ${nome}`)
    sessao[nome] = res.headers.get('set-cookie').split(';')[0]
  }
  await prisma.tipoServico.create({
    data: { nome: `Outorga ${marca}`, categoria: 'ambiental', tarefasPadrao: '[{"titulo":"Montar processo"}]', documentosRequeridos: '[{"titulo":"Teste de vazão"}]' },
  })
})
after(() => prisma.$disconnect())

test('sem login não entra; saúde é pública', async () => {
  for (const r of ['/api/clientes', '/api/cobrancas', '/api/erros']) assert.equal((await api(null, 'GET', r)).status, 401, r)
  const s = await api(null, 'GET', '/api/saude')
  assert.equal(s.status, 200); assert.equal(s.corpo.banco, 'ok')
})

test('cliente novo exige WhatsApp válido', async () => {
  const dados = { nome: 'João Teste', cpfCnpj: `cpf-${marca}` }
  assert.equal((await api('admin', 'POST', '/api/clientes', dados)).status, 400)
  assert.equal((await api('admin', 'POST', '/api/clientes', { ...dados, whatsapp: '(99) 3523-1234' })).status, 400)
  const r = await api('admin', 'POST', '/api/clientes', { ...dados, whatsapp: '(99) 98123-4567', whatsappAutorizado: true })
  assert.equal(r.status, 201)
  ids.cliente = r.corpo.cliente.id
  assert.equal(r.corpo.cliente.whatsapp, '+5599981234567')
  assert.ok(r.corpo.cliente.whatsappAutorizadoEm)
})

test('cliente antigo sem WhatsApp continua editável; quem tem não pode ficar sem; trocar desfaz a confirmação', async () => {
  const antigo = await prisma.cliente.create({ data: { nome: 'Antigo', cpfCnpj: `ant-${marca}` } })
  assert.equal((await api('admin', 'PATCH', `/api/clientes/${antigo.id}`, { nome: 'Antigo 2', whatsapp: '' })).status, 200)
  assert.equal((await api('admin', 'PATCH', `/api/clientes/${ids.cliente}`, { whatsapp: '' })).status, 400)
  assert.equal((await api('admin', 'PATCH', `/api/clientes/${ids.cliente}`, { whatsappConfirmado: true })).corpo.cliente.whatsappConfirmado, true)
  assert.equal((await api('admin', 'PATCH', `/api/clientes/${ids.cliente}`, { whatsapp: '99981234568', whatsappConfirmado: true })).corpo.cliente.whatsappConfirmado, false)
})

test('só cobra a partir do Operacional, com ou sem contrato assinado; o aviso é só do ADMIN', async () => {
  const r = await api('admin', 'POST', '/api/projetos', { clienteId: ids.cliente, tipoServico: 'Ambiental', imovelNome: 'Fazenda Teste' })
  assert.equal(r.status, 201)
  ids.projeto = r.corpo.projeto.id
  assert.deepEqual(await chaves(), [], 'projeto novo')
  assert.equal((await api('admin', 'POST', '/api/cobrancas/itens', { clienteId: ids.cliente, projetoId: ids.projeto, titulo: 'x' })).status, 409, 'avulso antes da operação')
  assert.equal((await api('admin', 'GET', `/api/cobrancas/projeto/${ids.projeto}`)).corpo.cobravel, false)
  await prisma.projeto.update({ where: { id: ids.projeto }, data: { etapaPipeline: 'OPERACIONAL' } })
  assert.equal((await chaves()).length, 7, 'sem contrato')
  assert.equal((await api('admin', 'GET', `/api/cobrancas/projeto/${ids.projeto}`)).corpo.cobravel, true)
  await prisma.contrato.create({ data: { projetoId: ids.projeto, clienteId: ids.cliente, tipoContrato: 'Fixo', valorTotal: 100 } })
  await prisma.projeto.update({ where: { id: ids.projeto }, data: { etapaPipeline: 'EM_EXECUCAO' } })
  assert.equal((await chaves()).length, 7, 'contrato aguardando assinatura')
  const aviso = async quem => (await api(quem, 'GET', '/api/revisao-adm')).corpo.itens.find(i => i.id === `cobrar-${ids.cliente}`)
  assert.match((await aviso('admin')).titulo, /Faltam 7 itens de João Teste/)
  assert.equal(await aviso('gestor'), undefined)
})

test('só o ADMIN cobra, dispensa e configura', async () => {
  for (const quem of ['gestor', 'tecnico']) {
    for (const [m, r] of [['GET', '/api/cobrancas'], ['POST', '/api/cobrancas'], ['POST', '/api/cobrancas/itens'], ['PATCH', '/api/cobrancas/itens'], ['PUT', '/api/cobrancas/config'], ['GET', '/api/erros']]) {
      assert.equal((await api(quem, m, r, m === 'GET' ? undefined : {})).status, 403, `${quem} ${m} ${r}`)
    }
  }
})

test('arquivo anexado resolve o item', async () => {
  await prisma.documento.create({ data: { nome: 'rg.pdf', url: '/x', categoria: 'RG', projetoId: ids.projeto } })
  assert.ok(!(await chaves()).includes('cliente:RG'))
})

test('cobrança confirmada fica registrada e some do quadro até o intervalo passar', async () => {
  const lista = await chaves()
  assert.equal((await api('admin', 'POST', '/api/cobrancas', { clienteId: ids.cliente, chaves: ['inventada'], texto: 'oi' })).status, 409)
  const r = await api('admin', 'POST', '/api/cobrancas', { clienteId: ids.cliente, chaves: lista, texto: 'Olá' })
  assert.equal(r.status, 201); assert.equal(r.corpo.itens, lista.length)
  assert.ok((await cobranca()).itens.every(i => !i.cobrarHoje && i.vezesCobrada === 1))
  assert.ok(!(await api('admin', 'GET', '/api/revisao-adm')).corpo.itens.some(i => i.id === `cobrar-${ids.cliente}`))
  await prisma.solicitacaoCliente.updateMany({ where: { clienteId: ids.cliente }, data: { ultimaCobranca: new Date(Date.now() - 4 * 86_400_000) } })
  assert.ok((await cobranca()).itens.every(i => i.cobrarHoje))
})

test('recebido, dispensado (com motivo) e desfazer', async () => {
  const marcar = (chave, acao, motivo) => api('admin', 'PATCH', '/api/cobrancas/itens', { clienteId: ids.cliente, chave, acao, motivo })
  assert.equal((await marcar('cliente:CAF', 'DISPENSADA')).status, 400)
  assert.equal((await marcar('cliente:CAF', 'DISPENSADA', 'Não é agricultor familiar')).status, 200)
  assert.equal((await marcar('cliente:CPF', 'RECEBIDA')).status, 200)
  let l = await chaves()
  assert.ok(!l.includes('cliente:CAF') && !l.includes('cliente:CPF'))
  assert.equal((await marcar('cliente:CAF', 'DESFAZER')).status, 200)
  l = await chaves()
  assert.ok(l.includes('cliente:CAF'))
})

test('pedido avulso não aceita projeto de outro cliente', async () => {
  const outro = await prisma.cliente.create({ data: { nome: 'Outro', cpfCnpj: `out-${marca}` } })
  assert.equal((await api('admin', 'POST', '/api/cobrancas/itens', { clienteId: outro.id, projetoId: ids.projeto, titulo: 'x' })).status, 400)
  assert.equal((await api('admin', 'POST', '/api/cobrancas/itens', { clienteId: ids.cliente, titulo: 'x' })).status, 400, 'sem processo')
  const novo = { clienteId: ids.cliente, projetoId: ids.projeto, titulo: 'Foto da placa', prazo: new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10) }
  assert.equal((await api('gestor', 'POST', '/api/cobrancas/itens', novo)).status, 403)
  assert.equal((await api('admin', 'POST', '/api/cobrancas/itens', novo)).status, 201)
  const item = (await cobranca()).itens.find(i => i.titulo === 'Foto da placa')
  assert.equal(item.grupo, 'Fazenda Teste'); assert.equal(item.prazo.slice(0, 10), novo.prazo)
  assert.equal((await api('gestor', 'GET', `/api/cobrancas/projeto/${ids.projeto}`)).status, 403)
  const doProjeto = (await api('admin', 'GET', `/api/cobrancas/projeto/${ids.projeto}`)).corpo
  assert.ok(doProjeto.cobravel && doProjeto.historico.length === 1 && doProjeto.cliente.itens.some(i => i.titulo === 'Foto da placa'))
  const { processos } = (await api('admin', 'GET', '/api/cobrancas/itens')).corpo
  assert.ok(processos.some(p => p.id === ids.projeto && p.cliente.id === ids.cliente))
})

test('serviço contratado: gera tarefas ao entrar no Operacional e pede o documento extra', async () => {
  const r = await api('admin', 'PATCH', `/api/projetos/${ids.projeto}`, { servicosContratados: JSON.stringify([`Outorga ${marca}`]), etapaPipeline: 'OPERACIONAL' })
  assert.equal(r.status, 200)
  assert.ok((await chaves()).includes(`servico:${ids.projeto}:teste-de-vazao`))
  ids.tarefa = (await prisma.tarefa.findFirstOrThrow({ where: { projetoId: ids.projeto } })).id
})

test('tarefa aguardando cliente entra na cobrança e sai ao concluir', async () => {
  assert.equal((await api('tecnico', 'PATCH', '/api/tarefas', { id: ids.tarefa, aguardandoCliente: 'Foto do poço' })).status, 200)
  assert.ok((await chaves()).includes(`tarefa:${ids.tarefa}`))
  assert.equal((await api('admin', 'PATCH', '/api/tarefas', { id: ids.tarefa, status: 'CONCLUIDA' })).status, 200)
  assert.ok(!(await chaves()).includes(`tarefa:${ids.tarefa}`))
})

test('dois protocolos no mesmo projeto; concluir protocolo não abre licença; lista mínima para', async () => {
  for (const codigoOrgao of ['A', 'B']) {
    const r = await api('admin', 'POST', '/api/processos', { projetoId: ids.projeto, tipo: 'OUTORGA', codigoOrgao: `${codigoOrgao}-${marca}`, data: new Date().toISOString().slice(0, 10) })
    assert.ok(r.status < 300, JSON.stringify(r.corpo))
  }
  assert.equal(await prisma.processoOrgao.count({ where: { projetoId: ids.projeto } }), 2)
  assert.equal(await prisma.licenca.count({ where: { projetoId: ids.projeto } }), 0)
  assert.ok(!(await chaves()).some(c => c.startsWith('imovel:') || c.startsWith('servico:')))
})

test('exigência do órgão marcada "depende do cliente" entra; a outra não', async () => {
  const processo = await prisma.processoOrgao.findFirstOrThrow({ where: { projetoId: ids.projeto } })
  const r = await api('admin', 'POST', '/api/pendencias', {
    projetoId: ids.projeto, processoId: processo.id, numeroPedido: '10', data: new Date().toISOString().slice(0, 10),
    prazoResposta: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
    acoes: [{ descricao: 'Declaração assinada', dependeCliente: true }, { descricao: 'Refazer mapa' }],
  })
  assert.equal(r.status, 201)
  const titulos = (await cobranca()).itens.filter(i => i.origem === 'ORGAO').map(i => i.titulo)
  assert.deepEqual(titulos, ['Declaração assinada'])
})

test('taxa anexada à ação da pendência vai na cobrança do cliente', async () => {
  const acao = await prisma.acaoPendencia.findFirstOrThrow({ where: { descricao: 'Refazer mapa', pendencia: { projetoId: ids.projeto } } })
  const enviar = async (entidadeId, quem = 'admin') => {
    const fd = new FormData()
    fd.append('arquivo', new File(['%PDF-1.4 teste'], 'taxa.pdf', { type: 'application/pdf' }))
    for (const [k, v] of Object.entries({ projetoId: ids.projeto, tipo: 'pendencia', categoria: 'TAXA', entidadeId })) fd.append(k, v)
    const res = await fetch(`${BASE}/api/upload`, { method: 'POST', headers: { cookie: sessao[quem] }, body: fd })
    return { status: res.status, corpo: await res.json() }
  }
  assert.equal((await enviar('nao-existe')).status, 400)
  const doc = await enviar(acao.id)
  assert.equal(doc.status, 201, JSON.stringify(doc.corpo))
  const solto = await prisma.documento.create({ data: { nome: 'x.pdf', url: '/x', categoria: 'TAXA', projetoId: ids.projeto } })

  const pedir = corpo => api('gestor', 'POST', '/api/acoes/solicitar', { id: acao.id, pedido: 'Pagamento das taxas', documentoIds: [doc.corpo.documentoId], ...corpo })
  assert.equal((await pedir({ pedido: ' ' })).status, 400)
  assert.equal((await pedir({ documentoIds: [solto.id] })).status, 409, 'arquivo de fora da ação')
  assert.equal((await pedir()).status, 200)
  const item = async () => (await cobranca()).itens.find(i => i.chave === `acao:${acao.id}`)
  assert.equal((await item()).titulo, 'Pagamento das taxas')
  assert.deepEqual((await item()).arquivos.map(a => a.nome), ['taxa.pdf'])

  await api('admin', 'PATCH', '/api/cobrancas/itens', { clienteId: ids.cliente, chave: `acao:${acao.id}`, acao: 'RECEBIDA' })
  assert.equal(await item(), undefined)
  assert.equal((await pedir()).status, 200)
  assert.ok(await item(), 'pedido de novo volta para a cobrança')

  await prisma.acaoPendencia.update({ where: { id: acao.id }, data: { concluida: true } })
  assert.equal((await pedir()).status, 409)
  await prisma.pendencia.update({ where: { id: acao.pendenciaId }, data: { status: 'CONCLUIDA' } })
  assert.equal((await enviar(acao.id)).status, 400, 'pendência concluída é só leitura')
  await prisma.pendencia.update({ where: { id: acao.pendenciaId }, data: { status: 'ABERTA' } })
})

test('licença emitida em todos os protocolos encerra a cobrança e impede pedido novo', async () => {
  const pedir = () => api('admin', 'POST', '/api/cobrancas/itens', { clienteId: ids.cliente, projetoId: ids.projeto, titulo: 'Outro pedido' })
  const oferecido = async () => (await api('admin', 'GET', '/api/cobrancas/itens')).corpo.processos.some(p => p.id === ids.projeto)
  const licenca = n => prisma.licenca.create({ data: { projetoId: ids.projeto, numero: `${n}-${marca}`, dataEmissao: new Date() } })
  await licenca(1)
  assert.equal((await pedir()).status, 201, 'um dos dois protocolos ainda aguarda')
  await licenca(2)
  assert.equal((await pedir()).status, 409)
  assert.equal(await oferecido(), false)
  assert.deepEqual(await chaves(), [])
  const p = (await api('admin', 'GET', `/api/cobrancas/projeto/${ids.projeto}`)).corpo
  assert.ok(p.licenciado && !p.cobravel)
  await prisma.licenca.deleteMany({ where: { projetoId: ids.projeto } })
  assert.equal(await oferecido(), true)
})

test('arquivo de pasta restrita é negado a quem não tem o módulo', async () => {
  const d = await prisma.documento.create({ data: { nome: 'c.pdf', url: '/x', driveFileId: 'simulado', categoria: 'CONTRATO', projetoId: ids.projeto } })
  assert.equal((await api('tecnico', 'GET', `/api/arquivos/${d.id}`)).status, 403)
})

test('só o ADMIN exclui projeto; excluído sai da cobrança', async () => {
  assert.equal((await api('gestor', 'DELETE', `/api/projetos/${ids.projeto}`, { motivo: 'x' })).status, 403)
  assert.equal((await api('admin', 'DELETE', `/api/projetos/${ids.projeto}`, { motivo: 'teste' })).status, 200)
  assert.ok(!(await chaves()).some(c => c.startsWith('acao:')))
})

test('erro inesperado devolve código, e o ADMIN acha pelo código', async () => {
  const r = await api('tecnico', 'POST', '/api/projetos', { clienteId: 'nao-existe', tipoServico: 'Ambiental' })
  assert.equal(r.status, 500)
  assert.match(r.corpo.error, /Código: E-[0-9A-F]{8}/)
  assert.equal(r.corpo.detalhe, undefined)
  const { erros } = (await api('admin', 'GET', `/api/erros?codigo=${r.corpo.codigo}`)).corpo
  assert.equal(erros.length, 1); assert.equal(erros[0].usuario, 'tecnico')
})

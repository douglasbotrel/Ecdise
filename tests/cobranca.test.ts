import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itensDoProjeto, itensPendentes, jaLicenciado, lerConfig, lerExtras, montarMensagem, prazoDaMensagem, type ClienteCobranca, type ProjetoCobranca } from '../src/lib/cobranca.ts'

const agora = new Date('2026-12-27T15:00:00Z')
const dias = (n: number) => new Date(agora.getTime() - n * 86_400_000)
const cfg = lerConfig(null)
const projeto = (p: Partial<ProjetoCobranca> = {}): ProjetoCobranca => ({
  id: 'p1', codigo: 'PRJ-1', tipoServico: 'Ambiental', imovelNome: 'Fazenda Boa', car: null, etapaPipeline: 'OPERACIONAL', protocolado: false, emAcompanhamento: false, licenciado: false,
  criadoEm: dias(100), servicos: [], documentos: [], tarefas: [], acoes: [], itensCredito: [], ...p,
})
const cliente = (projetos: ProjetoCobranca[], c: Partial<ClienteCobranca> = {}): ClienteCobranca =>
  ({ id: 'c1', nome: 'João Silva', cpfCnpj: '123.456.789-09', projetos, solicitacoes: [], ...c })
const guardada = (chave: string, s: object) => ({ chave, projetoId: null, titulo: 'x', instrucao: null, prazo: null, status: 'ABERTA', recebidoEm: null, ultimaCobranca: null, vezesCobrada: 0, ...s })
const chaves = (c: ClienteCobranca, extras = new Map(), conf = cfg) => itensPendentes(c, extras, conf, agora).map(i => i.chave)

test('lista mínima: 7 itens para pessoa física, representante e contrato social para empresa', () => {
  assert.deepEqual(chaves(cliente([projeto()])), [
    'cliente:RG', 'cliente:CPF', 'cliente:COMPROVANTE_ENDERECO', 'cliente:CAF', 'imovel:p1:MATRICULA', 'imovel:p1:CCIR', 'imovel:p1:RECIBO_CAR',
  ])
  const pj = chaves(cliente([projeto()], { cpfCnpj: '11.222.333/0001-81' }))
  assert.ok(pj.includes('cliente:CONTRATO_SOCIAL') && pj.includes('cliente:CARTAO_CNPJ') && !pj.includes('cliente:RG') && !pj.includes('cliente:CPF'))
})

test('dois projetos: documento pessoal uma vez só; do imóvel, uma vez por imóvel', () => {
  const mesmo = chaves(cliente([projeto(), projeto({ id: 'p2', imovelNome: 'fazenda  boa', criadoEm: dias(5) })]))
  assert.equal(mesmo.length, 7)
  const outro = chaves(cliente([projeto(), projeto({ id: 'p2', imovelNome: 'Sítio Novo', criadoEm: dias(5) })]))
  assert.equal(outro.length, 10)
  assert.equal(outro.filter(c => c === 'cliente:RG').length, 1)
})

test('arquivo anexado resolve o item; certidão OU escritura; vencido volta', () => {
  const doc = (categoria: string, d: number) => ({ categoria, criadoEm: dias(d) })
  const c = (docs: any[]) => cliente([projeto({ documentos: docs })])
  assert.ok(!chaves(c([doc('ESCRITURA', 10)])).includes('imovel:p1:MATRICULA'))
  assert.ok(!chaves(c([doc('MATRICULA', 10)])).includes('imovel:p1:MATRICULA'))
  const vencida = itensPendentes(c([doc('MATRICULA', 31)]), new Map(), cfg, agora).find(i => i.chave === 'imovel:p1:MATRICULA')
  assert.equal(vencida?.vencido, true)
  assert.ok(!chaves(c([doc('RG', 900)])).includes('cliente:RG'))
})

test('documento do cliente vale para todos os projetos, mesmo vindo de um concluído', () => {
  const c = cliente([projeto({ etapaPipeline: 'CONCLUIDO', documentos: [{ categoria: 'RG', criadoEm: dias(300) }] }), projeto({ id: 'p2', imovelNome: 'Outra' })])
  assert.ok(!chaves(c).includes('cliente:RG'))
})

test('antes da operação nada é cobrado', () => {
  const tudo = { acoes: [{ id: 'a', descricao: 'x', prazo: null }], tarefas: [{ id: 't', aguardandoCliente: 'y' }] }
  const manual = [guardada('manual:1', {}), guardada('manual:2', { projetoId: 'p1' })]
  for (const p of [
    ...['SOLICITACAO', 'EM_ANALISE_RAPIDA', 'ANALISE_CONCLUIDA', 'AGUARDANDO_CONTRATO', 'AGUARDANDO_SINAL', 'CANCELADO'].map(etapaPipeline => ({ etapaPipeline })),
  ]) assert.deepEqual(chaves(cliente([projeto({ ...tudo, ...p })], { solicitacoes: manual })), [], JSON.stringify(p))
  assert.equal(chaves(cliente([projeto({ etapaPipeline: 'EM_EXECUCAO' })], { solicitacoes: manual })).length, 9)
})

test('licença emitida, ou concluído fora do acompanhamento, encerra a cobrança', () => {
  const tudo = { acoes: [{ id: 'a', descricao: 'x', prazo: null }], tarefas: [{ id: 't', aguardandoCliente: 'y' }] }
  const manual = [guardada('manual:2', { projetoId: 'p1' })]
  for (const p of [{ licenciado: true }, { licenciado: true, emAcompanhamento: true, etapaPipeline: 'CONCLUIDO' }, { etapaPipeline: 'CONCLUIDO' }]) {
    assert.deepEqual(chaves(cliente([projeto({ ...tudo, ...p })], { solicitacoes: manual })), [], JSON.stringify(p))
  }
  assert.deepEqual(chaves(cliente([projeto({ ...tudo, emAcompanhamento: true, etapaPipeline: 'CONCLUIDO' })], { solicitacoes: manual })), ['acao:a', 'manual:2'])
  assert.equal(jaLicenciado(0, 0), false)
  assert.equal(jaLicenciado(1, 0), true)
  assert.equal(jaLicenciado(1, 1), true)
  assert.equal(jaLicenciado(1, 2), false, 'o segundo protocolo ainda aguarda')
})

test('projeto ainda em negociação não aumenta a cobrança de quem já está em operação', () => {
  assert.equal(chaves(cliente([projeto(), projeto({ id: 'p2', imovelNome: 'Outra', etapaPipeline: 'SOLICITACAO' })])).length, 7)
})

test('protocolado, concluído, cancelado e Crédito Rural não pedem a lista mínima', () => {
  for (const p of [{ protocolado: true }, { etapaPipeline: 'CONCLUIDO' }, { etapaPipeline: 'CANCELADO' }, { tipoServico: 'Crédito Rural' }]) {
    assert.deepEqual(chaves(cliente([projeto(p)])), [], JSON.stringify(p))
  }
})

test('exigência do órgão é cobrada mesmo com o projeto em acompanhamento; tarefa e crédito também entram', () => {
  assert.deepEqual(chaves(cliente([projeto({ etapaPipeline: 'CONCLUIDO', emAcompanhamento: true, protocolado: true, acoes: [{ id: 'a1', descricao: 'Enviar mapa', prazo: null }] })])), ['acao:a1'])
  const credito = projeto({
    tipoServico: 'Crédito Rural', tarefas: [{ id: 't1', aguardandoCliente: 'Foto do poço' }],
    itensCredito: [
      { id: 'i1', titulo: 'CAF', status: 'PENDENTE', obrigatorio: true, validade: null },
      { id: 'i2', titulo: 'Em dia', status: 'VALIDADO', obrigatorio: true, validade: dias(-200) },
      { id: 'i3', titulo: 'Vencido', status: 'VALIDADO', obrigatorio: true, validade: dias(2) },
    ],
  })
  assert.deepEqual(chaves(cliente([credito])), ['tarefa:t1', 'credito:i1', 'credito:i3'])
})

test('extras do serviço contratado, sem repetir o que a lista mínima já pede', () => {
  const extras = new Map([['Outorga', lerExtras(['Teste de vazão', 'teste de vazao', { titulo: 'Matrícula', categoria: 'MATRICULA' }])]])
  const lista = chaves(cliente([projeto({ servicos: ['Outorga'] })]), extras)
  assert.deepEqual(lista.filter(c => c.startsWith('servico:')), ['servico:p1:teste-de-vazao'])
  assert.ok(!chaves(cliente([projeto()]), extras).some(c => c.startsWith('servico:')))
  assert.deepEqual(lerExtras('não é json'), [])
})

test('dispensado e recebido à mão saem; recebido à mão também vence', () => {
  const c = (s: any[]) => chaves(cliente([projeto()], { solicitacoes: s }))
  assert.ok(!c([guardada('cliente:CAF', { status: 'DISPENSADA' })]).includes('cliente:CAF'))
  assert.ok(!c([guardada('imovel:p1:MATRICULA', { status: 'RECEBIDA', recebidoEm: dias(3) })]).includes('imovel:p1:MATRICULA'))
  assert.ok(c([guardada('imovel:p1:MATRICULA', { status: 'RECEBIDA', recebidoEm: dias(40) })]).includes('imovel:p1:MATRICULA'))
})

test('intervalo entre cobranças conta em dias de calendário', () => {
  const item = (d: Date) => itensPendentes(cliente([projeto()], { solicitacoes: [guardada('cliente:RG', { status: 'PEDIDA', ultimaCobranca: d, vezesCobrada: 1 })] }), new Map(), cfg, agora)[0]
  assert.equal(item(dias(2)).cobrarHoje, false)
  assert.equal(item(new Date('2026-12-24T23:00:00Z')).cobrarHoje, true)
})

test('configuração: documento desligado não é pedido; mensagem sem {itens} volta ao padrão', () => {
  const conf = lerConfig({ intervaloDias: '7', mensagem: 'oi', documentos: { CAF: { ativo: false }, CCIR: { validadeDias: null } } })
  assert.equal(conf.intervaloDias, 7)
  assert.ok(conf.mensagem.includes('{itens}'))
  assert.equal(conf.documentos.CCIR.validadeDias, null)
  assert.ok(!chaves(cliente([projeto()]), new Map(), conf).includes('cliente:CAF'))
})

test('mensagem: numerada, separada por imóvel, assinada; texto do item não vira marcador', () => {
  const m = montarMensagem('{nome}|{remetente}|{prazo}\n{itens}', [
    { titulo: 'CPF', instrucao: '', grupo: 'Seus documentos' }, { titulo: 'CCIR {prazo}', instrucao: 'atualizado', grupo: 'Fazenda Boa' },
  ], { nome: 'João Silva', remetente: 'Ana Lima', consultoria: 'Verde', prazo: '30/12/2026' })
  assert.equal(m, 'João|Ana, da Verde|30/12/2026\n*Seus documentos*\n1. CPF\n\n*Fazenda Boa*\n2. CCIR {prazo} (atualizado)')
})

test('itens do projeto: os dele, os pessoais e os do mesmo imóvel', () => {
  const p2 = projeto({ id: 'p2', codigo: 'PRJ-2', imovelNome: 'Outra', acoes: [{ id: 'x', descricao: 'Declaração', prazo: null }] })
  const itens = itensPendentes(cliente([projeto(), p2]), new Map(), cfg, agora)
  const r = itensDoProjeto(itens, p2).map(i => i.chave)
  assert.ok(r.includes('acao:x') && r.includes('cliente:CPF') && r.includes('imovel:p2:CCIR'))
  assert.ok(!r.some(c => c.startsWith('imovel:p1:')))
})

test('prazo da mensagem: respeita o do pedido avulso', () => {
  const m = (prazo: string | null, origem = 'MANUAL') => ({ origem, prazo })
  assert.equal(prazoDaMensagem([m(null)], '2026-12-27', 5), '2027-01-01')
  assert.equal(prazoDaMensagem([m('2027-01-20')], '2026-12-27', 5), '2027-01-20')
  assert.equal(prazoDaMensagem([m('2027-01-20'), m(null)], '2026-12-27', 5), '2027-01-01')
  assert.equal(prazoDaMensagem([m('2026-12-29'), m(null)], '2026-12-27', 5), '2026-12-29')
  assert.equal(prazoDaMensagem([m('2026-12-01')], '2026-12-27', 5), '2027-01-01')
  assert.equal(prazoDaMensagem([m('2026-12-28', 'ORGAO')], '2026-12-27', 5), '2027-01-01')
})

test('taxa anexada à pendência: usa o texto do pedido, avisa do anexo e leva o arquivo', () => {
  const taxa = { id: 'd1', nome: 'taxa.pdf', url: '/api/arquivos/d1', categoria: 'TAXA' }
  const item = (a: object) => itensPendentes(cliente([projeto({ protocolado: true, acoes: [{ id: 'a', descricao: 'Emitir DARE', prazo: null, ...a }] })]), new Map(), cfg, agora)[0]
  const i = item({ pedidoCliente: 'Pagamento das taxas', arquivos: [taxa] })
  assert.equal(i.titulo, 'Pagamento das taxas')
  assert.equal(i.instrucao, 'arquivo em anexo; depois de pagar, envie o comprovante')
  assert.deepEqual(i.arquivos, [taxa])
  assert.equal(item({ arquivos: [{ ...taxa, categoria: 'OFICIO' }, taxa] }).instrucao, '2 arquivos em anexo; depois de pagar, envie o comprovante')
  assert.deepEqual([item({}).titulo, item({}).instrucao], ['Emitir DARE', ''])
})

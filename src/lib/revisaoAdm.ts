// Regras do quadro "Para resolver" do ADM (sem dependências, para poder testar).
// Cada item some sozinho quando o dado é corrigido: nada é gravado, tudo é recalculado.

export type ItemRevisao = {
  id: string
  titulo: string
  detalhe: string
  acao: string
  link: string
  cobranca?: boolean // mostrado no bloco "Cobrar clientes"
}

type ProjetoRef = { id: string; codigo: string; nome: string }

export type DadosRevisao = {
  contratos: {
    id: string
    codigo: string
    statusContrato: string
    criadoEm: Date
    valorTotal: number
    somaParcelas: number
    projeto: ProjetoRef
  }[]
  parciais: { id: string; residual: number; projeto: ProjetoRef }[]
  semContrato: ProjetoRef[]
  semResponsavel: ProjetoRef[]
  servicosSemPreco: string[]
  driveParado: boolean
  // Só o ADMIN recebe os dois abaixo
  aCobrar?: { id: string; nome: string; temWhatsapp: boolean; itens: string[] }[]
  errosHoje?: number
}

export const DIAS_SEM_ASSINATURA = 7
const DIA = 86_400_000
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const ref = (p: ProjetoRef) => `${p.codigo} · ${p.nome}`

export function montarRevisao(d: DadosRevisao, agora: Date): ItemRevisao[] {
  const itens: ItemRevisao[] = []

  if (d.driveParado) {
    itens.push({
      id: 'drive', titulo: 'Google Drive desconectado', detalhe: 'O envio e a abertura de arquivos estão parados',
      acao: 'Reconectar', link: '/configuracoes?aba=arquivos',
    })
  }

  for (const c of d.contratos) {
    if (c.valorTotal <= 0) {
      itens.push({
        id: `contrato-valor-${c.id}`, titulo: 'Contrato sem valor', detalhe: ref(c.projeto),
        acao: 'Definir valor', link: `/contratos?abrir=${c.id}&editar=1`,
      })
    } else if (Math.abs(c.somaParcelas - c.valorTotal) >= 1) {
      // Diferenças de centavos de contratos antigos não incomodam o ADM
      itens.push({
        id: `contrato-parcelas-${c.id}`, titulo: 'Parcelas não somam o contrato',
        detalhe: `${ref(c.projeto)} — contrato ${brl(c.valorTotal)}, parcelas ${brl(c.somaParcelas)}`,
        acao: 'Conferir valores', link: `/contratos?abrir=${c.id}&editar=1`,
      })
    }
  }

  for (const p of d.parciais) {
    itens.push({
      id: `parcial-${p.id}`, titulo: 'Pagamento parcial aguardando você',
      detalhe: `${ref(p.projeto)} — faltam ${brl(p.residual)}`,
      acao: 'Decidir', link: `/financeiro?aprovar=${p.id}`,
    })
  }

  for (const p of d.semContrato) {
    itens.push({
      id: `sem-contrato-${p.id}`, titulo: 'Projeto em andamento sem contrato', detalhe: ref(p),
      acao: 'Criar contrato', link: `/contratos?projeto=${p.id}`,
    })
  }

  for (const p of d.semResponsavel) {
    itens.push({
      id: `sem-responsavel-${p.id}`, titulo: 'Projeto em execução sem responsável', detalhe: ref(p),
      acao: 'Atribuir', link: `/operacional/${p.id}`,
    })
  }

  for (const c of d.contratos) {
    const dias = Math.floor((agora.getTime() - c.criadoEm.getTime()) / DIA)
    if (c.statusContrato === 'AGUARDANDO_ASSINATURA' && dias >= DIAS_SEM_ASSINATURA) {
      itens.push({
        id: `assinatura-${c.id}`, titulo: `Contrato sem assinatura há ${dias} dias`, detalhe: ref(c.projeto),
        acao: 'Ver contrato', link: `/contratos?abrir=${c.id}`,
      })
    }
  }

  if (d.servicosSemPreco.length > 0) {
    const n = d.servicosSemPreco.length
    itens.push({
      id: 'servicos-sem-preco', titulo: `${n} serviço${n > 1 ? 's' : ''} sem preço cadastrado`,
      detalhe: d.servicosSemPreco.slice(0, 3).join(', ') + (n > 3 ? ` e mais ${n - 3}` : ''),
      acao: 'Definir preços', link: '/configuracoes?aba=servicos',
    })
  }

  if (d.errosHoje) {
    const n = d.errosHoje
    itens.push({
      id: 'erros', titulo: `${n} erro${n > 1 ? 's' : ''} no sistema nas últimas 24 horas`, detalhe: 'Veja o que falhou e em qual tela',
      acao: 'Ver erros', link: '/configuracoes?aba=erros',
    })
  }

  for (const c of d.aCobrar ?? []) {
    const n = c.itens.length
    itens.push({
      id: `cobrar-${c.id}`, cobranca: true,
      titulo: `Falta${n > 1 ? 'm' : ''} ${n} ${n > 1 ? 'itens' : 'item'} de ${c.nome}`,
      detalhe: c.itens.slice(0, 4).join(', ') + (n > 4 ? ` e mais ${n - 4}` : ''),
      acao: c.temWhatsapp ? 'Cobrar' : 'Cadastrar WhatsApp',
      link: c.temWhatsapp ? `/cobrancas?cliente=${c.id}` : `/clientes?editar=${c.id}`,
    })
  }

  return itens
}

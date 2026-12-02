import { describe, expect, it, vi } from 'vitest'
import { enderecoRub, montarFavorito, numeroDaLoja, origemRubValida } from './protocolo'
import { agruparAuditoriasRub, etapasDaColeta, itensEsperadosDoDia, numeroRub, pedidoDeLotes, planejarPedido, precisaAtualizar, statusDaEtapa, tipoDaAuditoriaRub } from './planejamento'
import { foraDaVendaPorProduto, movimentacaoRub, perdasPorMotivo, quadroValidade, quantidadeRub, tarefasDeValidadeAbertas } from './extras'
import { aplicarAuditoriaRub, colunasFaltando, divergenciaEstoque, divergenciasDaAuditoria, juntarPorCodigo } from './importacao'
import { mesclarImportacao, mesclarImportacaoDoDia } from '../utils/estoque/naoVinculados'
import { presencaBaseDaRuptura } from '../utils/auditoria/rupturaPresenca'

const presenca = (id, local, extra = {}) => ({ ID_AUDITORIA: id, CODIGO: `Auditoria de Presença: ${local} - ${local}`, DESCRICAO: 'Auditoria de Presença', DATA_HORA_INI: '2026-11-24 07:30:11.906', DATA_HORA: '2026-11-24 15:22:43.368', SITUACAO: 'Encerrada (Crítico)', QTD: '3 (15,00%)', QTD_ITENS_VALIDOS: '20', QTD_TOTAL: '38', CUSTO: '2294.303000', ...extra })
const resumo = {
  auditorias: {
    presenca: [
      presenca('1', 'FLV'),
      presenca('2', 'F03', { QTD: '41 (20,30%)', QTD_ITENS_VALIDOS: '202' }),
      { ID_AUDITORIA: '3', CODIGO: 'Auditoria de Ruptura: Lista de Produtos', DESCRICAO: 'Auditoria de Ruptura', DATA_HORA_INI: '2026-11-25 07:30:00.008', SITUACAO: 'Encerrada (Crítico)', QTD: '2798 (95,46%)', QTD_ITENS_VALIDOS: '2931', QTD_TOTAL: '2963' }
    ],
    etiqueta: [
      { ID_AUDITORIA: '9', CODIGO: 'Auditoria de Etiqueta: FLV - FLV', DESCRICAO: 'Auditoria de Etiqueta', DATA_HORA_INI: '2026-11-26 07:30:13.443', SITUACAO: 'Aberta (Com erro)', T9_QTD: '18 (100,00%)', ESTOQUE_OU_LIDO: '18', QTD_TOTAL: '33' }
    ]
  }
}

describe('protocolo do RUB', () => {
  it('aceita só endereços do RUB na rede interna', () => {
    expect(origemRubValida('http://l0101-rub01')).toBe(true)
    expect(origemRubValida('http://10.0.0.5')).toBe(true)
    expect(origemRubValida('http://192.168.0.10:8080')).toBe(true)
    expect(origemRubValida('https://exemplo.com')).toBe(false)
    expect(origemRubValida('http://10.0.0.5.evil.com')).toBe(false)
    expect(origemRubValida('http://localhost:5173')).toBe(false)
  })

  it('lê o número da loja e monta o endereço l0<loja>-rub01', () => {
    expect(numeroDaLoja('101 - Loja Exemplo (Centro) - SP')).toBe('101')
    expect(enderecoRub('101')).toBe('http://l0101-rub01/vue/')
    expect(enderecoRub('')).toBeNull()
  })

  it('favorito abre o painel no clique e carrega o coletor do mesmo endereço', () => {
    const f = montarFavorito('https://dashboard-ti-five.vercel.app/')
    expect(f.startsWith('javascript:')).toBe(true)
    expect(f).toContain("window.open(p+'/?rub=1','painel-rub')")
    expect(f).toContain("/rub/coletor.js?v=")
    expect(f).not.toMatch(/[\n%]/)
    expect(() => new Function(f.slice('javascript:'.length))).not.toThrow()
    expect(() => montarFavorito("x';alert(1);'")).toThrow()
  })
})

describe('auditorias do RUB agrupadas por dia', () => {
  const grupos = agruparAuditoriasRub(resumo)

  it('separa Presença, Ruptura e Etiqueta e soma o índice oficial', () => {
    expect(numeroRub('2798 (95,46%)')).toBe(2798)
    expect(tipoDaAuditoriaRub('presenca', { DESCRICAO: 'Auditoria de Ruptura' })).toBe('Ruptura')
    const ter = grupos.find(g => g.dia === '2026-11-24')
    expect(ter).toMatchObject({ tipo: 'Presença', pendentes: 44, base: 222, encerrada: true, misto: false })
    expect(ter.locais.map(l => l.local)).toEqual(['F03 - F03', 'FLV - FLV'])
    expect(grupos.find(g => g.dia === '2026-11-25')).toMatchObject({ tipo: 'Ruptura', pendentes: 2798, base: 2931 })
    expect(grupos.find(g => g.dia === '2026-11-26')).toMatchObject({ tipo: 'Etiqueta', pendentes: 18, base: 18, encerrada: false })
  })

  it('a assinatura muda quando o RUB muda e não muda quando nada mudou', () => {
    const igual = agruparAuditoriasRub(JSON.parse(JSON.stringify(resumo)))
    expect(igual.map(g => g.assinatura)).toEqual(grupos.map(g => g.assinatura))
    const mudou = JSON.parse(JSON.stringify(resumo))
    mudou.auditorias.etiqueta[0].T9_QTD = '10 (55,00%)'
    expect(agruparAuditoriasRub(mudou).find(g => g.programa === 'etiqueta').assinatura).not.toBe(grupos.find(g => g.programa === 'etiqueta').assinatura)
  })

  it('pede só os dias que mudaram, do mais antigo para o mais novo, e o estoque a cada 2 h', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    const primeiro = planejarPedido({ grupos, agora })
    expect(primeiro.itens.filter(i => i.tipo === 'itens').map(i => i.dia)).toEqual(['2026-11-24', '2026-11-25', '2026-11-26'])
    expect(primeiro.itens.map(i => i.chave)).toEqual(expect.arrayContaining(['estoque', 'naoVinculados', 'validades', 'lista|vinculos', 'lista|locais']))
    const assinaturas = Object.fromEntries(grupos.filter(g => g.dia !== '2026-11-26').map(g => [g.chave, g.assinatura]))
    const depois = planejarPedido({ grupos, agora, estado: { assinaturas, ultimas: { estoque: new Date(2026, 10, 26, 9, 0).toISOString(), cadastros: new Date(2026, 10, 26, 8, 0).toISOString() } } })
    expect(depois.itens.filter(i => i.tipo === 'itens').map(i => i.dia)).toEqual(['2026-11-26'])
    expect(depois.itens.some(i => i.chave === 'estoque')).toBe(false)
    expect(depois.itens.some(i => i.chave === 'lista|vinculos')).toBe(false)
    expect(precisaAtualizar(new Date(2026, 10, 25, 23, 0).toISOString(), 12, agora)).toBe(true)
  })

  it('dia com auditoria aberta é buscado em todo ciclo, mesmo sem mudar a assinatura', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    const assinaturas = Object.fromEntries(grupos.map(g => [g.chave, g.assinatura]))
    const dias = planejarPedido({ grupos, agora, estado: { assinaturas } }).itens.filter(i => i.tipo === 'itens').map(i => i.dia)
    expect(dias).toEqual(grupos.filter(g => !g.encerrada).map(g => g.dia).sort())
    expect(dias).toContain('2026-11-26')
    // Encerrada no RUB, mas ainda aberta no painel: também busca
    const encerrado = grupos.find(g => g.encerrada)
    const comPainel = planejarPedido({ grupos, agora, estado: { assinaturas }, abertasNoPainel: [encerrado.chave] }).itens.filter(i => i.tipo === 'itens').map(i => i.dia)
    expect(comPainel).toContain(encerrado.dia)
  })
})

describe('etapas mostradas durante a atualização', () => {
  const itens = [
    { chave: 'itens|presenca|2026-11-24', tipo: 'itens' },
    { chave: 'itens|etiqueta|2026-11-26', tipo: 'itens' },
    { chave: 'validades', tipo: 'validades' },
    { chave: 'lista|tarefas', tipo: 'lista', lista: 'tarefas' },
    { chave: 'lista|dispositivos', tipo: 'lista', lista: 'dispositivos' }
  ]

  it('agrupa por assunto e mostra o status de cada um', () => {
    const etapas = etapasDaColeta({ itens, status: { 'itens|presenca|2026-11-24': 'concluido', 'itens|etiqueta|2026-11-26': 'andamento', validades: 'concluido', 'lista|tarefas': 'semAcesso' } })
    const por = Object.fromEntries(etapas.map(e => [e.id, e]))
    expect(por.auditorias).toMatchObject({ status: 'andamento', detalhe: '1 de 2 dias' })
    expect(por.validades.status).toBe('concluido')
    expect(por.tarefas).toMatchObject({ status: 'semAcesso', detalhe: 'seu usuário do RUB não tem acesso' })
    expect(por.coletores.status).toBe('pendente')
  })

  it('sem dia de auditoria novo: Auditorias aparece como concluída (nada mudou), salvo sem acesso', () => {
    expect(etapasDaColeta({ itens: [{ chave: 'validades', tipo: 'validades' }] })[0]).toMatchObject({ id: 'auditorias', status: 'concluido', detalhe: 'nada mudou' })
    const sem = etapasDaColeta({ itens: [], semAcesso: ['Auditorias de Etiqueta'] })
    expect(sem.map(e => e.status)).toEqual(['semAcesso'])
  })

  it('status agregado', () => {
    expect(statusDaEtapa(['concluido', 'concluido'])).toBe('concluido')
    expect(statusDaEtapa(['concluido', 'falhou'])).toBe('falhou')
    expect(statusDaEtapa(['semAcesso', 'concluido'])).toBe('semAcesso')
    expect(statusDaEtapa(['pendente', 'concluido'])).toBe('andamento')
    expect(statusDaEtapa(['pendente'])).toBe('pendente')
  })

  it('ordem: auditorias, validades e alertas primeiro; listas pesadas por último', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    const chaves = planejarPedido({ agora, codigosValidade: ['100'] }).itens.map(i => i.chave)
    expect(chaves.indexOf('validades')).toBeLessThan(chaves.indexOf('estoque'))
    expect(chaves.indexOf('lista|rupturaExposicao')).toBeLessThan(chaves.indexOf('lista|semVenda'))
    expect(chaves.indexOf('lista|semVenda')).toBeLessThan(chaves.indexOf('lista|validadeLotes'))
    expect(chaves.indexOf('lista|validadeLotes')).toBeLessThan(chaves.indexOf('lista|foraDaVenda'))
    expect(chaves.indexOf('lista|foraDaVenda')).toBeLessThan(chaves.indexOf('lista|vinculos'))
  })

  it('listas que mudam pouco a cada 2 h; alertas em todo ciclo', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    const ha1h = new Date(2026, 10, 26, 9, 0).toISOString()
    const ultimas = { semVenda: ha1h, tarefas: ha1h, dispositivos: ha1h, movimentacoes: ha1h }
    const chaves = planejarPedido({ agora, estado: { ultimas } }).itens.map(i => i.chave)
    expect(chaves).not.toContain('lista|semVenda')
    expect(chaves).not.toContain('lista|dispositivos')
    expect(chaves).toContain('lista|rupturaExposicao')
    expect(chaves).toContain('lista|reincidencias')
  })

  it('total de itens esperado do dia: só auditorias abertas e encerradas (como o relatório traz)', () => {
    const grupo = { locais: [{ situacao: 'Encerrada (Crítico)', itens: 300 }, { situacao: 'Aberta', itens: 120 }, { situacao: 'Iniciando', itens: 50 }] }
    expect(itensEsperadosDoDia(grupo)).toBe(420)
    expect(planejarPedido({ grupos: [{ chave: 'presenca|2026-11-24', programa: 'presenca', dia: '2026-11-24', tipo: 'Presença', assinatura: 'a', ...grupo }] }).itens[0].esperado).toBe(420)
  })

  it('custo dos produtos a cada 12 h', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    expect(planejarPedido({ agora }).itens.map(i => i.chave)).toContain('lista|custos')
    expect(planejarPedido({ agora, estado: { ultimas: { custos: new Date(2026, 10, 26, 8, 0).toISOString() } } }).itens.map(i => i.chave)).not.toContain('lista|custos')
  })

  it('lotes: todos a cada 6 h; no meio, só os produtos novos', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    expect(pedidoDeLotes({ codigosValidade: ['1', '2'], agora })).toMatchObject({ codigos: ['1', '2'], parcial: false })
    const ultima = new Date(2026, 10, 26, 8, 0).toISOString()
    expect(pedidoDeLotes({ codigosValidade: ['1', '2', '3'], codigosComLotes: ['1', '2'], ultima, agora })).toMatchObject({ codigos: ['3'], parcial: true })
    expect(pedidoDeLotes({ codigosValidade: ['1', '2'], codigosComLotes: ['1', '2'], ultima, agora })).toBeNull()
    expect(pedidoDeLotes({ codigosValidade: ['1'], ultima: new Date(2026, 10, 26, 3, 0).toISOString(), agora })).toMatchObject({ parcial: false })
  })

  it('validades em risco em todo ciclo (relatório pequeno, como a loja tira)', () => {
    const agora = new Date(2026, 10, 26, 10, 0)
    expect(planejarPedido({ agora, estado: { ultimas: { validades: new Date(2026, 10, 26, 9, 55).toISOString() } } }).itens.some(i => i.tipo === 'validades')).toBe(true)
  })
})

describe('dados do RUB nas telas', () => {
  it('perdas: vencimento vai para Vencimentos, o resto para Estoque', () => {
    const movs = [{ CODIGO: '338: LOJA - VENCIMENTO', CUSTO: '52.9743' }, { CODIGO: '334: LOJA - AVARIA OPERACIONAL', CUSTO: '97.5619' }, { CODIGO: '334: LOJA - AVARIA OPERACIONAL', CUSTO: '2.4381' }]
    expect(movimentacaoRub(movs[0])).toMatchObject({ motivo: 'LOJA - VENCIMENTO', vencimento: true, custo: 52.9743 })
    expect(perdasPorMotivo(movs)).toEqual([
      { motivo: 'LOJA - AVARIA OPERACIONAL', quantidade: 2, custo: 100, vencimento: false },
      { motivo: 'LOJA - VENCIMENTO', quantidade: 1, custo: 52.97, vencimento: true }
    ])
  })

  it('tarefas de validade abertas e quadro de validade', () => {
    const tarefas = [{ TAREFA_TIPO: 'Validade', TAREFA_SITUACAO: 'Aberta', PRODUTO_CODIGO: '1' }, { TAREFA_TIPO: 'Validade', TAREFA_SITUACAO: 'Encerrada' }, { TAREFA_TIPO: 'Auditoria de Presença', TAREFA_SITUACAO: 'Aberta' }]
    expect(tarefasDeValidadeAbertas(tarefas).map(t => t.codigo)).toEqual(['1'])
    const quadros = { painel_validade: [{ CONFIRMADAS: 'Não confirmadas', SITUACAO: 'TOTAL - Vencidas', QUANTIDADE: '92' }, { CONFIRMADAS: 'Não confirmadas', SITUACAO: 'Vencidas', DATA_VALIDADE: '2026-11-18', QUANTIDADE: '2' }] }
    expect(quadroValidade(quadros)).toEqual([{ grupo: 'Não confirmadas', situacao: 'Vencidas', quantidade: 92 }])
  })
})

describe('importação das planilhas do RUB', () => {
  it('estoque em faixas: junta as partes sem repetir o código da sobreposição', () => {
    const p1 = [{ 'Código': '1', Estoque: '11,5 KG' }, { 'Código': '2', Estoque: '3' }]
    const p2 = [{ 'Código': '1', Estoque: '11,5 KG' }, { 'Código': '3', Estoque: '20' }, { 'Código': '' }]
    expect(juntarPorCodigo([p1, p2, []]).map(l => l['Código'])).toEqual(['1', '2', '3'])
  })
  it('pede os produtos só das movimentações que ainda não tem finalizadas', () => {
    const { itens } = planejarPedido({ estado: { ultimas: {} }, movimentacoesConhecidas: ['7', '8'] })
    expect(itens.find(i => i.lista === 'itensMovimentacoes')).toMatchObject({ conhecidas: ['7', '8'] })
    expect(itens.some(i => i.lista === 'tarefasAlteradas')).toBe(true)
  })
  it('confere as colunas sem depender de acento ou maiúsculas', () => {
    expect(colunasFaltando(['Codigo', 'PRODUTO', 'Situação'], ['Código', 'Produto', 'Situação', 'Local'])).toEqual(['Local'])
  })

  it('aponta divergências de pendentes, substituição e reabertura', () => {
    const grupo = { chave: 'presenca|2026-11-24', tipo: 'Presença', dia: '2026-11-24', pendentes: 44, base: 222, percentual: 19.82, locais: [{}, {}], encerrada: false, misto: false, tipos: {} }
    const lista = divergenciasDaAuditoria({ grupo, analise: { itensPendentes: 40, parcialPercentual: 18 }, anterior: { id: 5, status: 'fechada', sku: 300, analise: { itensPendentes: 50 } } })
    // Aberta no RUB: pendentes diferentes ainda não são divergência.
    expect(lista.map(d => d.tipo)).toEqual(['substituida', 'reaberta'])
    const encerrada = divergenciasDaAuditoria({ grupo: { ...grupo, encerrada: true }, analise: { itensPendentes: 40, parcialPercentual: 18 }, anterior: null })
    expect(encerrada.map(d => d.tipo)).toEqual(['pendentes'])
  })

  it('estoque: só diverge acima de 1% do quadro "Em estoque"', () => {
    const quadros = { Produtos: [{ DESCRICAO: 'Em estoque', VALOR: '11707' }] }
    expect(divergenciaEstoque(11701, quadros)).toBeNull()
    expect(divergenciaEstoque(10000, quadros)).toMatchObject({ tipo: 'estoque' })
  })

  it('atualiza a auditoria do mesmo dia e tipo, com o RUB valendo e o cancelamento mantido', async () => {
    const linhas = [
      { 'Código': '1', Produto: 'A', Local: 'G01 - G01', Usuário: '1 (ANA)', Situação: 'Com Presença e com Estoque', 'Situação atual da auditoria': 'Aberta', 'Auditado em': '24/11/2026', 'Estoque atual': 5 },
      { 'Código': '2', Produto: 'B', Local: 'G01 - G01', Usuário: '', Situação: 'Sem Presença e Com Estoque', 'Situação atual da auditoria': 'Aberta', 'Auditado em': '24/11/2026', 'Estoque atual': 3 }
    ]
    const grupo = { chave: 'presenca|2026-11-24', programa: 'presenca', tipo: 'Presença', dia: '2026-11-24', pendentes: 1, base: 2, percentual: 50, locais: [{ encerrada: false }], encerrada: false, misto: false, tipos: {}, assinatura: 'x', ultimaLeitura: null }
    const existente = { id: 7, data: '2026-11-24', tipo: 'Presença', status: 'fechada', sku: 2, origem: 'rub', cancelamento: { em: '2026-11-24T10:00:00Z', motivo: 'teste' } }
    const store = {
      auditorias: [existente],
      auditoriasValidas: [],
      aguardarItens: async () => {},
      analisarDadosPresenca: (dados, sku) => ({ itensPendentes: dados.filter(d => !d._temPresenca).length, parcialPercentual: 50, totalItens: sku }),
      updateAuditoria: vi.fn(async () => {}),
      addAuditoria: vi.fn()
    }
    const r = await aplicarAuditoriaRub({ store, grupo, linhas })
    expect(r.criada).toBe(false)
    expect(store.addAuditoria).not.toHaveBeenCalled()
    const [id, campos] = store.updateAuditoria.mock.calls[0]
    expect(id).toBe(7)
    expect(campos).toMatchObject({ sku: 2, origem: 'rub', rub: { pendentes: 1, base: 2 } })
    expect(campos.status).toBeUndefined() // cancelada continua fechada
    expect(campos.dados).toHaveLength(2)
  })

  it('com uma cancelada mais nova no mesmo dia, atualiza a válida (a que está aberta)', async () => {
    const linhas = [{ 'Código': '1', Produto: 'A', Local: 'G01 - G01', Usuário: '1 (ANA)', Situação: 'Com Presença e com Estoque', 'Situação atual da auditoria': 'Encerrada', 'Auditado em': '30/11/2026', 'Estoque atual': 5 }]
    const grupo = { chave: 'presenca|2026-11-30', programa: 'presenca', tipo: 'Presença', dia: '2026-11-30', pendentes: 0, base: 1, percentual: 0, locais: [{ encerrada: true }], encerrada: true, misto: false, tipos: {}, assinatura: 'x', ultimaLeitura: null }
    const aberta = { id: 157, data: '2026-11-30', tipo: 'Presença', status: 'em_andamento', sku: 1 }
    const cancelada = { id: 160, data: '2026-11-30', tipo: 'Presença', status: 'fechada', sku: 1, cancelamento: { em: '2026-11-30T12:00:00Z', motivo: 'duplicada' } }
    const store = {
      auditorias: [aberta, cancelada],
      auditoriasValidas: [aberta],
      aguardarItens: async () => {},
      analisarDadosPresenca: () => ({ itensPendentes: 0, parcialPercentual: 0, totalItens: 1 }),
      updateAuditoria: vi.fn(async () => {}),
      addAuditoria: vi.fn()
    }
    await aplicarAuditoriaRub({ store, grupo, linhas })
    const [id, campos] = store.updateAuditoria.mock.calls[0]
    expect(id).toBe(157)
    expect(campos.status).toBe('fechada')
  })
})

describe('não vinculados e cancelamento', () => {
  it('atualização contínua não conta o mesmo dia duas vezes', () => {
    const d1 = mesclarImportacao([], [{ codigo: 'A' }], '2026-11-25')
    const d2 = mesclarImportacaoDoDia(d1, [{ codigo: 'A' }], '2026-11-26')
    const d3 = mesclarImportacaoDoDia(d2, [{ codigo: 'A' }], '2026-11-26')
    expect(d2[0].vezes).toBe(2)
    expect(d3[0].vezes).toBe(2)
    expect(mesclarImportacaoDoDia(d3, [], '2026-11-26')[0]).toMatchObject({ status: 'resolvido', resolvidoEm: '2026-11-26' })
  })

  it('presença cancelada não serve de base para a ruptura', () => {
    const p1 = { id: 1, tipo: 'Presença', data: '2026-11-20', dados: [{}] }
    const p2 = { id: 2, tipo: 'Presença', data: '2026-11-24', dados: [{}], cancelamento: { em: 'x' } }
    expect(presencaBaseDaRuptura('2026-11-25', [p1, p2]).id).toBe(1)
  })
})

describe('trânsito e fora da venda', () => {
  it('lê a quantidade na unidade de venda', () => {
    expect(quantidadeRub('PC (1): 12,000\nCX (12): 1,000')).toEqual({ valor: 12, unidade: 'PC' })
    expect(quantidadeRub('GRAMAS (1): 402607,000\nKG (1.000): 402,607\nCX (20.000): 20,130')).toEqual({ valor: 402.607, unidade: 'KG' })
    expect(quantidadeRub('CX (12): ,250')).toEqual({ valor: 0.25, unidade: 'CX' })
    expect(quantidadeRub(null)).toEqual({ valor: 0, unidade: '' })
    expect(quantidadeRub('300')).toEqual({ valor: 300, unidade: '' })
  })
  it('junta os locais de cada produto', () => {
    const m = foraDaVendaPorProduto([
      { CODIGO: '1', LOCAL: 'LJ - Loja', QTD: 'PC (1): 12,000', ULTIMA_ENTRADA: '2026-11-27 08:46:05', ULTIMA_SAIDA: '2026-11-12 18:15:42' },
      { CODIGO: '1', LOCAL: 'TS - Transito', QTDBLOQUEIO: 'PC (1): 12,000\nCX (12): 1,000', ULTIMA_ENTRADA: '2026-11-26 12:51:34', ULTIMA_SAIDA: '2026-09-23 16:56:03' },
      { CODIGO: '2', LOCAL: 'TR - Troca', QTDBLOQUEIO: 'UN (1): 3,000', ULTIMA_ENTRADA: '2026-11-12' }
    ])
    expect(m.get('1')).toMatchObject({ transito: 12, entradaTransito: '2026-11-26', foraDaVenda: 12, entradaLoja: '2026-11-27' })
    expect(m.get('2')).toMatchObject({ transito: 0, foraDaVenda: 3 })
    expect(m.get('2').locais[0]).toMatchObject({ local: 'TR - Troca', quantidade: 3, unidade: '' })
  })
})

describe('avisos de falha já resolvidos', () => {
  it('somem quando a mesma lista foi trazida depois do aviso', async () => {
    const { avisosResolvidos } = await import('./planejamento')
    const avisos = [
      { chave: 'falha|Não deu para buscar: Trânsito e estoque fora da venda, por produto', tipo: 'falha', titulo: 'Não deu para buscar: Trânsito e estoque fora da venda, por produto', em: '2026-11-27T15:43:00Z' },
      { chave: 'falha|Não deu para buscar: Reincidências da Presença', tipo: 'falha', titulo: 'Não deu para buscar: Reincidências da Presença', em: '2026-11-27T15:43:00Z' },
      { chave: 'acesso|x', tipo: 'acesso', titulo: 'x', em: '2026-11-27T10:00:00Z' }
    ]
    const listas = { foraDaVenda: { em: '2026-11-27T16:38:00Z' }, reincidencias: { em: '2026-11-27T15:00:00Z' } }
    expect(avisosResolvidos(avisos, listas)).toEqual(['falha|Não deu para buscar: Trânsito e estoque fora da venda, por produto'])
  })
})

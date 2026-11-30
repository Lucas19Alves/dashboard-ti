import { describe, expect, it } from 'vitest'
import {
  anomaliaDePerdas, anomaliasDeSetor, conferirPrevisao, diagnosticoDoItem, etapaDoItem, linhaDoTempo, movimentoEntreFotos,
  perdasSemExplicacao, previsaoPerdaDoMes, previsaoProximaAuditoria, previsaoVenceAntes, taxaDeAcerto, vendaDiaria
} from './inteligencia'

// Fotos de um item: estoque (e), dias sem venda (d), última compra (u)
const f = (data, e, d, u = '2026-11-01') => ({ data, e, d, u })

describe('movimento entre fotos', () => {
  it('separa venda, compra e queda sem venda', () => {
    expect(movimentoEntreFotos(f('2026-11-01', 10, 0), f('2026-11-02', 7, 0), 1)).toMatchObject({ vendeu: true, quedaSemVenda: 0 })
    expect(movimentoEntreFotos(f('2026-11-01', 10, 3), f('2026-11-03', 6, 5), 2)).toMatchObject({ vendeu: false, quedaSemVenda: 4 })
    expect(movimentoEntreFotos(f('2026-11-01', 2, 0), f('2026-11-02', 20, 0, '2026-11-02'), 1)).toMatchObject({ comprou: true, quedaSemVenda: 0 })
  })
  it('venda diária só com intervalos de venda (sem compra nem queda sem venda)', () => {
    const fotos = [f('2026-11-01', 30, 0), f('2026-11-03', 26, 0), f('2026-11-05', 22, 0), f('2026-11-06', 40, 0, '2026-11-06')]
    expect(vendaDiaria(fotos)).toEqual({ venda: 2, dias: 4 })
  })
})

describe('linha do tempo e diagnóstico', () => {
  it('monta eventos de estoque, auditoria e validade em ordem', () => {
    const ev = linhaDoTempo({
      fotosItem: [f('2026-11-01', 10, 3), f('2026-11-03', 6, 5), f('2026-11-04', 30, 0, '2026-11-04')],
      auditorias: [{ data: '2026-11-02', tipo: 'Presença', situacao: 'pendente', local: 'G05A', auditoriaId: 1 }],
      validades: [{ _validadeISO: '2026-11-20', _estoque: 12 }],
      hoje: '2026-11-10'
    })
    expect(ev.map(e => e.tipo)).toEqual(['validade', 'entrada', 'queda', 'auditoria'])
    expect(ev[0].futuro).toBe(true)
  })
  it('junta dias seguidos de venda numa linha e marca a queda fora do normal', () => {
    const ev = linhaDoTempo({
      fotosItem: [f('2026-11-01', 20, 0), f('2026-11-02', 18, 0), f('2026-11-03', 15, 0), f('2026-11-04', 12, 0), f('2026-11-05', 900, 0), f('2026-11-06', 12, 1)],
      custo: 2,
      hoje: '2026-11-10'
    })
    expect(ev.map(e => e.titulo)).toEqual(['Queda fora do normal', 'Estoque subiu sem compra', 'Vendeu'])
    expect(ev[2]).toMatchObject({ quantidade: 8, dias: 3, desde: '2026-11-01', antes: 20, depois: 12 })
    expect(ev[2].detalhe).toContain('de 01/11 a 04/11 (3 dias')
  })
  it('mostra baixas e quem encerrou a tarefa de validade', () => {
    const ev = linhaDoTempo({
      baixas: [{ data: '2026-11-05', requisicao: '7', motivo: 'LOJA - AVARIA OPERACIONAL', quantidade: 2, custo: 9, usuario: 'ANA SOUZA' }],
      historicoTarefas: [{ criada: '2026-11-03', data: '2026-11-04', hora: '09:15', encerrada: true, usuario: 'BRUNO LIMA' }],
      hoje: '2026-11-10'
    })
    expect(ev.map(e => e.titulo)).toEqual(['Baixa: loja - avaria operacional', 'Validade conferida por Bruno Lima'])
    expect(ev[0].detalhe).toContain('por Ana Souza')
  })
  it('conta o ciclo de cada lote pelo histórico das validades', () => {
    const ciclos = [
      { validade: '2026-11-05', primeira: '2026-11-01', destino: 'venceu', sobra: 4, qtdMax: 10, valorSobra: 8, retiradaPendente: true, diasVencido: 2, desdeOInicio: false, unidade: 'UN' },
      { validade: '2026-11-20', primeira: '2026-11-03', destino: 'saiuAntes', saiuEm: '2026-11-08', qtdInicial: 6, desdeOInicio: false },
      { validade: '2026-11-25', primeira: '2026-11-01', destino: 'ativo', qtdUltima: 9, desdeOInicio: true }
    ]
    const ev = linhaDoTempo({ ciclos, validades: [{ _validadeISO: '2026-11-25', _estoque: 9 }], hoje: '2026-11-10' })
    expect(ev.map(e => e.titulo)).toEqual(['Lote de 25/11/2026 vence', 'Lote de 20/11/2026 acabou antes de vencer', 'Lote de 05/11/2026 venceu: 4 un não vendidos', 'Lote de 20/11/2026 entrou na lista de validades', 'Lote de 05/11/2026 entrou na lista de validades'])
    expect(ev[2].detalhe).toContain('retirada pendente')
  })
  it('acha onde o item travou', () => {
    const fotosItem = [f('2026-11-01', 40, 0), f('2026-11-08', 26, 0), f('2026-11-15', 12, 0)]
    const diag = diagnosticoDoItem({
      t: { codigo: '1', estoque: 12, diasSemVenda: 0, ultimaCompra: '2026-11-01' },
      r: { codigo: '1', situacao: 'pendente', seguidasSemLeitura: 2 },
      fotosItem,
      validades: [{ _codigo: '1', _validadeISO: '2026-11-30', _estoque: 12 }],
      hoje: '2026-11-16'
    }).map(d => d.regra)
    expect(diag).toContain('nao-achado')
    expect(diag).not.toContain('vence-antes') // vende 2/dia: 12 un. acabam antes de 30/11
    const zero = diagnosticoDoItem({ t: { codigo: '2', estoque: 0 }, r: { codigo: '2', situacao: 'lidoSemEstoque', semEstoqueVezes: 2, ultimaLeitura: '2026-11-15' }, hoje: '2026-11-16' })
    expect(zero[0].regra).toBe('gondola-sem-sistema')
    const deposito = diagnosticoDoItem({ t: { codigo: '3', estoque: 50, ultimaCompra: '2026-11-14' }, faltaGondola: new Set(['3']), hoje: '2026-11-16' })
    expect(deposito[0].regra).toBe('chegou-nao-subiu')
    expect(etapaDoItem({ t: { codigo: '3', estoque: 50 }, faltaGondola: new Set(['3']) }).etapa).toBe('deposito')
  })
})

describe('perdas sem explicação', () => {
  it('soma as quedas sem venda e sem compra de cada item, com o valor pelo custo', () => {
    const fotos = [
      { data: '2026-11-01', itens: [{ c: 'A', e: 10, d: 2, u: 'x', s: 'S' }, { c: 'B', e: 5, d: 0, u: 'x' }] },
      { data: '2026-11-03', itens: [{ c: 'A', e: 7, d: 4, u: 'x', s: 'S' }, { c: 'B', e: 3, d: 0, u: 'x' }] }
    ]
    const r = perdasSemExplicacao({ fotos, custos: new Map([['A', 2.5]]) })
    expect(r).toEqual([expect.objectContaining({ codigo: 'A', quantidade: 3, valor: 7.5, conferir: false })])
  })

  it('queda coberta por baixa registrada no RUB não é perda sem explicação', () => {
    const foto = (data, e, d) => ({ data, itens: [{ c: 'P', e, d, u: 'x', s: 'PADARIA' }] })
    const fotos = [foto('2026-11-01', 20, 0), foto('2026-11-02', 15, 1), foto('2026-11-03', 10, 2)]
    const baixas = new Map([['P', [{ data: '2026-11-02', quantidade: 5 }, { data: '2026-11-03', quantidade: 3 }]]])
    const [r] = perdasSemExplicacao({ fotos, custos: new Map([['P', 1]]), baixas })
    // 20 → 15: a baixa de 5 explica tudo; 15 → 10: a de 3 explica parte, sobram 2 sem explicação.
    expect(r).toMatchObject({ quantidade: 2, registrada: 3, vezes: 1 })
  })
  it('queda atípica (estoque lançado errado e corrigido) fica fora do valor e marcada para conferir', () => {
    // Cerveja com ~8 un.: um dia aparece com 8.439 (lançamento errado) e volta a 8 sem venda registrada.
    const foto = (data, e, d) => ({ data, itens: [{ c: 'C', e, d, u: 'x', s: 'BEBIDAS' }] })
    const fotos = [foto('2026-11-01', 9, 0), foto('2026-11-02', 8, 0), foto('2026-11-03', 8439, 0), foto('2026-11-04', 8, 2), foto('2026-11-05', 9, 0), foto('2026-11-06', 6, 2)]
    const [r] = perdasSemExplicacao({ fotos, custos: new Map([['C', 44.68]]) })
    expect(r).toMatchObject({ codigo: 'C', atipica: 8431, quantidade: 3, conferir: true })
    expect(r.valor).toBeCloseTo(134.04, 2)
  })
})

describe('previsões', () => {
  it('vence antes de vender', () => {
    const r = previsaoVenceAntes({ validades: [{ _codigo: '1', _validadeISO: '2026-11-20', _estoque: 40 }, { _codigo: '2', _validadeISO: '2026-11-20', _estoque: 5 }], vendas: new Map([['1', 2], ['2', 2]]), hoje: '2026-11-10' })
    expect(r).toEqual([expect.objectContaining({ codigo: '1', sobra: 20, dias: 10 })])
  })
  it('vence antes de vender: estoque na unidade da venda, validade mais próxima, só quem vende', () => {
    const validades = [
      { _codigo: '1', _validadeISO: '2026-11-15', _estoque: 402607 }, // peso: planilha em gramas
      { _codigo: '1', _validadeISO: '2026-11-25', _estoque: 402607 }, // validade mais distante: ignora
      { _codigo: '2', _validadeISO: '2026-11-15', _estoque: 50 }, // não vende: fica fora
      { _codigo: '3', _validadeISO: '2027-03-01', _estoque: 50 } // além de 30 dias: fica fora
    ]
    const r = previsaoVenceAntes({ validades, vendas: new Map([['1', 10], ['2', 0], ['3', 1]]), estoques: new Map([['1', { estoque: 402.607, unidade: 'KG' }]]), hoje: '2026-11-10' })
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ codigo: '1', estoque: 402.607, unidade: 'KG', dias: 5 })
    expect(r[0].sobra).toBeCloseTo(352.607)
  })
  it('perda do mês projeta o ritmo', () => {
    const baixas = Array.from({ length: 10 }, (_, i) => ({ inicio: `2026-11-${String(i + 1).padStart(2, '0')}`, custo: 10 }))
    const r = previsaoPerdaDoMes(baixas, '2026-11-10')
    expect(r.ate).toBe(100)
    expect(r.projetado).toBe(300)
    expect(r.confiavel).toBe(true)
  })
  it('próxima auditoria por setor com tendência', () => {
    const aud = [1, 2, 3, 4].map(i => ({ tipo: 'Presença', data: `2026-11-0${i}`, analise: { porSetor: { DOCE: { lidos: 100 - i * 2, pendentes: i * 2 } } } }))
    const [s] = previsaoProximaAuditoria(aud)
    expect(s.setor).toBe('DOCE')
    expect(s.tendencia).toBe('piorando')
    expect(s.previsto).toBeGreaterThan(s.ultimo)
  })
  it('confere as previsões e calcula a taxa de acerto', () => {
    const p = { tipo: 'vai-faltar', feitaEm: '2026-11-01', alvo: '2026-11-03', dados: { ultimaCompra: 'x' } }
    expect(conferirPrevisao(p, [{ data: '2026-11-03', e: 0, u: 'x' }], '2026-11-10')).toBe('acertou')
    expect(conferirPrevisao(p, [{ data: '2026-11-08', e: 5, u: 'x' }], '2026-11-10')).toBe('errou')
    expect(conferirPrevisao(p, [{ data: '2026-11-04', e: 9, u: 'y' }], '2026-11-10')).toBe('anulada')
    const v = { tipo: 'vence-antes', feitaEm: '2026-11-01', alvo: '2026-11-05' }
    expect(conferirPrevisao(v, [{ data: '2026-11-05', e: 3 }], '2026-11-06')).toBe('acertou')
    expect(conferirPrevisao(v, [{ data: '2026-11-03', e: 0 }], '2026-11-04')).toBe('errou')
    const t = taxaDeAcerto([{ tipo: 'a', resultado: 'acertou' }, { tipo: 'a', resultado: 'errou' }, { tipo: 'a', resultado: 'aguardando' }])
    expect(t.a).toMatchObject({ acertou: 1, errou: 1, conferidas: 2, taxa: 0.5, confianca: 'poucos dados' })
  })
})

describe('anomalias', () => {
  it('setor fora do normal e perdas acima do comum', () => {
    const aud = [2, 3, 2, 3, 2, 12].map((p, i) => ({ id: i, tipo: 'Presença', data: `2026-11-0${i + 1}`, analise: { porSetor: { BAZAR: { lidos: 100 - p, pendentes: p } } } }))
    expect(anomaliasDeSetor(aud)[0]).toMatchObject({ setor: 'BAZAR' })
    const baixas = [{ inicio: '2026-11-28', custo: 900 }, { inicio: '2026-11-20', custo: 100 }, { inicio: '2026-11-13', custo: 120 }, { inicio: '2026-11-06', custo: 80 }]
    expect(anomaliaDePerdas(baixas, '2026-11-30')).toMatchObject({ atual: 900 })
  })
})

describe('trânsito e recebimento', () => {
  const t = { codigo: '1', estoque: 0, unidade: 'PC', transito: 12, entradaTransito: '2026-11-25', locaisForaDaVenda: [
    { local: 'LJ - Loja', quantidade: 0, ultimaEntrada: '2026-11-20' },
    { local: 'TS - Transito', quantidade: 12, unidade: 'PC', ultimaEntrada: '2026-11-25' },
    { local: 'TR - Troca', quantidade: 3, unidade: '', ultimaEntrada: '2026-11-12' }
  ] }
  it('item recebido e parado no trânsito', () => {
    expect(etapaDoItem({ t })).toEqual({ etapa: 'transito', rotulo: 'Em trânsito (recebido)' })
    const d = diagnosticoDoItem({ t, hoje: '2026-11-27' })
    expect(d[0]).toMatchObject({ regra: 'parado-no-transito', gravidade: 3 })
    expect(d[0].detalhe).toContain('desde 25/11/2026 (2 dia(s))')
    expect(d.map(x => x.regra)).toContain('fora-da-venda')
  })
  it('linha do tempo mostra o recebimento e a entrada na loja', () => {
    const ev = linhaDoTempo({ produto: t, hoje: '2026-11-27' })
    expect(ev.map(e => e.titulo)).toEqual(['Recebido (entrou no trânsito)', 'Entrada na loja', 'Entrou em Troca'])
  })
})

describe('vence antes de vender com lote conhecido', () => {
  it('usa só a quantidade da validade, não o estoque inteiro', () => {
    const validades = [{ _codigo: '1', _validadeISO: '2026-11-29', _estoque: 175, _estoqueProduto: 17663, _qtdLoteConhecida: true }]
    const r = previsaoVenceAntes({ validades, vendas: new Map([['1', 145]]), estoques: new Map([['1', { estoque: 17663, unidade: '' }]]), hoje: '2026-11-27' })
    expect(r).toEqual([]) // 175 un. vendendo 145/dia acabam antes de 2 dias
  })
})

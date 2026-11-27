import { describe, expect, it } from 'vitest'
import { agruparProblemas, estoqueParado, indexarEstoque, reincidencias, semEstoqueNoSistema, reincidenciasDoRub } from './problemasEstoque'

// Item já normalizado como sai do processamento da Presença.
const item = (codigo, { local = 'G01A', lido = false, estoque = 10, dsv = 5, naoPertence = false, custo = '2,00' } = {}) => ({
  'Código': codigo, Produto: `P${codigo}`, Local: `${local} - ${local}`, 'Classe de Produto Raiz': '35 - MERCEARIA', Fornecedor: 'F1',
  'Dias sem venda': dsv, 'Custo Ruptura': custo,
  _temPresenca: lido, _estoque: estoque, _temEstoqueSituacao: estoque > 0, _lidoNaoPertence: naoPertence
})
const aud = (id, data, tipo, dados) => ({ id, data, tipo, dados })

describe('estoque: reincidências', () => {
  const auditorias = [
    aud(1, '2026-10-06', 'Presença', [item('A', { lido: true }), item('B'), item('C', { lido: true }), item('D', { lido: true })]),
    aud(2, '2026-10-13', 'Presença', [item('A'), item('B'), item('C', { lido: true }), item('D')]),
    aud(3, '2026-10-14', 'Ruptura', [item('A'), item('B'), item('D'), item('D', { local: 'G09B', naoPertence: true })]),
    aud(4, '2026-10-20', 'Presença', [item('A'), item('B', { dsv: 60 }), item('C'), item('D'), item('D', { local: 'G09B', naoPertence: true })]),
    aud(5, '2026-10-21', 'Etiqueta', [item('C')])
  ]
  const indice = indexarEstoque(auditorias)

  it('conta só Presença e Ruptura e acha os itens com 14+ dias sem leitura', () => {
    const linhas = reincidencias(indice)
    expect(linhas.map(l => l.codigo).sort()).toEqual(['A', 'B', 'D'])
    const a = linhas.find(l => l.codigo === 'A')
    expect(a).toMatchObject({ dias: 14, desde: '2026-10-06', auditoriasSemLeitura: 3, nuncaLido: false })
    // Valor do estoque não achado na última auditoria (não soma as semanas).
    expect(a.valorEmFalta).toBe(2)
  })

  it('valor em falta é o da última auditoria e zera quando o item é lido', () => {
    const indice2 = indexarEstoque([
      aud(1, '2026-10-06', 'Presença', [item('X')]),
      aud(2, '2026-10-13', 'Presença', [item('X', { lido: true }), item('Y', { lido: true })]),
      aud(3, '2026-10-14', 'Ruptura', [item('Y')]),
      aud(4, '2026-10-20', 'Presença', [item('X'), item('Y')]),
      aud(5, '2026-10-27', 'Presença', [item('X', { custo: '7,50' }), item('Y', { lido: true })])
    ])
    expect(indice2.itens.get('X').valorEmFalta).toBe(7.5)
    expect(indice2.itens.get('Y').valorEmFalta).toBe(0)
  })

  it('nunca lido e sem venda vira provável estoque inexistente; lido em outro local aponta o local', () => {
    const linhas = reincidencias(indice)
    expect(linhas.find(l => l.codigo === 'B')).toMatchObject({ nuncaLido: true, dias: 14 })
    expect(linhas.find(l => l.codigo === 'B').diagnostico).toMatch(/estoque que não existe/)
    expect(linhas.find(l => l.codigo === 'D')).toMatchObject({ achadoEm: 'G09B' })
  })

  it('respeita o limiar e ignora quem saiu do ciclo atual', () => {
    expect(reincidencias(indice, { limiar: 21 })).toEqual([])
    const comSaida = indexarEstoque([...auditorias, aud(6, '2026-10-27', 'Presença', [item('B')])])
    expect(reincidencias(comSaida).map(l => l.codigo)).toEqual(['B'])
  })
})

describe('estoque: sem estoque no sistema e parado', () => {
  const auditorias = [
    aud(1, '2026-10-06', 'Presença', [item('Z', { lido: true, estoque: 0 }), item('P', { lido: true, dsv: 40, estoque: 80 })]),
    aud(2, '2026-10-13', 'Presença', [item('Z', { lido: true, estoque: 0 }), item('P', { lido: true, dsv: 47, estoque: 80 }), item('Q', { lido: true, dsv: 10 })])
  ]
  const indice = indexarEstoque(auditorias)

  it('lido com estoque zerado conta as auditorias seguidas', () => {
    expect(semEstoqueNoSistema(indice)).toEqual([expect.objectContaining({ codigo: 'Z', vezes: 2, desde: '2026-10-06' })])
  })

  it('parado cruza com a validade', () => {
    const [p] = estoqueParado(indice, [{ _codigo: 'P', _validadeISO: '2026-10-20', _diasParaVencer: 7 }])
    expect(p).toMatchObject({ codigo: 'P', dias: 47, venceEm: 7 })
    expect(p.diagnostico).toMatch(/Vence em 7/)
    expect(estoqueParado(indice, [], { limiar: 60 })).toEqual([])
  })
})

describe('estoque: agrupamento', () => {
  it('agrupa problemas por local', () => {
    const grupos = agruparProblemas({
      reincidentes: [{ local: 'G01A', valorEmFalta: 5 }, { local: 'G01A', valorEmFalta: 1 }],
      semEstoque: [{ local: 'G02B' }],
      naoVinculados: [{ sugestao: { local: 'G02B' } }],
      suspeitos: [{ vinculadoEm: 'G01A' }]
    }, 'local')
    expect(grupos[0]).toMatchObject({ chave: 'G01A', reincidentes: 2, suspeitos: 1, total: 3, custo: 6 })
    expect(grupos[1]).toMatchObject({ chave: 'G02B', semEstoque: 1, naoVinculados: 1 })
  })
})

describe('lista de conferência', () => {
  it('junta os problemas do mesmo item e ordena os locais como corredores', async () => {
    const { listaConferencia } = await import('./problemasEstoque')
    const grupos = listaConferencia({
      reincidentes: [{ codigo: '1', produto: 'A', local: 'G10A', estoque: 5, diagnostico: 'Procurar no depósito' }],
      parados: [{ codigo: '1', produto: 'A', local: 'G10A', estoque: 5, diagnostico: 'Rebaixar' }, { codigo: '2', produto: 'B', local: 'G2A', estoque: 1 }],
      naoVinculados: [{ codigo: '3', produto: 'C', sugestao: { local: 'G2A' } }, { codigo: '4', produto: 'D', sugestao: null }]
    }, 'local')
    expect(grupos.map(g => g.chave)).toEqual(['G2A', 'G10A', 'Sem local (não vinculado)'])
    expect(grupos[1].itens[0]).toMatchObject({ codigo: '1', problemas: ['Reincidência', 'Estoque parado'], oQueFazer: ['Procurar no depósito', 'Rebaixar'] })
    expect(grupos[0].itens.map(i => i.codigo)).toEqual(['2', '3'])
    expect(listaConferencia({ parados: [{ codigo: '2', local: 'G2A' }], naoVinculados: [{ codigo: '3', sugestao: { local: 'G2A' } }] }, 'local', { tipos: ['naoVinculado'] })[0].itens).toHaveLength(1)
  })
})

describe('sem local é só não vinculado', () => {
  it('nunca lido sem local conhecido vai para "Local não identificado"', async () => {
    const { agruparProblemas, listaConferencia, LOCAL_NAO_IDENTIFICADO, SEM_LOCAL } = await import('./problemasEstoque')
    const listas = {
      nuncaLidos: [{ codigo: '1', produto: 'A', local: '' }, { codigo: '2', produto: 'B', local: 'G05A' }],
      naoVinculados: [{ codigo: '3', produto: 'C', sugestao: null }]
    }
    const grupos = agruparProblemas(listas, 'local')
    expect(grupos.find(g => g.chave === LOCAL_NAO_IDENTIFICADO)).toMatchObject({ nuncaLidos: 1, naoVinculados: 0 })
    expect(grupos.find(g => g.chave === SEM_LOCAL)).toMatchObject({ nuncaLidos: 0, naoVinculados: 1 })
    expect(listaConferencia(listas, 'local').map(g => g.chave)).toEqual(['G05A', LOCAL_NAO_IDENTIFICADO, SEM_LOCAL])
  })
  it('nunca lido usa o local da planilha de validades', async () => {
    const { nuncaLidosNaPlanilha } = await import('./estoqueTotal')
    const { localPorValidade } = await import('./problemasEstoque')
    const total = new Map([['9', { codigo: '9', produto: 'X', setor: 'MERCEARIA', estoque: 4, diasSemVenda: 3, ultimaCompra: '2026-01-01' }]])
    const indice = { auditorias: 1, itens: new Map(), inicioCiclo: '2026-10-01' }
    const locais = localPorValidade([{ _codigo: '9', _local: 'G07B - G07B; G08A' }])
    const [linha] = nuncaLidosNaPlanilha({ total, indice, locais })
    expect(linha).toMatchObject({ local: 'G07B', localOrigem: 'validades' })
  })
})

describe('local de quem não aparece nas auditorias', () => {
  it('usa o vínculo do RUB (preferindo o local de pega) antes da planilha de validades', async () => {
    const { locaisConhecidos, localPorVinculoRub } = await import('./problemasEstoque')
    const vinculos = [
      { CODIGO: '10', LOCAL: 'DEP01', PEGA: '0' },
      { CODIGO: '10', LOCAL: 'G05A', PEGA: '1' },
      { CODIGO: '20', LOCAL: 'RS01', PEGA: '0' }
    ]
    expect([...localPorVinculoRub(vinculos)]).toEqual([['10', 'G05A'], ['20', 'RS01']])
    const vencimentos = [{ _codigo: '10', _local: 'G09B' }, { _codigo: '30', _local: 'G01A; G01B' }]
    const locais = locaisConhecidos({ vinculosRub: vinculos, vencimentos })
    expect(locais.get('10')).toEqual({ local: 'G05A', origem: 'rub' })
    expect(locais.get('30')).toEqual({ local: 'G01A', origem: 'validades' })
    expect(locais.get('40')).toBeUndefined()
  })
})

describe('reincidências do RUB', () => {
  const linhas = [
    { CODIGO: '1001', NOME: 'PNEU ARO 15', PRODUTO: '1001: PNEU ARO 15', U0_ID_PRODUTO: '36', ESTOQUE_DISPONIVEL: '1', CLASSE_PRODUTO: '5.4.1.1 - CARRO', CLASSE_RAIZ: '5 - BAZAR', ULTIMA_DATA: '2026-11-25', DIAS_SEM_VENDA: '757', ULTIMA_COMPRA: '2023-09-29 18:05:38' },
    { CODIGO: '2', NOME: 'ARROZ', U0_ID_PRODUTO: '2', ESTOQUE_DISPONIVEL: '5', CLASSE_RAIZ: '1 - MERCEARIA', ULTIMA_DATA: '2026-11-25', DIAS_SEM_VENDA: '1' },
    { CODIGO: '3', NOME: 'FEIJAO', U0_ID_PRODUTO: '4', ESTOQUE_DISPONIVEL: '8', CLASSE_RAIZ: '1 - MERCEARIA', ULTIMA_DATA: '2026-11-25', DIAS_SEM_VENDA: '2' }
  ]
  it('usa o corte do RUB (mais de 2) e a contagem dele', () => {
    const r = reincidenciasDoRub(linhas)
    expect(r.map(l => l.codigo).sort()).toEqual(['1001', '3'])
    expect(r.find(l => l.codigo === '1001')).toMatchObject({ tipo: 'reincidencia', origem: 'RUB', vezes: 36, setor: 'BAZAR', estoque: 1, diasSemVenda: 757 })
    expect(r.find(l => l.codigo === '3').diagnostico).toMatch(/Vende/)
  })
  it('o corte pode subir', () => {
    expect(reincidenciasDoRub(linhas, { minimo: 9 }).map(l => l.codigo)).toEqual(['1001'])
  })
})

import { describe, expect, it } from 'vitest'
import { ciclosDosLotes, foraDaOrdem, fotoDasValidades, inicioDaSemana, resumoDasValidades } from './historicoValidades'

// Item da foto: código, validade, quantidade, lote conhecido
const i = (c, v, q, k = 1) => ({ c, v, q, e: q, k, u: 'UN', s: '', st: 'MERCEARIA', f: 'FORN A', p: `Produto ${c}` })
const foto = (data, itens) => ({ id: data, data, itens })

describe('foto das validades', () => {
  it('uma linha por código e validade, com a quantidade do lote', () => {
    const f = fotoDasValidades([
      { _codigo: ' 10 ', _validadeISO: '2026-12-05', _estoque: 12, _estoqueProduto: 40, _qtdLoteConhecida: true, _setor: 'PADARIA', _produto: 'Pão' },
      { _codigo: '10', _validadeISO: '2026-12-05', _estoque: 12, _estoqueProduto: 40, _qtdLoteConhecida: true, _local: 'outro' },
      { _codigo: '11', _validadeISO: '' }
    ], '2026-11-30')
    expect(f).toMatchObject({ id: '2026-11-30', total: 1 })
    expect(f.itens[0]).toMatchObject({ c: '10', v: '2026-12-05', q: 12, e: 40, k: 1, st: 'PADARIA', p: 'Pão' })
  })
})

describe('ciclo dos lotes', () => {
  const fotos = [
    foto('2026-11-01', [i('A', '2026-11-03', 10), i('B', '2026-11-04', 8), i('C', '2026-11-20', 5)]),
    foto('2026-11-02', [i('A', '2026-11-03', 6), i('B', '2026-11-04', 8), i('C', '2026-11-20', 5)]),
    foto('2026-11-03', [i('B', '2026-11-04', 8), i('C', '2026-11-20', 4)]),
    foto('2026-11-04', [i('B', '2026-11-04', 7), i('C', '2026-11-20', 4)]),
    foto('2026-11-06', [i('B', '2026-11-04', 7), i('C', '2026-11-20', 3)])
  ]
  const ciclos = ciclosDosLotes(fotos, { custos: new Map([['B', 2.5]]) })
  const de = c => ciclos.find(x => x.codigo === c)

  it('lote que acabou antes de vencer', () => {
    expect(de('A')).toMatchObject({ destino: 'saiuAntes', saiuEm: '2026-11-03', sobra: 0, aproveitado: 10 })
  })
  it('lote que venceu com sobra e continua na lista (retirada pendente)', () => {
    expect(de('B')).toMatchObject({ destino: 'venceu', sobra: 7, valorSobra: 17.5, retiradaPendente: true, diasVencido: 2 })
  })
  it('lote ainda na validade', () => {
    expect(de('C')).toMatchObject({ destino: 'ativo', qtdUltima: 3, aproveitado: null })
  })
  it('resumo: aproveitamento, perda e retiradas', () => {
    const r = resumoDasValidades(ciclos)
    expect(r).toMatchObject({ fechados: 2, venceram: 1, sairamAntes: 1, taxaAproveitamento: 0.5, valorPerdido: 17.5 })
    expect(r.retiradasPendentes.map(c => c.codigo)).toEqual(['B'])
    expect(r.porSetor[0]).toMatchObject({ nome: 'MERCEARIA', lotes: 2, venceram: 1 })
    expect(r.porSemana).toEqual([{ semana: '2026-11-02', lotes: 1, valor: 17.5 }])
  })
  it('sumiu com dias sem foto em volta da validade: incerto, fora do resumo', () => {
    const c = ciclosDosLotes([foto('2026-11-01', [i('D', '2026-11-05', 3)]), foto('2026-11-08', [])])
    expect(c[0]).toMatchObject({ destino: 'saiuAntes', incerto: true })
    expect(resumoDasValidades(c)).toMatchObject({ fechados: 0, incertos: 1 })
  })
  it('produto que vence de novo', () => {
    const c = ciclosDosLotes([
      foto('2026-11-01', [i('E', '2026-11-02', 4)]), foto('2026-11-02', [i('E', '2026-11-02', 4), i('E', '2026-11-03', 2)]),
      foto('2026-11-03', [i('E', '2026-11-03', 1)])
    ])
    expect(resumoDasValidades(c).recorrentes).toEqual([expect.objectContaining({ codigo: 'E', vezes: 2, sobra: 5 })])
  })
})

describe('ordem de saída dos lotes', () => {
  it('lote que vence depois baixou e o que vence antes ficou parado', () => {
    const fotos = [
      foto('2026-11-01', [i('F', '2026-11-10', 6), i('F', '2026-11-20', 10)]),
      foto('2026-11-02', [i('F', '2026-11-10', 6), i('F', '2026-11-20', 7)]),
      foto('2026-11-03', [i('F', '2026-11-10', 4), i('F', '2026-11-20', 7)])
    ]
    expect(foraDaOrdem(fotos)).toEqual([expect.objectContaining({ codigo: 'F', vezes: 1, ultima: '2026-11-02' })])
  })
  it('sem a quantidade dos lotes não conclui nada', () => {
    const fotos = [foto('2026-11-01', [i('G', '2026-11-10', 6, 0), i('G', '2026-11-20', 10, 0)]), foto('2026-11-02', [i('G', '2026-11-10', 6, 0), i('G', '2026-11-20', 7, 0)])]
    expect(foraDaOrdem(fotos)).toEqual([])
  })
})

it('semana começa na segunda', () => {
  expect(inicioDaSemana('2026-11-29')).toBe('2026-11-23') // domingo
  expect(inicioDaSemana('2026-11-30')).toBe('2026-11-30') // segunda
})

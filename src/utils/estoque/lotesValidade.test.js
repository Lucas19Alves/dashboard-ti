import { describe, expect, it } from 'vitest'
import { aplicarLotes } from './lotesValidade'
import { lotesDeValidade, quantidadeRub } from '../../rub/extras'

describe('validade por lote', () => {
  const linhasRub = [
    { CODIGO: '1001', DATA_VALIDADE: '2026-11-29', QTD_VALIDADE: '175', LOCAL: 'LJ - Loja' },
    { CODIGO: '1001', DATA_VALIDADE: '2026-12-07', QTD_VALIDADE: '993', LOCAL: 'LJ - Loja' },
    { CODIGO: '1001', DATA_VALIDADE: null, QTD_VALIDADE: '526', DATA_ENTRADA: '2026-06-05' },
    { CODIGO: '2002', DATA_VALIDADE: '2026-11-30', QTD_VALIDADE: '151,018 KG' }
  ]
  it('lê os lotes do RUB (sem os que não têm validade)', () => {
    const m = lotesDeValidade(linhasRub)
    expect(m.get('1001').map(l => [l.validade, l.quantidade])).toEqual([['2026-11-29', 175], ['2026-12-07', 993]])
    expect(m.get('2002')[0]).toMatchObject({ quantidade: 151.018, unidade: 'KG' })
    expect(quantidadeRub('151,018 KG')).toEqual({ valor: 151.018, unidade: 'KG' })
  })
  it('cada linha de validade fica com a quantidade do seu lote', () => {
    const itens = [
      { _codigo: '1001', _validadeISO: '2026-11-29', _estoque: 17663 },
      { _codigo: '1001', _validadeISO: '2026-12-08', _estoque: 17663 },
      { _codigo: '3003', _validadeISO: '2026-12-01', _estoque: 40 }
    ]
    const r = aplicarLotes(itens, lotesDeValidade(linhasRub))
    expect(r[0]).toMatchObject({ _estoque: 175, _estoqueProduto: 17663, _qtdLoteConhecida: true })
    expect(r[1]).toMatchObject({ _estoque: 17663, _qtdLoteConhecida: false })
    expect(r[2]).toEqual(itens[2])
  })
})

import { describe, expect, it } from 'vitest'
import { completarProduto, diasSemVendaAtual, unificarProdutos } from './produtos'

const HOJE = '2026-11-27'

describe('dias sem venda', () => {
  it('calcula pela última venda quando o número não veio', () => {
    expect(diasSemVendaAtual({ ultimaVenda: '2026-11-16', diasSemVenda: null }, HOJE)).toBe(11)
    expect(completarProduto({ codigo: '1', ultimaVenda: '2026-10-25' }, { hoje: HOJE }).diasSemVenda).toBe(33)
  })
  it('sem última venda, envelhece o número da fonte pelos dias desde a coleta', () => {
    expect(diasSemVendaAtual({ diasSemVenda: 30, em: '2026-11-20T10:00:00Z' }, HOJE)).toBe(37)
    expect(diasSemVendaAtual({}, HOJE)).toBe(null)
  })
})

describe('base única de produtos', () => {
  const total = { nome: 'estoqueTotal', em: '2026-11-26T08:00:00Z', itens: [
    { codigo: '1', produto: 'ARROZ', estoque: 10, unidade: '', setor: 'MERCEARIA', fornecedor: 'Não informado', diasSemVenda: 5, ultimaVenda: '2026-11-21', ultimaCompra: '2026-11-01' },
    { codigo: '2', produto: 'FEIJAO', estoque: 3, unidade: '', setor: 'MERCEARIA', diasSemVenda: null, ultimaVenda: '', ultimaCompra: '' }
  ] }
  const rub = { nome: 'negativo', em: '2026-11-27T09:00:00Z', itens: [
    { codigo: '1', produto: 'ARROZ', estoque: -2, unidade: '', setor: 'Não especificado', fornecedor: 'CAMIL', diasSemVenda: null, ultimaVenda: '2026-11-26', ultimaCompra: '' },
    { codigo: '9', produto: 'FORA DA BASE', estoque: -1 }
  ] }
  it('fica com o dado mais recente de cada campo', () => {
    const m = unificarProdutos([rub, total], { hoje: HOJE })
    const a = m.get('1')
    expect(a.estoque).toBe(-2) // coleta mais nova
    expect(a.setor).toBe('MERCEARIA') // a mais nova não tinha setor
    expect(a.fornecedor).toBe('CAMIL')
    expect(a.ultimaVenda).toBe('2026-11-26')
    expect(a.ultimaCompra).toBe('2026-11-01')
    expect(a.diasSemVenda).toBe(1)
    expect(a.fontes).toEqual(['estoqueTotal', 'negativo'])
    expect(m.get('2').diasSemVenda).toBe(null)
  })
  it('com base, só os códigos da base entram', () => {
    const m = unificarProdutos([total, rub], { base: 'estoqueTotal', hoje: HOJE })
    expect([...m.keys()]).toEqual(['1', '2'])
  })
})

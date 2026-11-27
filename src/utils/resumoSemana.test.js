import { describe, expect, it } from 'vitest'
import { auditoriasDaSemana, comparar, perdasDaSemana, periodosDaSemana } from './resumoSemana'

const aud = (data, tipo, pendentes, sku = 100) => ({ data, tipo, sku, analise: { itensPendentes: pendentes } })

describe('resumo da semana', () => {
  it('separa os últimos 7 dias dos 7 anteriores', () => {
    expect(periodosDaSemana('2026-11-27')).toEqual({ atual: { de: '2026-11-21', ate: '2026-11-27' }, anterior: { de: '2026-11-14', ate: '2026-11-20' } })
  })
  it('compara auditorias por tipo', () => {
    const r = auditoriasDaSemana([aud('2026-11-25', 'Presença', 2), aud('2026-11-22', 'Presença', 4), aud('2026-11-18', 'Presença', 5), aud('2026-11-01', 'Etiqueta', 1)], '2026-11-27', 3)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ tipo: 'Presença', atual: { quantidade: 2, media: 3, naMeta: 1 }, anterior: { quantidade: 1, media: 5 }, variacao: -2 })
  })
  it('soma perdas e motivos', () => {
    const r = perdasDaSemana([
      { inicio: '2026-11-26', custo: 100, motivo: 'Vencido' }, { inicio: '2026-11-24', custo: 50, motivo: 'Quebra' },
      { inicio: '2026-11-23', custo: 30, motivo: 'Vencido' }, { inicio: '2026-11-15', custo: 90, motivo: 'Vencido' }
    ], '2026-11-27')
    expect(r.atual).toEqual({ baixas: 3, custo: 180 })
    expect(r.anterior).toEqual({ baixas: 1, custo: 90 })
    expect(r.motivos[0]).toEqual({ motivo: 'Vencido', baixas: 2, custo: 130 })
  })
  it('descreve a variação', () => {
    expect(comparar(180, 90)).toBe('subiu 100%')
    expect(comparar(3, 5, { pontos: true })).toBe('caiu 2 p.p.')
    expect(comparar(null, 5)).toBe('sem semana anterior para comparar')
  })
})

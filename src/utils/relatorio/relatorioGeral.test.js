import { describe, expect, it } from 'vitest'
import { cardsPorTipo, nomeSetor, resumoPorAssunto } from './relatorioGeral'

// O formato de moeda usa espaço sem quebra depois do R$; aqui vira espaço comum.
const valores = card => Object.fromEntries(card.linhas.map(l => [l.rotulo, l.valor.replace(/\s/g, ' ')]))

describe('nomeSetor', () => {
  it('tira o código do setor', () => {
    expect(nomeSetor('01 - MERCEARIA')).toBe('MERCEARIA')
    expect(nomeSetor('')).toBe('Sem setor')
  })
})

describe('resumoPorAssunto', () => {
  it('sempre os três cards, na mesma ordem e com as mesmas linhas', () => {
    const vazio = resumoPorAssunto()
    expect(vazio.map(c => c.assunto)).toEqual(['Auditorias', 'Validades', 'Estoque'])
    expect(vazio.every(c => c.linhas.length === 5 && c.linhas.every(l => l.valor === '—'))).toBe(true)
  })

  it('só os números, sem recomendação', () => {
    const [a, v, e] = resumoPorAssunto({
      auditorias: { total: 12, mediaPendente: 4.25, taxaMeta: 50, itensAuditados: 3200, setores: 10, setoresAcima: 3, meta: 3 },
      validades: { ate3: 7, venceAntes: { n: 5, valor: 2100 }, vencidos: { n: 2, valor: 0 }, aproveitamento: 0.92, valorVencido: 350 },
      estoque: { faltaGondola: { n: 26, valor: 20808 }, transito: { n: 6, valor: 592 }, negativo: 14, reincidentes: 40, perdas30: null }
    })
    expect(valores(a)).toEqual({ 'Auditorias no período': '12', '% pendente médio': '4,3% (meta 3%)', 'Fechadas na meta': '50%', 'Itens auditados': '3.200', 'Setores acima da meta': '3 de 10' })
    expect(valores(v)['Vão vencer antes de vender']).toBe('5 · R$ 2.100')
    expect(valores(v)['Vencidos ainda na lista']).toBe('2')
    expect(valores(v)['Lotes que saíram antes de vencer']).toBe('92%')
    expect(valores(e)['Falta na gôndola com estoque']).toBe('26 · R$ 20.808')
    expect(valores(e)['Perdas em 30 dias']).toBe('—')
  })
})

describe('cardsPorTipo', () => {
  it('um card por tipo; tipo sem auditorias mostra "—"', () => {
    const cards = cardsPorTipo(new Map([['Presença', { total: 4, abertas: 1, fechadas: 3, dentroMeta: 2, mediaPendente: 2.5, ultima: { data: '2026-11-30', pendente: 1.75 }, setores: 12, setoresAcima: 2 }]]))
    expect(cards.map(c => c.assunto)).toEqual(['Etiqueta', 'Presença', 'Ruptura'])
    expect(valores(cards[1])).toEqual({ Auditorias: '4 (1 aberta)', '% pendente médio': '2,5%', 'Fechadas na meta': '2 de 3', 'Última': '30/11/2026 · 1,8%', 'Setores acima da meta': '2 de 12' })
    expect(cards[0].linhas.every(l => l.valor === '—')).toBe(true)
  })
})

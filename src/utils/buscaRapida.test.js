import { describe, it, expect } from 'vitest'
import { interpretarBusca, dataCorresponde, auditoriasCandidatas, localCorresponde, removerToken } from './buscaRapida'

const HOJE = '2026-11-16' // segunda-feira

describe('busca rápida: interpretação', () => {
  it('local + data: "pl02 12/05"', () => {
    const b = interpretarBusca('pl02 12/05', HOJE)
    expect(b.locais).toEqual(['PL02'])
    expect(b.datas).toEqual([{ dia: 12, mes: 5, ano: null }])
    expect(b.livre).toEqual([])
    expect(b.temConteudo).toBe(true)
    expect(b.filtros.map(f => f.rotulo)).toEqual(['PL02', '12/05'])
  })

  it('datas com ano, traço, ponto e ISO', () => {
    expect(interpretarBusca('12/5/26', HOJE).datas).toEqual([{ dia: 12, mes: 5, ano: 2026 }])
    expect(interpretarBusca('12-05-2026', HOJE).datas).toEqual([{ dia: 12, mes: 5, ano: 2026 }])
    expect(interpretarBusca('12.05', HOJE).datas).toEqual([{ dia: 12, mes: 5, ano: null }])
    expect(interpretarBusca('2026-05-12', HOJE).datas).toEqual([{ dia: 12, mes: 5, ano: 2026 }])
    expect(interpretarBusca('32/05', HOJE).datas).toEqual([])
  })

  it('hoje, ontem e dia da semana', () => {
    expect(interpretarBusca('ontem', HOJE).datas).toEqual([{ dia: 15, mes: 11, ano: 2026 }])
    expect(interpretarBusca('hoje', HOJE).datas).toEqual([{ dia: 16, mes: 11, ano: 2026 }])
    expect(interpretarBusca('sexta', HOJE).datas).toEqual([{ dia: 13, mes: 11, ano: 2026 }])
    expect(interpretarBusca('segunda', HOJE).datas).toEqual([{ dia: 16, mes: 11, ano: 2026 }])
    expect(interpretarBusca('terça', HOJE).datas).toEqual([{ dia: 10, mes: 11, ano: 2026 }])
  })

  it('tipo por começo da palavra, sem acento; situação', () => {
    expect(interpretarBusca('presença', HOJE).tipos).toEqual(['Presença'])
    expect(interpretarBusca('rup ontem', HOJE).tipos).toEqual(['Ruptura'])
    expect(interpretarBusca('pr', HOJE).tipos).toEqual([])
    expect(interpretarBusca('fechadas', HOJE).status).toBe('fechada')
  })

  it('código do item e texto livre', () => {
    const b = interpretarBusca('1183924', HOJE)
    expect(b.codigos).toEqual(['1183924'])
    const n = interpretarBusca('choc lacta g08d', HOJE)
    expect(n.livre).toEqual(['choc', 'lacta'])
    expect(n.locais).toEqual(['G08D'])
    expect(interpretarBusca('ab', HOJE).temConteudo).toBe(false)
  })
})

describe('busca rápida: filtros', () => {
  it('data sem ano vale para qualquer ano', () => {
    expect(dataCorresponde([{ dia: 12, mes: 5, ano: null }], '2025-05-12')).toBe(true)
    expect(dataCorresponde([{ dia: 12, mes: 5, ano: 2026 }], '2025-05-12')).toBe(false)
    expect(dataCorresponde([], '2025-05-12')).toBe(true)
  })

  it('candidatas: filtro de data e tipo, mais recentes primeiro, com limite', () => {
    const auds = [
      { id: 1, data: '2026-05-12', tipo: 'Presença' },
      { id: 2, data: '2026-05-12', tipo: 'Ruptura' },
      { id: 3, data: '2026-05-13', tipo: 'Presença' },
      { id: 4, data: '2025-05-12', tipo: 'Presença' }
    ]
    expect(auditoriasCandidatas(auds, interpretarBusca('12/05', HOJE)).map(a => a.id)).toEqual([2, 1, 4])
    expect(auditoriasCandidatas(auds, interpretarBusca('12/05 pres', HOJE)).map(a => a.id)).toEqual([1, 4])
    expect(auditoriasCandidatas(auds, interpretarBusca('pl02', HOJE), 2).map(a => a.id)).toEqual([3, 2])
  })

  it('local exato ou pelo começo', () => {
    expect(localCorresponde('PL02', 'PL02')).toBe(true)
    expect(localCorresponde('G08', 'G08D')).toBe(true)
    expect(localCorresponde('PL02', 'PL01')).toBe(false)
    expect(localCorresponde('PL02', '')).toBe(false)
  })

  it('remover o termo de um chip', () => {
    expect(removerToken('pl02 12/05 choc', '12/05')).toBe('pl02 choc ')
    expect(removerToken('pl02', 'pl02')).toBe('')
  })
})

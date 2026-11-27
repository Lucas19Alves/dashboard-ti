import { describe, expect, it } from 'vitest'
import { contarPorNivel, nivelDoSinal, pontosDeAtencao, recorrenciaDeUsuarios } from './atencaoAuditoria'

// Item de auditoria: lido (presença) ou pendente, com ou sem estoque.
const item = (codigo, { lido = false, estoque = 5, local = 'G01A', usuario = 'ANA' } = {}) => ({
  'Código': codigo, 'Produto': `PRODUTO ${codigo}`, 'Local': local, 'Usuário': lido ? usuario : '',
  _temPresenca: lido, _temEstoqueSituacao: estoque > 0, _estoque: estoque
})
const auditoria = {
  id: 9, tipo: 'Presença', data: '2026-11-24',
  dados: [item('1'), item('2'), item('3', { lido: true }), item('4', { lido: true, estoque: 0 }), item('5')]
}

describe('pontos de atenção', () => {
  it('nível do sinal pela força do que foi visto', () => {
    expect(nivelDoSinal({ tipo: 'ritmo', quantidade: 90 })).toBe(4)
    expect(nivelDoSinal({ tipo: 'ritmo', quantidade: 40 })).toBe(2)
    expect(nivelDoSinal({ tipo: 'locais', titulo: 'Cinco locais em dois minutos', quantidade: 6 })).toBe(3)
    expect(nivelDoSinal({ tipo: 'estoque', quantidade: 3 })).toBe(1)
  })
  it('usuário sinalizado em auditorias anteriores sobe um nível', () => {
    const sinal = { tipo: 'concentracao', usuario: 'ANA', titulo: 'x', resumo: '', quantidade: 20, registros: [] }
    const sem = pontosDeAtencao({ auditoria: { ...auditoria, dados: [] }, sinais: [sinal] })
    const com = pontosDeAtencao({ auditoria: { ...auditoria, dados: [] }, sinais: [sinal], recorrencia: new Map([['ana', { vezes: 3, de: 11 }]]) })
    expect(sem[0].nivel).toBe(2)
    expect(com[0].nivel).toBe(3)
    expect(com[0].evidencias.at(-1)).toEqual({ rotulo: 'Em auditorias anteriores', valor: 'sinalizado em 3 de 11' })
  })
  it('cruza os pendentes com o RUB', () => {
    const produtos = new Map([
      ['1', { ultimaVenda: '2026-11-25', ultimaCompra: '2026-11-01' }], // vendeu depois: leitura falhou
      ['2', { ultimaVenda: '2026-11-26', ultimaCompra: '2026-11-25', foraDaVenda: 4, transito: 4 }], // comprou no meio: não conta
      ['5', { ultimaVenda: '2026-11-20', diasSemVenda: 70 }]
    ])
    const reincidenciasRub = new Map([['5', 12], ['1', 2]])
    const conferencia = { situacao: 'Diferente', rubPendentes: 3, rubBase: 5, rubPercentual: 60, painelPendentes: 2, painelBase: 5, encerradas: 2, locais: 2 }
    const p = pontosDeAtencao({ auditoria, produtos, reincidenciasRub, conferencia })
    const porId = Object.fromEntries(p.map(x => [x.id, x]))
    expect(porId['rub-pendente-vendeu'].itens.map(i => i.codigo)).toEqual(['1'])
    expect(porId['rub-fora-da-venda']).toMatchObject({ nivel: 1 })
    expect(porId['rub-reincidentes'].itens).toEqual([expect.objectContaining({ codigo: '5', vezes: 12, diasSemVenda: 70 })])
    expect(porId['rub-reincidentes'].nivel).toBeGreaterThanOrEqual(2)
    expect(porId['rub-diferente'].nivel).toBe(3)
    expect(porId['lidos-sem-estoque'].itens.map(i => i.codigo)).toEqual(['4'])
    expect(p[0].nivel).toBeGreaterThanOrEqual(p.at(-1).nivel)
    expect(contarPorNivel(p)[3]).toBe(1)
  })
  it('recorrência conta só as auditorias anteriores', () => {
    const historico = [
      { id: 1, data: '2026-11-03', usuarios: ['ANA', 'BIA'] },
      { id: 2, data: '2026-11-10', usuarios: ['ana'] },
      { id: 9, data: '2026-11-24', usuarios: ['ANA'] }
    ]
    const r = recorrenciaDeUsuarios(historico, 9)
    expect(r.get('ana')).toMatchObject({ vezes: 2, de: 2, ultima: '2026-11-10' })
    expect(r.get('bia').vezes).toBe(1)
  })
})

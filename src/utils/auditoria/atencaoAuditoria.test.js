import { describe, expect, it } from 'vitest'
import { colaboradoresAConferir, contarPorNivel, foraDoProprioPadrao, nivelDoSinal, pontosDeAtencao, recorrenciaDeUsuarios, sinaisDeColaboradores } from './atencaoAuditoria'

// Item de auditoria: lido (presença) por um usuário ou pendente (não lido, com estoque).
const lido = (codigo, usuario) => ({ 'Código': String(codigo), 'Produto': `P${codigo}`, 'Local': 'G01A', 'Usuário': usuario, _temPresenca: true, _temEstoqueSituacao: true, _estoque: 5 })
const pendente = codigo => ({ 'Código': String(codigo), 'Produto': `P${codigo}`, 'Local': 'G01A', 'Usuário': '', _temPresenca: false, _temEstoqueSituacao: true, _estoque: 5 })

// Equipe: ANA e BIA leem 100 itens comuns cada; CAIO lê 40, dos quais 20 são itens que vivem pendentes.
const comuns = (de, n, u) => Array.from({ length: n }, (_, k) => lido(de + k, u))
const atual = {
  id: 10, tipo: 'Presença', data: '2026-11-24',
  dados: [...comuns(1000, 100, 'ANA'), ...comuns(2000, 100, 'BIA'), ...comuns(3000, 20, 'CAIO'), ...Array.from({ length: 20 }, (_, k) => lido(9000 + k, 'CAIO'))]
}
const sempre = Array.from({ length: 20 }, (_, k) => pendente(9000 + k))
const anteriores = [{ id: 8, tipo: 'Presença', data: '2026-11-10', dados: sempre }, { id: 9, tipo: 'Presença', data: '2026-11-17', dados: sempre }]

describe('atenção por colaborador', () => {
  it('nível pela força do que foi visto', () => {
    expect(nivelDoSinal({ tipo: 'ritmo', quantidade: 90 })).toBe(4)
    expect(nivelDoSinal({ tipo: 'ritmo', quantidade: 40 })).toBe(2)
    expect(nivelDoSinal({ tipo: 'raros', razao: 7 })).toBe(4)
    expect(nivelDoSinal({ tipo: 'naoConfirmadas', razao: 3.2 })).toBe(3)
  })
  it('encontra quem acha o que a equipe não acha (pelas auditorias anteriores)', () => {
    const s = sinaisDeColaboradores({ auditoria: atual, anteriores })
    expect(s.map(x => [x.tipo, x.usuario])).toEqual([['raros', 'CAIO']])
    expect(s[0].quantidade).toBe(20)
    expect(s[0].taxas.colaborador).toBeCloseTo(0.5)
  })
  it('o mesmo pelo RUB, sem auditorias anteriores', () => {
    const rub = new Map(Array.from({ length: 20 }, (_, k) => [String(9000 + k), 12]))
    expect(sinaisDeColaboradores({ auditoria: atual, reincidenciasRub: rub }).map(x => x.usuario)).toEqual(['CAIO'])
  })
  it('leituras que a auditoria seguinte não confirma', () => {
    const seguinte = { id: 11, tipo: 'Presença', data: '2026-12-01', dados: [...comuns(3000, 20, 'X').map(i => pendente(i['Código']))] }
    const s = sinaisDeColaboradores({ auditoria: atual, seguinte })
    expect(s.map(x => [x.tipo, x.usuario])).toEqual([['naoConfirmadas', 'CAIO']])
  })
  it('só sinais de colaborador viram pontos; recorrência sobe o nível', () => {
    const sinais = [
      { tipo: 'concentracao', usuario: 'ANA', titulo: 'x', resumo: '', quantidade: 20, registros: [] },
      { tipo: 'data', usuario: '', titulo: 'Leituras fora da data', resumo: '', quantidade: 5, registros: [] },
      { tipo: 'estoque', usuario: '', titulo: 'Baixo estoque', resumo: '', quantidade: 5, registros: [] }
    ]
    const p = pontosDeAtencao({ sinais, recorrencia: new Map([['ana', { vezes: 3, de: 11 }]]) })
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ usuario: 'ANA', nivel: 3 })
    expect(contarPorNivel(p)[3]).toBe(1)
    expect(colaboradoresAConferir(p)[0]).toMatchObject({ usuario: 'ANA', nivel: 3, pontos: 1 })
  })
  it('fora do próprio padrão: compara com a mediana das auditorias anteriores', () => {
    const normal = r => new Map([['caio', { usuario: 'CAIO', leituras: 200, ritmo: r, taxaExcecoes: 0.05, taxaRaros: 0.02 }]])
    const historico = [normal(100), normal(110), normal(90)]
    const s = foraDoProprioPadrao(new Map([['caio', { usuario: 'CAIO', leituras: 300, ritmo: 260, taxaExcecoes: 0.06, taxaRaros: 0.02 }]]), historico)
    expect(s).toHaveLength(1)
    expect(s[0].desvios.map(d => d.medida)).toEqual(['Ritmo (leituras por hora)'])
    expect(s[0].resumo).toContain('260 (o normal dele é 100)')
    expect(nivelDoSinal(s[0])).toBe(2)
    // Com só 2 auditorias anteriores não há base.
    expect(foraDoProprioPadrao(new Map([['caio', { usuario: 'CAIO', leituras: 300, ritmo: 260, taxaExcecoes: 0.06, taxaRaros: 0.02 }]]), historico.slice(0, 2))).toEqual([])
  })
  it('o mesmo padrão em auditorias anteriores sobe um nível', () => {
    const sinal = { tipo: 'excecoes', usuario: 'BIA', titulo: 'x', resumo: '', quantidade: 20, registros: [] }
    const rec = new Map([['bia', { vezes: 2, de: 10, tipos: new Map([['excecoes', 2]]) }]])
    const [p] = pontosDeAtencao({ sinais: [sinal], recorrencia: rec })
    expect(p).toMatchObject({ nivel: 3, mesmoPadrao: 2 })
    expect(p.evidencias.at(-1)).toEqual({ rotulo: 'Mesmo padrão antes', valor: 'em 2 de 10 auditorias' })
  })
  it('recorrência conta só as auditorias anteriores', () => {
    const historico = [
      { id: 1, data: '2026-11-03', usuarios: ['ANA', 'BIA'] },
      { id: 2, data: '2026-11-10', usuarios: ['ana'] },
      { id: 9, data: '2026-11-24', usuarios: ['ANA'] }
    ]
    const r = recorrenciaDeUsuarios(historico, 9)
    expect(r.get('ana')).toMatchObject({ vezes: 2, de: 2, ultima: '2026-11-10' })
  })
})

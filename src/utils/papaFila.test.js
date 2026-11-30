import { describe, expect, it } from 'vitest'
import { cancelamentoAlto, cestaRub, resumoPapaFila, ultimoUso } from './papaFila'

const linha = (dataHora, situacao, usuario, total = '100.000000', itens = '5') => ({ ID_CESTA: dataHora, CODIGO: '77', DATA_HORA: dataHora, VIEW_COLUMN_SITUACAO: situacao, USUARIO: usuario, TIPO_CESTA: '2 - CUPOM IDENTIFICADO', TOTAL: total, TOTAL_ITENS: itens })

describe('papa-fila', () => {
  it('lê a linha do RUB', () => {
    expect(cestaRub(linha('2025-12-31 13:33:41.002', 'Finalizada', 'ANA', '114.890000', '4'))).toMatchObject({ data: '2025-12-31', hora: 13, situacao: 'Finalizada', tipo: 'CUPOM IDENTIFICADO', usuario: 'ANA', total: 114.89, itens: 4 })
    expect(cestaRub({ DATA_HORA: '2025-12-30 10:00:00', SITUACAO: '9', TOTAL: '0' }).situacao).toBe('Cancelada')
  })
  const cestas = [
    linha('2025-12-27 11:10:00', 'Finalizada', 'ANA', '200.000000', '10'),
    linha('2025-12-27 11:40:00', 'Finalizada', 'ANA', '100.000000', '6'),
    linha('2025-12-27 12:05:00', 'Cancelada', 'BIA'),
    linha('2025-12-26 15:00:00', 'Finalizada', 'BIA', '50.000000', '2'),
    linha('2024-01-05 09:00:00', 'Finalizada', 'ANA')
  ].map(cestaRub)
  it('resume o período', () => {
    const r = resumoPapaFila(cestas, { inicio: '2025-12-01', fim: '2025-12-31' })
    expect(r).toMatchObject({ cestas: 4, finalizadas: 3, canceladas: 1, taxaCancelamento: 0.25, itensTotal: 18, valorTotal: 350 })
    expect(r.itensPorCesta).toBe(6)
    expect(r.horaPico).toMatchObject({ hora: 11, cestas: 2 })
    expect(r.diaPico).toMatchObject({ rotulo: 'Sáb', cestas: 3 })
    expect(r.porDia).toEqual([{ dia: '2025-12-26', finalizadas: 1, canceladas: 0, outras: 0 }, { dia: '2025-12-27', finalizadas: 2, canceladas: 1, outras: 0 }])
    expect(r.colaboradores[0]).toMatchObject({ usuario: 'Ana', cestas: 2, valorPorCesta: 150 })
  })
  it('último uso e o período dele', () => {
    expect(ultimoUso(cestas)).toEqual({ ultima: '2025-12-27', primeira: '2024-01-05', periodo: { inicio: '2025-12-01', fim: '2025-12-27' } })
    expect(ultimoUso([])).toBe(null)
  })
  it('cancelamento muito acima da equipe', () => {
    const muitas = [
      ...Array.from({ length: 20 }, (_, k) => linha(`2025-12-10 10:${String(k).padStart(2, '0')}:00`, 'Finalizada', 'ANA')),
      ...Array.from({ length: 12 }, (_, k) => linha(`2025-12-11 10:${String(k).padStart(2, '0')}:00`, k < 7 ? 'Cancelada' : 'Finalizada', 'BIA'))
    ].map(cestaRub)
    expect(cancelamentoAlto(resumoPapaFila(muitas)).map(u => u.usuario)).toEqual(['Bia'])
  })

  it('junta a mesma pessoa com prefixos diferentes pela matrícula', () => {
    const cestas = [
      linha('2025-12-01 10:00:00', 'Finalizada', '5485398 (GISELE FERREIRA DE NORONHA)'),
      linha('2025-12-02 10:00:00', 'Finalizada', '0*5485398 (GISELE FERREIRA DE NORONHA)'),
      linha('2025-12-03 10:00:00', 'Cancelada', '1*5485398 (GISELE FERREIRA DE NORONHA)'),
      linha('2025-12-03 11:00:00', 'Finalizada', '0*5532027 (AMANDA FELIX DE SOUSA)')
    ].map(cestaRub)
    const r = resumoPapaFila(cestas)
    expect(r.colaboradores).toHaveLength(2)
    expect(r.colaboradores[0]).toMatchObject({ usuario: 'Gisele Ferreira de Noronha (5485398)', cestas: 3, finalizadas: 2, canceladas: 1 })
  })
})

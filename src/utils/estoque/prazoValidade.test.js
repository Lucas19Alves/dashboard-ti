import { describe, expect, it } from 'vitest'
import { classificarPrazo, totaisDePrazo } from './prazoValidade'

describe('prazo da validade como no RUB', () => {
  it('validade hoje já é vencida; em risco são os próximos 3 dias', () => {
    expect(classificarPrazo(-2)).toBe('vencidos')
    expect(classificarPrazo(0)).toBe('vencidos')
    expect(classificarPrazo(1)).toBe('ate3')
    expect(classificarPrazo(3)).toBe('ate3')
    expect(classificarPrazo(4)).toBe('futuro')
    expect(classificarPrazo(null)).toBe('desconhecido')
  })
  it('a situação do RUB manda', () => {
    expect(classificarPrazo(2, 'Em risco - Vencidos')).toBe('vencidos')
    expect(classificarPrazo(0, 'Em risco - A vencer')).toBe('ate3')
    expect(classificarPrazo(10, 'Em Risco – Vencidos')).toBe('vencidos')
  })
  it('totais como o quadro do RUB (o caso do print: 39 + 38 de hoje = 77 vencidas; 196 em risco)', () => {
    const itens = [
      ...Array.from({ length: 39 }, () => ({ _prazo: classificarPrazo(-1), _diasParaVencer: -1 })),
      ...Array.from({ length: 38 }, () => ({ _prazo: classificarPrazo(0), _diasParaVencer: 0 })),
      ...Array.from({ length: 196 }, (_, k) => ({ _prazo: classificarPrazo(1 + (k % 3)), _diasParaVencer: 1 + (k % 3) }))
    ]
    expect(totaisDePrazo(itens)).toMatchObject({ vencidos: 77, ate3: 196 })
  })
})

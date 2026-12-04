import { describe, expect, it } from 'vitest'
import { corpoDoFeedback, enderecoDoEnvio, podeMostrarFeedback, temResposta } from './feedback'

const DIA = 86400000
const agora = Date.UTC(2026, 11, 4)

describe('podeMostrarFeedback', () => {
  it('só depois de 3 dias de uso', () => {
    expect(podeMostrarFeedback({ agora, estado: { primeiroUso: agora - 2 * DIA }, sorteio: 0 })).toBe(false)
    expect(podeMostrarFeedback({ agora, estado: { primeiroUso: agora - 3 * DIA }, sorteio: 0 })).toBe(true)
    expect(podeMostrarFeedback({ agora, estado: {}, sorteio: 0 })).toBe(false)
  })

  it('espera 14 dias depois de mostrar e 45 depois de responder', () => {
    const primeiroUso = agora - 100 * DIA
    expect(podeMostrarFeedback({ agora, estado: { primeiroUso, ultimaVez: agora - 10 * DIA }, sorteio: 0 })).toBe(false)
    expect(podeMostrarFeedback({ agora, estado: { primeiroUso, ultimaVez: agora - 15 * DIA }, sorteio: 0 })).toBe(true)
    expect(podeMostrarFeedback({ agora, estado: { primeiroUso, ultimaVez: agora - 20 * DIA, respondidoEm: agora - 20 * DIA }, sorteio: 0 })).toBe(false)
    expect(podeMostrarFeedback({ agora, estado: { primeiroUso, respondidoEm: agora - 46 * DIA }, sorteio: 0 })).toBe(true)
  })

  it('aparece só às vezes', () => {
    const estado = { primeiroUso: agora - 10 * DIA }
    expect(podeMostrarFeedback({ agora, estado, sorteio: 0.49 })).toBe(true)
    expect(podeMostrarFeedback({ agora, estado, sorteio: 0.51 })).toBe(false)
  })
})

describe('envio', () => {
  it('precisa de ao menos uma resposta', () => {
    expect(temResposta({})).toBe(false)
    expect(temResposta({ nome: '  ' })).toBe(false)
    expect(temResposta({ utilidade: 4 })).toBe(true)
    expect(temResposta({ comentario: 'ok' })).toBe(true)
  })

  it('campos vazios saem como não informados', () => {
    const c = corpoDoFeedback({ utilidade: 5, pagina: '/estoque', agora: new Date(agora) })
    expect(c._subject).toBe('Feedback do Dashboard Loja · 5/5')
    expect(c.Nome).toBe('(não informado)')
    expect(c.Utilidade).toBe('5 de 5 (Muito útil)')
    expect(c['Comentário']).toBe('(sem comentário)')
    expect(c['Página']).toBe('/estoque')
  })

  it('endereço do FormSubmit só com destino', () => {
    expect(enderecoDoEnvio('')).toBe('')
    expect(enderecoDoEnvio('abc123')).toBe('https://formsubmit.co/ajax/abc123')
  })
})

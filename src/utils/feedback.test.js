import { afterAll, describe, expect, it } from 'vitest'
import { corpoDoFeedback, htmlDoFeedback, limparFeedback, podeMostrarFeedback, temResposta } from './feedback'

const fetchOriginal = globalThis.fetch
afterAll(() => { globalThis.fetch = fetchOriginal })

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
    expect(c.assunto).toBe('Feedback do Dashboard Loja · 5/5')
    expect(c.campos.Nome).toBe('(não informado)')
    expect(c.campos.Utilidade).toBe('5 de 5 (Muito útil)')
    expect(c.campos['Comentário']).toBe('(sem comentário)')
    expect(c.texto).toContain('Página: /estoque')
  })
})

describe('limparFeedback', () => {
  it('só os campos conhecidos, nota de 1 a 5 e textos com limite', () => {
    const c = limparFeedback({ nome: '  Ana ', utilidade: '9', comentario: 'x'.repeat(2000), extra: 'ignorar' })
    expect(c).toEqual({ nome: 'Ana', utilidade: null, comentario: 'x'.repeat(1500), pagina: '', loja: '' })
    expect(limparFeedback({ utilidade: 3 }).utilidade).toBe(3)
  })
})

describe('/api/feedback', () => {
  const resposta = () => {
    const r = { codigo: 0, corpo: null, headers: {} }
    r.status = (c) => { r.codigo = c; return r }
    r.json = (b) => { r.corpo = b; return r }
    r.setHeader = (k, v) => { r.headers[k] = v }
    return r
  }
  const pedido = body => ({ method: 'POST', body, headers: { host: 'painel.exemplo' } })
  const configurar = () => { process.env.RESEND_API_KEY = 're_teste'; process.env.FEEDBACK_DESTINO = 'destino@exemplo.com' }

  it('manda pelo Resend com a chave e o destino do servidor', async () => {
    configurar()
    const chamadas = []
    globalThis.fetch = async (url, op) => { chamadas.push({ url, op }); return new Response(JSON.stringify({ id: '1' }), { status: 200 }) }
    const { default: handler } = await import('../../api/feedback.js')
    const r = resposta()
    await handler(pedido({ utilidade: 5, comentario: 'bom' }), r)
    expect(r.codigo).toBe(200)
    expect(chamadas[0].url).toBe('https://api.resend.com/emails')
    expect(chamadas[0].op.headers.Authorization).toBe('Bearer re_teste')
    const corpo = JSON.parse(chamadas[0].op.body)
    expect(corpo.to).toEqual(['destino@exemplo.com'])
    expect(corpo.subject).toBe('Feedback do Dashboard Loja · 5/5')
    expect(corpo.text).toContain('Utilidade: 5 de 5 (Muito útil)')
    expect(corpo.html).toContain('5 de 5 · Muito útil')
  })

  it('recusa vazio, sem configuração e avisa quando o Resend falha', async () => {
    configurar()
    const { default: handler } = await import('../../api/feedback.js')
    const vazio = resposta()
    await handler(pedido({ nome: ' ' }), vazio)
    expect(vazio.codigo).toBe(400)
    globalThis.fetch = async () => new Response(JSON.stringify({ message: 'API key is invalid' }), { status: 401 })
    const falha = resposta()
    await handler(pedido({ utilidade: 2 }), falha)
    expect(falha.codigo).toBe(502)
    expect(falha.corpo.mensagem).toContain('invalid')
    delete process.env.RESEND_API_KEY
    const sem = resposta()
    await handler(pedido({ utilidade: 2 }), sem)
    expect(sem.codigo).toBe(503)
  })
})

describe('htmlDoFeedback', () => {
  it('escapa o que a pessoa escreveu e marca a nota', () => {
    const html = htmlDoFeedback({ nome: '<b>Ana</b>', utilidade: 4, comentario: 'Bom & rápido <script>', enviadoEm: '04/12/2026, 10:00:00' })
    expect(html).not.toContain('<script>')
    expect(html).toContain('Bom &amp; rápido &lt;script&gt;')
    expect(html).toContain('&lt;b&gt;Ana&lt;/b&gt;')
    expect(html).toContain('4 de 5 · Útil')
  })

  it('sem nota e sem comentário', () => {
    const html = htmlDoFeedback({ nome: 'Ana' })
    expect(html).toContain('Nota não informada')
    expect(html).toContain('Sem comentário')
  })
})

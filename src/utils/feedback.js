// Pedido de feedback (card pequeno embaixo, no centro): quando aparecer e o que enviar.
// O envio vai por e-mail pelo FormSubmit (formsubmit.co), sem conta nem chave: o destino (e-mail ou o
// código que o FormSubmit manda depois da ativação) vem da variável VITE_FEEDBACK_DESTINO, fora do código,
// porque o repositório é público. Sem ela, o card não aparece.

const DIA = 86400000
export const REGRAS_FEEDBACK = {
  diasDeUso: 3, // só depois de alguns dias usando o sistema neste navegador
  depoisDeMostrar: 14, // mostrado (fechado ou sumiu sozinho): volta depois disso
  depoisDeResponder: 45, // respondido: volta depois disso
  chance: 0.5 // mesmo liberado, aparece só em parte das visitas ("às vezes")
}

// estado: { primeiroUso, ultimaVez, respondidoEm } em milissegundos (0 = nunca).
export const podeMostrarFeedback = ({ agora = Date.now(), estado = {}, sorteio = Math.random(), regras = REGRAS_FEEDBACK } = {}) => {
  const { primeiroUso = 0, ultimaVez = 0, respondidoEm = 0 } = estado
  if (!primeiroUso || agora - primeiroUso < regras.diasDeUso * DIA) return false
  if (ultimaVez && agora - ultimaVez < regras.depoisDeMostrar * DIA) return false
  if (respondidoEm && agora - respondidoEm < regras.depoisDeResponder * DIA) return false
  return sorteio < regras.chance
}

export const ROTULOS_UTILIDADE = { 1: 'Nada útil', 2: 'Pouco útil', 3: 'Mais ou menos', 4: 'Útil', 5: 'Muito útil' }

// Tudo é opcional, mas um envio precisa ter ao menos uma das três respostas.
export const temResposta = ({ nome = '', utilidade = null, comentario = '' } = {}) => Boolean(String(nome).trim() || utilidade || String(comentario).trim())

export const corpoDoFeedback = ({ nome = '', utilidade = null, comentario = '', pagina = '', loja = '', agora = new Date() } = {}) => ({
  _subject: `Feedback do Dashboard Loja${utilidade ? ` · ${utilidade}/5` : ''}`,
  _template: 'table',
  _captcha: 'false',
  Nome: String(nome).trim() || '(não informado)',
  Utilidade: utilidade ? `${utilidade} de 5 (${ROTULOS_UTILIDADE[utilidade]})` : '(não informada)',
  'Comentário': String(comentario).trim() || '(sem comentário)',
  'Página': pagina || '—',
  Loja: loja || '—',
  'Enviado em': agora.toLocaleString('pt-BR')
})

export const enderecoDoEnvio = destino => (destino ? `https://formsubmit.co/ajax/${encodeURIComponent(String(destino).trim())}` : '')

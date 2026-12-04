// Pedido de feedback (card pequeno embaixo, no centro): quando aparecer e o que enviar.
// O navegador manda para /api/feedback (função da Vercel), que envia o e-mail pelo Resend; a chave e o
// destino ficam só no servidor (variáveis RESEND_API_KEY e FEEDBACK_DESTINO), porque o repositório é público.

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

// Assunto e texto do e-mail; campos vazios saem como não informados.
export const corpoDoFeedback = ({ nome = '', utilidade = null, comentario = '', pagina = '', loja = '', agora = new Date() } = {}) => {
  const campos = {
    Nome: String(nome).trim() || '(não informado)',
    Utilidade: utilidade ? `${utilidade} de 5 (${ROTULOS_UTILIDADE[utilidade]})` : '(não informada)',
    'Comentário': String(comentario).trim() || '(sem comentário)',
    'Página': pagina || '—',
    Loja: loja || '—',
    'Enviado em': agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  }
  return {
    assunto: `Feedback do Dashboard Loja${utilidade ? ` · ${utilidade}/5` : ''}`,
    campos,
    texto: Object.entries(campos).map(([k, v]) => `${k}: ${v}`).join('\n')
  }
}

// O que chega do navegador: só os campos conhecidos, como texto e com tamanho limitado.
const texto = (v, max) => String(v ?? '').trim().slice(0, max)
export const limparFeedback = (dados = {}) => {
  const n = Number(dados?.utilidade)
  return {
    nome: texto(dados?.nome, 80),
    utilidade: Number.isInteger(n) && n >= 1 && n <= 5 ? n : null,
    comentario: texto(dados?.comentario, 1500),
    pagina: texto(dados?.pagina, 200),
    loja: texto(dados?.loja, 10)
  }
}


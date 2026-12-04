// Recebe o feedback do card (components/app/PedidoFeedback.vue) e manda por e-mail pelo Resend (resend.com).
// O envio sai daqui, do servidor, e não do navegador: redes de empresa bloqueiam serviços de e-mail,
// mas o próprio endereço do sistema passa. Variáveis da Vercel (só no servidor, não vão para o navegador):
// RESEND_API_KEY (chave do Resend) e FEEDBACK_DESTINO (e-mail que recebe; no plano grátis sem domínio,
// precisa ser o e-mail da conta do Resend).
/* global process */
import { corpoDoFeedback, limparFeedback, temResposta } from '../src/utils/feedback.js'

const REMETENTE = 'Dashboard Loja <onboarding@resend.dev>'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false })
  }
  const chave = String(process.env.RESEND_API_KEY || '').trim()
  const destino = String(process.env.FEEDBACK_DESTINO || '').trim()
  if (!chave || !destino) return res.status(503).json({ ok: false, mensagem: 'Envio do feedback não configurado.' })

  let dados = req.body
  if (typeof dados === 'string') {
    try { dados = JSON.parse(dados) } catch { dados = {} }
  }
  const campos = limparFeedback(dados)
  if (!temResposta(campos)) return res.status(400).json({ ok: false, mensagem: 'Feedback vazio.' })

  const { assunto, texto, html } = corpoDoFeedback(campos)
  try {
    const resposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: REMETENTE, to: [destino], subject: assunto, html, text: texto })
    })
    if (!resposta.ok) {
      const retorno = await resposta.json().catch(() => ({}))
      return res.status(502).json({ ok: false, mensagem: retorno.message || `Resend respondeu ${resposta.status}` })
    }
    return res.status(200).json({ ok: true })
  } catch (erro) {
    return res.status(502).json({ ok: false, mensagem: String(erro?.message || erro) })
  }
}

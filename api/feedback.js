// Recebe o feedback do card (components/app/PedidoFeedback.vue) e manda por e-mail pelo FormSubmit.
// O envio sai daqui, do servidor, e não do navegador: redes de empresa costumam bloquear o formsubmit.co,
// mas o próprio endereço do sistema passa. O destino fica na variável FEEDBACK_DESTINO da Vercel
// (e-mail ou o código que o FormSubmit manda depois da ativação) e não vai para o navegador.
/* global process */
import { corpoDoFeedback, enderecoDoEnvio, limparFeedback, temResposta } from '../src/utils/feedback.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false })
  }
  const endereco = enderecoDoEnvio(process.env.FEEDBACK_DESTINO)
  if (!endereco) return res.status(503).json({ ok: false, mensagem: 'Destino do feedback não configurado.' })

  let dados = req.body
  if (typeof dados === 'string') {
    try { dados = JSON.parse(dados) } catch { dados = {} }
  }
  const campos = limparFeedback(dados)
  if (!temResposta(campos)) return res.status(400).json({ ok: false, mensagem: 'Feedback vazio.' })

  const site = `https://${req.headers['x-forwarded-host'] || req.headers.host}`
  try {
    const resposta = await fetch(endereco, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: site, Referer: `${site}/` },
      body: JSON.stringify(corpoDoFeedback(campos))
    })
    const retorno = await resposta.json().catch(() => ({}))
    if (!resposta.ok || String(retorno.success) === 'false') {
      return res.status(502).json({ ok: false, mensagem: retorno.message || `FormSubmit respondeu ${resposta.status}` })
    }
    return res.status(200).json({ ok: true })
  } catch (erro) {
    return res.status(502).json({ ok: false, mensagem: String(erro?.message || erro) })
  }
}

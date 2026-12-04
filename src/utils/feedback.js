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
    texto: Object.entries(campos).map(([k, v]) => `${k}: ${v}`).join('\n'),
    html: htmlDoFeedback({ nome: String(nome).trim(), utilidade, comentario: String(comentario).trim(), pagina, loja, enviadoEm: campos['Enviado em'] })
  }
}

// E-mail em HTML: tabelas e estilos na própria tag, que é o que os leitores de e-mail (Gmail, Outlook) entendem.
// Tudo que veio da pessoa passa por escaparHtml.
export const escaparHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const FONTE = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const COR_NOTA = { 1: '#dc2626', 2: '#ea580c', 3: '#ca8a04', 4: '#16a34a', 5: '#15803d' }

const escalaHtml = (utilidade) => {
  if (!utilidade) return `<p style="margin:0;font-size:15px;color:#64748b;">Nota não informada</p>`
  const cor = COR_NOTA[utilidade]
  const caixas = [1, 2, 3, 4, 5].map((n) => {
    const marcada = n === utilidade
    return `<td width="44" height="44" align="center" valign="middle" style="width:44px;height:44px;border-radius:10px;font-size:17px;font-weight:700;${marcada ? `background:${cor};color:#ffffff;` : 'background:#f1f5f9;color:#94a3b8;'}">${n}</td>`
  }).join('<td width="8" style="width:8px;font-size:0;">&nbsp;</td>')
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${caixas}</tr></table>
    <p style="margin:10px 0 0;font-size:15px;font-weight:600;color:${cor};">${utilidade} de 5 · ${ROTULOS_UTILIDADE[utilidade]}</p>`
}

const linhaDetalhe = (rotulo, valor) => `<tr>
  <td style="padding:9px 0;border-top:1px solid #e2e8f0;font-size:13px;color:#64748b;width:110px;" valign="top">${rotulo}</td>
  <td style="padding:9px 0;border-top:1px solid #e2e8f0;font-size:14px;color:#0f172a;font-weight:500;" valign="top">${valor}</td>
</tr>`

export const htmlDoFeedback = ({ nome = '', utilidade = null, comentario = '', pagina = '', loja = '', enviadoEm = '' } = {}) => {
  const comentarioHtml = comentario
    ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px 18px;font-size:15px;line-height:1.55;color:#1e293b;white-space:pre-wrap;">${escaparHtml(comentario)}</div>`
    : '<p style="margin:0;font-size:15px;color:#64748b;">Sem comentário</p>'
  const vazio = '<span style="color:#94a3b8;font-weight:400;">não informado</span>'
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Feedback do Dashboard Loja</title></head>
<body style="margin:0;padding:0;background:#eef2f7;${FONTE};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef2f7;">
  <tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;${FONTE};">
      <tr><td style="background:#1d4ed8;padding:22px 28px;">
        <p style="margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#bfdbfe;font-weight:600;">Dashboard Loja</p>
        <p style="margin:4px 0 0;font-size:21px;font-weight:700;color:#ffffff;">Novo feedback recebido</p>
      </td></tr>
      <tr><td style="padding:26px 28px 6px;">
        <p style="margin:0 0 12px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748b;font-weight:600;">O sistema está sendo útil?</p>
        ${escalaHtml(utilidade)}
      </td></tr>
      <tr><td style="padding:22px 28px 6px;">
        <p style="margin:0 0 10px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748b;font-weight:600;">Comentário</p>
        ${comentarioHtml}
      </td></tr>
      <tr><td style="padding:22px 28px 26px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          ${linhaDetalhe('Nome', nome ? escaparHtml(nome) : vazio)}
          ${linhaDetalhe('Loja', loja ? escaparHtml(loja) : vazio)}
          ${linhaDetalhe('Página', pagina ? escaparHtml(pagina) : vazio)}
          ${linhaDetalhe('Enviado em', escaparHtml(enviadoEm))}
        </table>
      </td></tr>
      <tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 28px;font-size:12px;color:#94a3b8;">
        Enviado pelo card de feedback do Dashboard Loja.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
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


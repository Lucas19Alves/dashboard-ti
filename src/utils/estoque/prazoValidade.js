// Prazo de cada validade, igual ao RUB.
// - A situação que o próprio RUB deu à linha manda ("Em risco - Vencidos" / "Em risco - A vencer").
// - Sem ela (planilha importada à mão), a data decide com a regra do RUB: validade HOJE já conta como
//   vencida; "em risco" são os próximos 3 dias.
// Prazos: vencidos | ate3 | futuro | desconhecido.
const normalizar = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const classificarPrazo = (dias, situacaoRub = '') => {
  const s = normalizar(situacaoRub)
  if (/vencid/.test(s)) return 'vencidos'
  const aVencer = /a vencer/.test(s)
  if (dias === null || dias === undefined || Number.isNaN(Number(dias))) return aVencer ? 'ate3' : 'desconhecido'
  const d = Number(dias)
  if (d <= 0) return aVencer ? 'ate3' : 'vencidos'
  if (d <= 3) return 'ate3'
  return 'futuro'
}

// Totais como o quadro Validade do RUB: vencidas (com as de validade hoje) e em risco (até 3 dias).
export const totaisDePrazo = (itens = []) => {
  const t = { total: itens.length, vencidos: 0, ate3: 0, futuro: 0 }
  for (const i of itens) {
    if (i._prazo === 'vencidos') t.vencidos++
    else if (i._prazo === 'ate3') t.ate3++
    else if (i._prazo === 'futuro') t.futuro++
  }
  return t
}

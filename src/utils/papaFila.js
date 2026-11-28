// Papa-Fila: cestas montadas na fila do caixa. Um colaborador com coletor passa os produtos do
// carrinho do cliente e eles ficam numa cesta ligada a um cartão; no caixa, o operador lê o cartão.
// Linhas da tela Cartão Cesta do RUB → cestas → resumo de um período.
import { chaveUsuario, rotuloUsuario } from './colaboradores/usuario'

const texto = v => String(v ?? '').trim()
const numero = v => {
  const n = Number(texto(v).replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
const SITUACOES = { 0: 'Aberta', 1: 'Fechada', 2: 'Finalizada', 9: 'Cancelada' }

// Linha do RUB → cesta. TOTAL vem com ponto decimal ("114.890000"); DATA_HORA "AAAA-MM-DD HH:MM:SS".
export const cestaRub = (r) => {
  const dataHora = texto(r.DATA_HORA)
  return {
    id: texto(r.ID_CESTA) || texto(r.CODIGO),
    cartao: texto(r.CODIGO),
    data: dataHora.slice(0, 10),
    hora: Number(dataHora.slice(11, 13)),
    situacao: texto(r.VIEW_COLUMN_SITUACAO) || SITUACOES[texto(r.SITUACAO)] || 'Desconhecida',
    tipo: texto(r.TIPO_CESTA).replace(/^\d+\s*-\s*/, '') || 'Não informado',
    usuario: texto(r.USUARIO) || 'Não informado',
    // A mesma pessoa vem como "5485398 (NOME)", "0*5485398 (NOME)" ou "1*5485398 (NOME)": junta pela matrícula.
    chaveUsuario: chaveUsuario(texto(r.USUARIO) || 'Não informado'),
    total: numero(r.TOTAL),
    itens: numero(r.TOTAL_ITENS)
  }
}

const diaSemana = iso => new Date(`${iso}T12:00:00`).getDay()
export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

// Resumo de um período (intervalo { inicio, fim } em AAAA-MM-DD; nulos = sem limite).
export const resumoPapaFila = (cestas, { inicio = null, fim = null } = {}) => {
  const doPeriodo = (cestas || []).filter(c => /^\d{4}-\d{2}-\d{2}$/.test(c.data) && (!inicio || c.data >= inicio) && (!fim || c.data <= fim))
  const finalizadas = doPeriodo.filter(c => c.situacao === 'Finalizada')
  const canceladas = doPeriodo.filter(c => c.situacao === 'Cancelada')
  const soma = (lista, campo) => lista.reduce((s, c) => s + c[campo], 0)
  const porHora = Array.from({ length: 24 }, (_, h) => ({ hora: h, cestas: 0 }))
  const porDiaSemana = DIAS_SEMANA.map((rotulo, d) => ({ dia: d, rotulo, cestas: 0 }))
  const porDia = new Map()
  const porColaborador = new Map()
  for (const c of doPeriodo) {
    if (c.hora >= 0 && c.hora < 24) porHora[c.hora].cestas++
    porDiaSemana[diaSemana(c.data)].cestas++
    const d = porDia.get(c.data) || { dia: c.data, finalizadas: 0, canceladas: 0, outras: 0 }
    if (c.situacao === 'Finalizada') d.finalizadas++
    else if (c.situacao === 'Cancelada') d.canceladas++
    else d.outras++
    porDia.set(c.data, d)
    const chave = c.chaveUsuario || chaveUsuario(c.usuario)
    const u = porColaborador.get(chave) || { usuario: rotuloUsuario(c.usuario), cestas: 0, finalizadas: 0, canceladas: 0, itens: 0, valor: 0, primeira: c.data, ultima: c.data }
    u.cestas++
    if (c.situacao === 'Finalizada') { u.finalizadas++; u.itens += c.itens; u.valor += c.total }
    if (c.situacao === 'Cancelada') u.canceladas++
    if (c.data < u.primeira) u.primeira = c.data
    if (c.data > u.ultima) u.ultima = c.data
    porColaborador.set(chave, u)
  }
  const colaboradores = [...porColaborador.values()].map(u => ({
    ...u,
    taxaCancelamento: u.cestas ? u.canceladas / u.cestas : 0,
    itensPorCesta: u.finalizadas ? u.itens / u.finalizadas : 0,
    valorPorCesta: u.finalizadas ? u.valor / u.finalizadas : 0
  })).sort((a, b) => b.cestas - a.cestas)
  const pico = arr => arr.reduce((m, x) => (x.cestas > (m?.cestas || 0) ? x : m), null)
  return {
    cestas: doPeriodo.length,
    finalizadas: finalizadas.length,
    canceladas: canceladas.length,
    taxaCancelamento: doPeriodo.length ? canceladas.length / doPeriodo.length : 0,
    itensPorCesta: finalizadas.length ? soma(finalizadas, 'itens') / finalizadas.length : 0,
    valorPorCesta: finalizadas.length ? soma(finalizadas, 'total') / finalizadas.length : 0,
    valorTotal: soma(finalizadas, 'total'),
    itensTotal: soma(finalizadas, 'itens'),
    porHora,
    porDiaSemana,
    porDia: [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
    colaboradores,
    horaPico: pico(porHora),
    diaPico: pico(porDiaSemana)
  }
}

// Último uso e o período dele (do primeiro dia daquele mês até o último uso), para quando o período
// escolhido não tem cestas (o Papa-Fila costuma ser usado só nos picos, como no fim de ano).
export const ultimoUso = (cestas) => {
  const datas = (cestas || []).map(c => c.data).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  if (!datas.length) return null
  const ultima = datas.at(-1)
  return { ultima, primeira: datas[0], periodo: { inicio: `${ultima.slice(0, 7)}-01`, fim: ultima } }
}

// Colaboradores com cancelamento bem acima da equipe (mín. 10 cestas, 2× a taxa da equipe e +10 p.p.).
export const cancelamentoAlto = (resumo) => resumo.colaboradores.filter(u =>
  u.cestas >= 10 && u.taxaCancelamento >= resumo.taxaCancelamento * 2 && u.taxaCancelamento - resumo.taxaCancelamento >= 0.1)

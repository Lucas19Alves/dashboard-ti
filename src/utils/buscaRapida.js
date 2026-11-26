import { normalizarBusca } from './busca'

// Interpreta a busca rápida (Ctrl+K): separa data, tipo de auditoria, situação, local e código
// do texto livre. Ex.: "pl02 12/05" → local PL02 na auditoria do dia 12/05.

const TIPOS = [
  { tipo: 'Presença', chave: 'presenca' },
  { tipo: 'Ruptura', chave: 'ruptura' },
  { tipo: 'Etiqueta', chave: 'etiqueta' }
]
const DIAS_SEMANA = [
  ['dom', 'domingo'], ['seg', 'segunda', 'segunda-feira'], ['ter', 'terca', 'terca-feira'],
  ['qua', 'quarta', 'quarta-feira'], ['qui', 'quinta', 'quinta-feira'], ['sex', 'sexta', 'sexta-feira'],
  ['sab', 'sabado']
]
const STATUS = { aberta: 'aberta', abertas: 'aberta', andamento: 'aberta', fechada: 'fechada', fechadas: 'fechada' }

// Locais do ERP: letras + números, com letra no fim opcional (G08D, PL02, PF01, D1).
const RE_LOCAL = /^[a-z]{1,3}\d{1,3}[a-z]?$/i
const RE_CODIGO = /^\d{4,}$/

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const deISO = valor => {
  const [a, m, d] = String(valor).split('-').map(Number)
  return new Date(a, m - 1, d)
}
const menosDias = (hoje, n) => {
  const d = deISO(hoje)
  d.setDate(d.getDate() - n)
  return iso(d)
}

// "12/05", "12/5/26", "12-05-2026", "12.05", "2026-05-12" → { dia, mes, ano|null }
const lerData = (token) => {
  let m = token.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return { dia: +m[3], mes: +m[2], ano: +m[1] }
  m = token.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/)
  if (!m) return null
  const dia = +m[1]
  const mes = +m[2]
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null
  const ano = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null
  return { dia, mes, ano }
}
const dataExata = valorISO => {
  const [ano, mes, dia] = valorISO.split('-').map(Number)
  return { dia, mes, ano }
}

const lerDataRelativa = (token, hoje) => {
  if (token === 'hoje') return { ...dataExata(hoje), rotulo: 'Hoje' }
  if (token === 'ontem') return { ...dataExata(menosDias(hoje, 1)), rotulo: 'Ontem' }
  if (token === 'anteontem') return { ...dataExata(menosDias(hoje, 2)), rotulo: 'Anteontem' }
  const dia = DIAS_SEMANA.findIndex(nomes => nomes.includes(token))
  if (dia < 0) return null
  // O último dia da semana com esse nome, hoje incluído.
  const recuo = (deISO(hoje).getDay() - dia + 7) % 7
  const nome = DIAS_SEMANA[dia][1]
  return { ...dataExata(menosDias(hoje, recuo)), rotulo: nome[0].toUpperCase() + nome.slice(1).replace('-feira', '') }
}

const rotuloData = ({ dia, mes, ano }) => `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}${ano ? `/${ano}` : ''}`

export const interpretarBusca = (texto, hoje = iso(new Date())) => {
  const resultado = { datas: [], tipos: [], status: '', locais: [], codigos: [], livre: [], filtros: [] }
  const tokens = String(texto ?? '').trim().split(/\s+/).filter(Boolean)
  for (const original of tokens) {
    const token = normalizarBusca(original)
    const data = lerData(token) || lerDataRelativa(token, hoje)
    if (data) {
      const { rotulo, ...valor } = data
      resultado.datas.push(valor)
      resultado.filtros.push({ tipo: 'data', rotulo: rotulo ? `${rotulo} (${rotuloData(valor)})` : rotuloData(valor), token: original })
      continue
    }
    const tipo = token.length >= 3 && TIPOS.find(t => t.chave.startsWith(token))
    if (tipo) {
      resultado.tipos.push(tipo.tipo)
      resultado.filtros.push({ tipo: 'tipo', rotulo: tipo.tipo, token: original })
      continue
    }
    if (STATUS[token]) {
      resultado.status = STATUS[token]
      resultado.filtros.push({ tipo: 'status', rotulo: STATUS[token] === 'aberta' ? 'Em andamento' : 'Fechada', token: original })
      continue
    }
    if (RE_LOCAL.test(token)) {
      resultado.locais.push(token.toUpperCase())
      resultado.filtros.push({ tipo: 'local', rotulo: token.toUpperCase(), token: original })
      continue
    }
    if (RE_CODIGO.test(token)) {
      resultado.codigos.push(token)
      resultado.filtros.push({ tipo: 'codigo', rotulo: token, token: original })
      continue
    }
    resultado.livre.push(token)
  }
  resultado.temConteudo = Boolean(resultado.locais.length || resultado.codigos.length || resultado.livre.join('').length >= 3)
  return resultado
}

export const dataCorresponde = (datas, valorISO) => {
  if (!datas.length) return true
  if (!valorISO) return false
  const [ano, mes, dia] = String(valorISO).slice(0, 10).split('-').map(Number)
  return datas.some(d => d.dia === dia && d.mes === mes && (!d.ano || d.ano === ano))
}

// Auditorias que entram na busca de conteúdo (locais e itens): as do filtro de data/tipo/situação,
// mais recentes primeiro. Sem data, só as `limite` mais recentes, para a busca ficar leve.
export const auditoriasCandidatas = (auditorias, busca, limite = 6) => {
  const lista = [...(auditorias || [])]
    .filter(a => dataCorresponde(busca.datas, a.data))
    .filter(a => !busca.tipos.length || busca.tipos.includes(a.tipo))
    .filter(a => !busca.status || (busca.status === 'fechada') === (a.status === 'fechada'))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || (b.id || 0) - (a.id || 0))
  return lista.slice(0, limite)
}

// Local digitado contra o local do item: exato ("PL02") ou começo ("G08" acha G08A…G08D).
export const localCorresponde = (filtro, local) => Boolean(local) && (local === filtro || local.startsWith(filtro))

// Remove da consulta o token de um filtro (chip com "x").
export const removerToken = (texto, token) => {
  const partes = String(texto ?? '').trim().split(/\s+/)
  const i = partes.indexOf(token)
  if (i >= 0) partes.splice(i, 1)
  return partes.join(' ') + (partes.length ? ' ' : '')
}

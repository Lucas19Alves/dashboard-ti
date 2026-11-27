import { diasEntre, hojeISO } from '../data'

// Base única de produtos. O mesmo produto chega por vários caminhos (estoque total, listas de
// produtos do RUB, saldo fora da venda...), cada um tirado numa hora. Aqui eles viram um registro só,
// e cada campo fica com o valor mais confiável:
// - última venda / última compra: a data mais nova entre as fontes (data mais nova = informação mais nova);
// - estoque, ranking, setor, fornecedor...: o da fonte coletada por último que tem o campo;
// - dias sem venda: calculado pela última venda (sempre atual); sem ela, o número da fonte mais
//   recente somado aos dias que passaram desde a coleta.
//
// fonte: { nome, em (ISO da coleta), itens: [produto normalizado] }

const VAZIOS = new Set(['', 'Não especificado', 'Não informado', 'Produto não informado'])
const temValor = v => v !== null && v !== undefined && !(typeof v === 'string' && VAZIOS.has(v.trim()))
const dia = v => String(v || '').slice(0, 10)
const maisNova = (a, b) => (dia(b) > dia(a) ? dia(b) : dia(a))

// Campos que vêm da fonte mais recente (as datas seguem regra própria).
const CAMPOS = ['produto', 'complemento', 'estoque', 'unidade', 'indisponivel', 'classe', 'setor', 'fornecedor', 'ranking', 'gerenciado', 'pesoVariavel', 'alteracaoPreco']

// Dias sem venda do jeito mais atual possível.
export const diasSemVendaAtual = ({ ultimaVenda = '', diasSemVenda = null, em = '' } = {}, hoje = hojeISO()) => {
  if (/^\d{4}-\d{2}-\d{2}/.test(ultimaVenda || '')) return Math.max(0, diasEntre(dia(ultimaVenda), hoje))
  if (diasSemVenda === null || diasSemVenda === undefined || !Number.isFinite(Number(diasSemVenda))) return null
  const passados = em ? Math.max(0, diasEntre(dia(em), hoje) || 0) : 0
  return Number(diasSemVenda) + passados
}

// Completa um produto de uma fonte só (dias sem venda a partir da última venda).
export const completarProduto = (p, { em = '', hoje = hojeISO() } = {}) => ({ ...p, diasSemVenda: diasSemVendaAtual({ ...p, em }, hoje) })

// Junta as fontes. `base` (nome de uma fonte): só os códigos dela entram no resultado; as outras só
// completam. Sem base, entram todos os códigos.
export const unificarProdutos = (fontes, { base = '', hoje = hojeISO() } = {}) => {
  const ordenadas = [...(fontes || [])].filter(f => f && Array.isArray(f.itens)).sort((a, b) => String(a.em || '').localeCompare(String(b.em || '')))
  const codigosBase = base ? new Set((ordenadas.find(f => f.nome === base)?.itens || []).map(i => String(i.codigo))) : null
  const mapa = new Map()
  // Da coleta mais antiga para a mais nova: a mais nova sobrescreve os campos que tiver.
  for (const f of ordenadas) {
    for (const item of f.itens) {
      const codigo = String(item?.codigo ?? '').trim()
      if (!codigo || (codigosBase && !codigosBase.has(codigo))) continue
      const r = mapa.get(codigo) || { codigo, fontes: [], ultimaVenda: '', ultimaCompra: '', _dias: null }
      for (const c of CAMPOS) if (temValor(item[c])) r[c] = item[c]
      // Estoque e unidade andam juntos (a unidade da fonte que deu o estoque).
      if (temValor(item.estoque)) r.unidade = item.unidade || ''
      r.ultimaVenda = maisNova(r.ultimaVenda, item.ultimaVenda)
      r.ultimaCompra = maisNova(r.ultimaCompra, item.ultimaCompra)
      if (temValor(item.diasSemVenda)) r._dias = { diasSemVenda: item.diasSemVenda, em: f.em }
      for (const extra of Object.keys(item)) if (!(extra in r) && !CAMPOS.includes(extra) && extra !== 'diasSemVenda') r[extra] = item[extra]
      r.fontes.push(f.nome)
      mapa.set(codigo, r)
    }
  }
  for (const r of mapa.values()) {
    r.diasSemVenda = diasSemVendaAtual({ ultimaVenda: r.ultimaVenda, ...(r._dias || {}) }, hoje)
    delete r._dias
    r.fontes = [...new Set(r.fontes)]
  }
  return mapa
}

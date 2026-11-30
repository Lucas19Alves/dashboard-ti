import { lerQuantidade, semCodigo } from '../utils/estoque/estoqueTotal'
import { metricasAuditoria } from '../utils/auditoria/metricasAuditoria'
import { numeroRub } from './planejamento'

// Números trazidos do RUB que aparecem nas telas do painel (Análise, Estoque, Vencimentos e Auditorias).
// Funções puras: recebem as listas guardadas pelo coletor e devolvem o que as telas mostram.
// Listas que o RUB traz e nenhuma tela mostra (tarefas, usuários, locais, vínculos) ficam guardadas
// para alimentar o sistema depois.

const texto = v => String(v ?? '').trim()
const dia = v => texto(v).slice(0, 10)

// ---------- Análise → Divergências com o RUB ----------
// Uma linha por dia de auditoria do RUB: o índice oficial (soma das auditorias por local) e o do painel.
export const conferenciaAuditorias = (grupos, auditorias) => (grupos || []).map((g) => {
  const doDia = (auditorias || []).filter(a => dia(a.data) === g.dia && a.tipo === g.tipo).sort((a, b) => Boolean(a.cancelamento) - Boolean(b.cancelamento) || b.id - a.id)
  const a = doDia[0] || null
  const m = a ? metricasAuditoria(a) : null
  let situacao = 'Bate'
  if (!a) situacao = 'Falta no painel'
  else if (a.cancelamento) situacao = 'Cancelada no painel'
  // Ruptura: o painel usa o SKU da presença da semana (continuação); o RUB, só os itens que sobraram.
  // Por isso, nela só os pendentes precisam bater.
  else if (m.pendentes !== g.pendentes || (g.tipo !== 'Ruptura' && m.total !== g.base)) {
    // Auditoria aberta muda entre uma consulta e outra: só é divergência depois de encerrada.
    situacao = g.locais.every(l => l.encerrada) ? 'Diferente' : 'Em andamento'
  }
  return {
    chave: g.chave,
    dia: g.dia,
    tipo: g.tipo,
    auditoriaId: a?.id || null,
    locais: g.locais.length,
    encerradas: g.locais.filter(l => l.encerrada).length,
    rubPendentes: g.pendentes,
    rubBase: g.base,
    rubPercentual: g.percentual,
    painelPendentes: m ? m.pendentes : null,
    painelBase: m ? m.total : null,
    painelPercentual: m ? Number(m.percentualPendente.toFixed(2)) : null,
    situacao
  }
})

// ---------- Estoque ----------

// Locais especiais do quadro "Produto" do RUB (Troca, Reserva, Recall, Terceiros, Outros, Trânsito).
export const locaisEspeciais = (quadros) => (quadros?.Produtos || [])
  .filter(l => /local/i.test(texto(l.GRUPO)) && /^[A-Z]{2} - /.test(texto(l.DESCRICAO)))
  .map(l => ({ local: texto(l.DESCRICAO), produtos: numeroRub(l.VALOR), dica: texto(l['DESCRICAO:hint']) }))

// Linha da tela Produtos do RUB (JSON) → item.
export const produtoRub = (r) => {
  const estoque = lerQuantidade(r.ESTOQUE_DISPONIVEL)
  const indisponivel = lerQuantidade(r.ESTOQUE_INDISPONIVEL)
  return {
    codigo: texto(r.CODIGO),
    produto: texto(r.NOME) || 'Produto não informado',
    estoque: estoque.valor,
    unidade: estoque.unidade,
    indisponivel: indisponivel.valor,
    diasSemVenda: r.DIAS_SEM_VENDA === null || r.DIAS_SEM_VENDA === undefined || r.DIAS_SEM_VENDA === '' ? null : numeroRub(r.DIAS_SEM_VENDA),
    ultimaVenda: dia(r.ULTIMA_VENDA),
    ultimaCompra: dia(r.ULTIMA_COMPRA),
    classe: semCodigo(r.T1_CODIGO),
    setor: semCodigo(r.T5_NOME) || 'Não especificado',
    fornecedor: semCodigo(r.T3_NOME) || 'Não informado',
    ranking: r.POSICAO === null || r.POSICAO === undefined || r.POSICAO === '' ? null : numeroRub(r.POSICAO)
  }
}
// Maior giro primeiro (ranking 1 = o que mais vende); sem ranking vai para o fim.
export const porGiro = lista => [...(lista || [])].sort((a, b) => (a.ranking ?? Infinity) - (b.ranking ?? Infinity) || b.estoque - a.estoque)

// Perdas (Movimentações Internas do RUB). vencimento: motivo de validade (vai para Vencimentos).
const ehVencimento = motivo => /venc|validade/i.test(motivo)
export const movimentacaoRub = m => {
  const motivo = texto(m.CODIGO).replace(/^\d+:\s*/, '') || 'Sem motivo'
  return {
    numero: texto(m.ID_REQUISICAO_AVARIA),
    motivo,
    vencimento: ehVencimento(motivo),
    tipo: texto(m.VIEW_COLUMN_TIPO),
    situacao: texto(m.VIEW_COLUMN_SITUACAO),
    custo: numeroRub(m.CUSTO),
    inicio: dia(m.DATA_INICIO),
    iniciadaPor: texto(m.USERNAME).replace(/^\d+\s*\((.*)\)$/, '$1'),
    localOrigem: texto(m.LOCAL_ORIGEM || m.T7_CODIGO)
  }
}
// Baixa de verdade: tira do estoque. Transferência, transformação e estorno movem ou devolvem; cancelada não
// valeu; "recuperação" devolve ao estoque.
export const ehPerdaRub = m => !/transf|estorno/i.test(m.tipo) && !/cancel/i.test(m.situacao) && !/^recupera/i.test(m.motivo)
export const perdasPorMotivo = (movimentacoes) => {
  const mapa = new Map()
  for (const m of (movimentacoes || []).map(movimentacaoRub).filter(ehPerdaRub)) {
    const r = mapa.get(m.motivo) || { motivo: m.motivo, quantidade: 0, custo: 0, vencimento: m.vencimento }
    r.quantidade++
    r.custo += m.custo
    mapa.set(m.motivo, r)
  }
  return [...mapa.values()].map(r => ({ ...r, custo: Number(r.custo.toFixed(2)) })).sort((a, b) => b.custo - a.custo)
}

// ---------- Vencimentos ----------
export const tarefaRub = t => ({
  tipo: texto(t.TAREFA_TIPO),
  situacao: texto(t.TAREFA_SITUACAO),
  usuario: texto(t.USUARIO_ATRIBUICAO) || '—',
  criada: texto(t.DATA_CRIACAO).slice(0, 16),
  codigo: texto(t.PRODUTO_CODIGO),
  produto: texto(t.PRODUTO_NOME),
  setor: semCodigo(t.CLASSE) || texto(t.SETOR) || '—',
  estoque: lerQuantidade(t.ESTOQUE).valor
})
export const tarefasDeValidadeAbertas = tarefas => (tarefas || [])
  .filter(t => /validade/i.test(texto(t.TAREFA_TIPO)) && !/encerrad|cancelad/i.test(texto(t.TAREFA_SITUACAO)))
  .map(tarefaRub)
// Quadro de validade do Dashboard do RUB: totais por situação (Confirmadas / Não confirmadas).
export const quadroValidade = quadros => (quadros?.painel_validade || [])
  .filter(l => !l.DATA_VALIDADE)
  .map(l => ({ grupo: texto(l.CONFIRMADAS), situacao: texto(l.SITUACAO).replace(/^TOTAL - /, ''), quantidade: numeroRub(l.QUANTIDADE) }))

// ---------- Auditorias → Coletores ----------
export const coletorRub = d => ({
  identificacao: texto(d.IDENTIFICACAO) || texto(d.UN_ID),
  status: texto(d.VIEW_COLUMN_STATUS) || 'Sem status',
  usuario: texto(d.NOME) || '—',
  modelo: texto(d.TIPO),
  versao: texto(d.VERSAO),
  patrimonio: texto(d.PATRIMONIO),
  bloqueio: texto(d.T2_NOME)
})

// ---------- Trânsito e estoque fora da venda (por produto) ----------
// Quantidade do RUB em várias embalagens, uma por linha: "PC (1): 12,000\nCX (12): 1,000" ou
// "GRAMAS (1): 402607,000\nKG (1.000): 402,607". Fica a unidade de venda: KG quando existe
// (itens de peso), senão a de fator 1.
const numeroBRTexto = t => {
  const s = String(t ?? '').trim().replace(/\./g, '').replace(',', '.')
  const n = Number(s.startsWith('.') ? `0${s}` : s.startsWith('-.') ? s.replace('-.', '-0.') : s)
  return Number.isFinite(n) ? n : 0
}
export const quantidadeRub = (v) => {
  const linhas = String(v ?? '').split('\n').map(l => l.match(/^\s*([^(:]+?)\s*\(([\d.,]+)\)\s*:\s*(-?[\d.,]*)\s*$/)).filter(Boolean)
    .map(m => ({ unidade: m[1].trim().toUpperCase(), fator: numeroBRTexto(m[2]), valor: numeroBRTexto(m[3]) }))
  // Às vezes vem só o número ("300") ou número e unidade ("151,018 KG"), sem embalagem.
  if (!linhas.length) {
    const m = String(v ?? '').trim().match(/^(-?[\d.,]+)\s*([A-Za-zÀ-ú]+)?$/)
    if (!m) return { valor: 0, unidade: '' }
    const unidade = (m[2] || '').toUpperCase()
    return { valor: numeroBRTexto(m[1]), unidade: unidade === 'UN' ? '' : unidade }
  }
  const escolhida = linhas.find(l => l.unidade === 'KG') || linhas.find(l => l.fator === 1) || linhas[0]
  return { valor: escolhida.valor, unidade: escolhida.unidade === 'UN' ? '' : escolhida.unidade }
}
const ehLoja = local => /^LJ\b/i.test(local)
const ehTransito = local => /^TS\b|tr[aâ]nsito/i.test(local)
// Linhas da coleta "foraDaVenda" → Map código → { locais, transito, entradaTransito, foraDaVenda, entradaLoja }.
// A quantidade fora da venda vem em QTDBLOQUEIO; a da loja, em QTD.
export const foraDaVendaPorProduto = (linhas) => {
  const mapa = new Map()
  for (const l of linhas || []) {
    const codigo = texto(l.CODIGO)
    const local = texto(l.LOCAL)
    if (!codigo || !local) continue
    const r = mapa.get(codigo) || { codigo, locais: [], transito: 0, entradaTransito: '', foraDaVenda: 0, entradaLoja: '', saidaLoja: '' }
    const q = quantidadeRub(ehLoja(local) ? l.QTD : (l.QTDBLOQUEIO || l.QTD))
    r.locais.push({ local, quantidade: q.valor, unidade: q.unidade, ultimaEntrada: dia(l.ULTIMA_ENTRADA), ultimaSaida: dia(l.ULTIMA_SAIDA) })
    if (ehLoja(local)) { r.entradaLoja = dia(l.ULTIMA_ENTRADA); r.saidaLoja = dia(l.ULTIMA_SAIDA) } else {
      r.foraDaVenda += q.valor
      if (ehTransito(local)) { r.transito += q.valor; r.entradaTransito = dia(l.ULTIMA_ENTRADA) }
    }
    if (q.unidade) r.unidade = q.unidade
    mapa.set(codigo, r)
  }
  return mapa
}

// ---------- Validade por lote ----------
// Detalhe "prodValidade" do produto no RUB: uma linha por lote, com a quantidade daquela validade
// (QTD_VALIDADE: "175" ou "151,018 KG"). Lotes sem data de validade (entradas sem validade
// registrada) ficam de fora. → Map código → [{ validade, quantidade, unidade, entrada, local }]
export const lotesDeValidade = (linhas) => {
  const mapa = new Map()
  for (const l of linhas || []) {
    const codigo = texto(l.CODIGO)
    const validade = dia(l.DATA_VALIDADE)
    if (!codigo || !/^\d{4}-\d{2}-\d{2}$/.test(validade)) continue
    const q = quantidadeRub(l.QTD_VALIDADE)
    const lista = mapa.get(codigo) || []
    lista.push({ validade, quantidade: q.valor, unidade: q.unidade, entrada: dia(l.DATA_ENTRADA), local: texto(l.LOCAL) })
    mapa.set(codigo, lista)
  }
  for (const lista of mapa.values()) lista.sort((a, b) => a.validade.localeCompare(b.validade))
  return mapa
}

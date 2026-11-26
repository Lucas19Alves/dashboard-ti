import { lerQuantidade, semCodigo } from '../utils/estoqueTotal'
import { metricasAuditoria } from '../utils/metricasAuditoria'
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
// Quadros do Dashboard do RUB → { 'Em estoque': 11707, ... } (por descrição; VALOR é texto).
export const valoresDoQuadro = (linhas) => Object.fromEntries((linhas || []).filter(l => l.DESCRICAO).map(l => [texto(l.DESCRICAO), numeroRub(l.VALOR)]))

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
export const perdasPorMotivo = (movimentacoes) => {
  const mapa = new Map()
  for (const m of (movimentacoes || []).map(movimentacaoRub)) {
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

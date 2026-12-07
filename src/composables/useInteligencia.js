import { computed, effectScope, ref, shallowRef, watch } from 'vue'
import { db } from '../db/appDb'
import { useAuditoriasStore } from '../stores/auditoriasStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useNaoVinculadosStore } from '../stores/naoVinculadosStore'
import { useEstoqueTotalStore } from '../stores/estoqueTotalStore'
import { useAnaliseEstoque } from './useAnaliseEstoque'
import { useListasRub } from './useListasRub'
import { useProdutos } from './useProdutos'
import { ehInsumo } from '../utils/estoque/estoqueTotal'
import { giroDosItens } from '../utils/estoque/historicoEstoque'
import { useCustos } from './useCustos'
import { ciclosDosLotes } from '../utils/estoque/historicoValidades'
import { useAcompanhamentoStore } from '../stores/acompanhamentoStore'
import { baixasPorProduto, ocorrenciasResolvidas, tarefasPorProduto } from '../utils/acompanhamento/acompanhamento'
import {
  FATOR_ATIPICO, anomaliaDePerdas, anomaliasDeSetor, conferirPrevisao, diagnosticoDoItem, etapaDoItem, historicoNasFotos, linhaDoTempo,
  perdasSemExplicacao, previsaoPerdaDoMes, previsaoProximaAuditoria, previsaoVaiFaltar, previsaoVenceAntes, taxaDeAcerto, textos
} from '../utils/inteligencia/inteligencia'
import { META_PENDENTE_PERCENTUAL } from '../utils/auditoria/metricasAuditoria'
import { diasEntre, formatarDataHora, hojeISO, somarDias } from '../utils/data'
import { oQueE } from '../utils/glossario'

// Inteligência do painel, uma instância para o app inteiro. Junta auditorias, fotos diárias do
// estoque (as últimas 60), validades, não vinculados e listas do RUB e entrega:
// - diagnóstico e linha do tempo de cada item (ficha do item);
// - previsões (vai faltar, vence antes de vender, perda do mês, próxima auditoria), guardadas e
//   conferidas depois para mostrar a taxa de acerto;
// - perdas sem explicação e anomalias;
// - os alertas de cada tela (até 3), sempre com a evidência.
const CHAVE_PREVISOES = 'inteligenciaPrevisoes'
const MAX_PREVISOES = 6000
const JANELA_FOTOS = 60
const { fmt, real } = textos
const LISTAS_RUB = new Set(['faltaGondola', 'negativo', 'transito'])

let compartilhado = null
export const useInteligencia = () => {
  if (!compartilhado) compartilhado = effectScope(true).run(criar)
  return compartilhado
}

const criar = () => {
  const auditorias = useAuditoriasStore()
  const vencimentos = useVencimentosStore()
  const naoVinculados = useNaoVinculadosStore()
  const estoqueStore = useEstoqueTotalStore()
  const estoque = useAnaliseEstoque()
  const rub = useListasRub()
  const produtos = useProdutos()
  const acompanhamento = useAcompanhamentoStore()
  const baixas = computed(() => baixasPorProduto(acompanhamento.baixas))
  const tarefasValidade = computed(() => tarefasPorProduto(acompanhamento.tarefas))

  // ---------- Fotos recentes do estoque (carregadas quando o histórico muda) ----------
  const fotos = shallowRef([])
  const carregandoFotos = ref(false)
  const carregarFotos = async () => {
    carregandoFotos.value = true
    try { fotos.value = await estoqueStore.itensDasFotos({ desde: somarDias(hojeISO(), -JANELA_FOTOS) }) } catch { fotos.value = [] } finally { carregandoFotos.value = false }
  }
  watch(() => estoqueStore.fotos.map(f => `${f.id}:${f.importadoEm}`).join('|'), carregarFotos, { immediate: true })

  // ---------- Histórico das validades (últimos 120 dias): ciclo de cada lote, para a ficha do item ----------
  const fotosValidade = shallowRef([])
  const carregarFotosValidade = async () => {
    try { fotosValidade.value = await vencimentos.itensDasFotos({ desde: somarDias(hojeISO(), -120) }) } catch { fotosValidade.value = [] }
  }
  watch(() => vencimentos.fotos.map(f => `${f.id}:${f.salvaEm}`).join('|'), carregarFotosValidade, { immediate: true })

  const { custos, textoOrigem: origemCusto } = useCustos()
  const giro = computed(() => giroDosItens({ total: estoque.total.value, fotos: fotos.value, custos: custos.value }))
  const ciclos = computed(() => ciclosDosLotes(fotosValidade.value, { custos: custos.value }))
  // Quem resolveu cada problema (utils/acompanhamento), últimos 60 dias e os ainda abertos. Cada tela usa a
  // sua parte: Vencimentos (lotes vencidos e tarefas), Estoque (listas do RUB), ficha do item e do colaborador.
  const nomeProduto = { get: c => estoque.total.value?.get(c)?.produto || estoque.indice.value.itens.get(c)?.produto || produtos.produto(c)?.produto || '' }
  // Insumos não contam como falta na gôndola (nem como abastecidos quando saem dela).
  const insumo = c => ehInsumo(produtos.produto(c) || estoque.total.value?.get(c))
  const ocorrencias = computed(() => ocorrenciasResolvidas({
    ciclos: ciclos.value, indice: estoque.indice.value, tarefas: acompanhamento.tarefas, baixas: acompanhamento.baixas, registro: acompanhamento.registro, nomes: nomeProduto, desde: somarDias(hojeISO(), -60)
  }).filter(o => !(o.tipo === 'faltaGondola' && insumo(o.codigo))))
  const ciclosPorCodigo = computed(() => {
    const mapa = new Map()
    for (const c of ciclos.value) (mapa.get(c.codigo) || mapa.set(c.codigo, []).get(c.codigo)).push(c)
    return mapa
  })
  const vendas = computed(() => new Map(giro.value.filter(g => g.diasObservados >= 7).map(g => [g.codigo, g.venda])))
  const faltaGondola = computed(() => new Set(rub.faltaGondola.value.map(p => p.codigo)))
  const negativo = computed(() => new Set(rub.negativo.value.map(p => p.codigo)))

  // ---------- Previsões ----------
  const vaiFaltar = computed(() => previsaoVaiFaltar(giro.value, { dias: 3 }))
  const estoques = computed(() => new Map([...(estoque.total.value?.values() || [])].map(t => [t.codigo, { estoque: t.estoque, unidade: t.unidade }])))
  const venceAntes = computed(() => previsaoVenceAntes({ validades: vencimentos.itens, vendas: vendas.value, estoques: estoques.value, custos: custos.value, hoje: hojeISO() }))
  const perdaDoMes = computed(() => previsaoPerdaDoMes(rub.baixas.value, hojeISO()))
  const proximaPresenca = computed(() => previsaoProximaAuditoria(auditorias.auditoriasValidas, { tipo: 'Presença', meta: META_PENDENTE_PERCENTUAL }))
  const semExplicacao = computed(() => perdasSemExplicacao({ fotos: fotos.value, custos: custos.value, desde: somarDias(hojeISO(), -30), baixas: baixas.value }))
  const anomaliasSetor = computed(() => anomaliasDeSetor(auditorias.auditoriasValidas, { tipo: 'Presença' }))
  const anomaliaPerdas = computed(() => anomaliaDePerdas(rub.baixas.value, hojeISO()))

  // ---------- Registro e conferência das previsões ----------
  const registro = shallowRef([]) // [{ id, tipo, codigo, feitaEm, alvo, dados, resultado }]
  let registroCarregado = false
  const fotosDe = (codigo) => historicoNasFotos(fotos.value, codigo)
  const atualizarRegistro = async () => {
    if (!fotos.value.length) return
    const hoje = hojeISO()
    if (!registroCarregado) {
      registro.value = (await db.config.get(CHAVE_PREVISOES))?.lista || []
      registroCarregado = true
    }
    const lista = [...registro.value]
    const ids = new Set(lista.map(p => p.id))
    const t = estoque.total.value
    for (const p of vaiFaltar.value) {
      const id = `vai-faltar|${p.codigo}|${p.zeraEm}`
      if (!ids.has(id)) lista.push({ id, tipo: 'vai-faltar', codigo: p.codigo, feitaEm: hoje, alvo: p.zeraEm, dados: { ultimaCompra: t?.get(p.codigo)?.ultimaCompra || '' } })
    }
    for (const p of venceAntes.value) {
      const id = `vence-antes|${p.codigo}|${p.validade}`
      if (!ids.has(id)) lista.push({ id, tipo: 'vence-antes', codigo: p.codigo, feitaEm: hoje, alvo: p.validade, dados: { sobra: p.sobra } })
    }
    for (const p of lista) {
      if (p.resultado && p.resultado !== 'aguardando') continue
      p.resultado = conferirPrevisao(p, fotosDe(p.codigo), hoje)
    }
    registro.value = lista.slice(-MAX_PREVISOES)
    try { await db.config.put({ chave: CHAVE_PREVISOES, lista: JSON.parse(JSON.stringify(registro.value)) }) } catch {}
  }
  watch([fotos, vaiFaltar, venceAntes], () => { atualizarRegistro() })
  const acerto = computed(() => taxaDeAcerto(registro.value))
  const textoAcerto = (tipo) => {
    const a = acerto.value[tipo]
    if (!a || !a.conferidas) return 'Ainda sem previsões conferidas: o acerto aparece depois de alguns dias.'
    return `Acerto desta previsão: ${Math.round(a.taxa * 100)}% em ${a.conferidas} conferidas (confiança ${a.confianca}).`
  }

  // ---------- Ficha do item ----------
  const analiseDoItem = (codigo) => {
    // Estoque total ou, para quem não está nele (ex.: só em trânsito), a base única de produtos.
    const t = estoque.total.value?.get(codigo) || produtos.produto(codigo)
    const r = estoque.indice.value.itens.get(codigo) || null
    const fotosItem = fotosDe(codigo)
    const validades = vencimentos.itens.filter(v => String(v._codigo).trim() === codigo)
    const nv = naoVinculados.itens.find(i => i.codigo === codigo) || null
    const tarefas = rub.tarefasValidade.value.filter(x => x.codigo === codigo)
    const ctx = { t, r, fotosItem, validades, naoVinculado: nv, faltaGondola: faltaGondola.value, negativo: negativo.value, hoje: hojeISO() }
    return {
      etapa: etapaDoItem(ctx),
      diagnosticos: diagnosticoDoItem(ctx),
      linhaDoTempo: linhaDoTempo({ fotosItem, auditorias: r?.historico || [], validades, ciclos: ciclosPorCodigo.value.get(codigo) || [], naoVinculado: nv, tarefas, historicoTarefas: tarefasValidade.value.get(codigo) || [], baixas: baixas.value.get(codigo) || [], ocorrencias: ocorrencias.value.filter(o => o.codigo === codigo && LISTAS_RUB.has(o.tipo)), produto: t, custo: custos.value.get(codigo) || 0, hoje: hojeISO() }),
      serieEstoque: fotosItem.map(f => ({ data: f.data, estoque: Number(f.e) || 0 })),
      unidade: t?.unidade || '',
      fotos: fotosItem.length,
      giro: giro.value.find(g => g.codigo === codigo) || null
    }
  }

  // ---------- Alertas de cada tela (até 3, com evidência e o que fazer) ----------
  // { id, tom, icone, titulo, detalhe, evidencia, lista?: { titulo, itens, colunas }, to? }
  const COL_PRODUTO = [{ chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'setor', titulo: 'Setor', tipo: 'categoria', rapido: true }]
  const nomeDe = codigo => estoque.total.value?.get(codigo)?.produto || estoque.indice.value.itens.get(codigo)?.produto || codigo
  const insights = computed(() => {
    const n = fotos.value.length
    const baseFotos = n ? `com base em ${n} fotos diárias do estoque` : 'sem fotos do estoque ainda'
    const r = {}
    // Estoque
    r.estoque = []
    // Recebidos e parados no trânsito há 1+ dia (vem da leitura do saldo por local no RUB).
    const hoje = hojeISO()
    const noTransito = [...produtos.foraDaVenda.value.values()]
      .filter(p => p.transito > 0 && (!p.entradaTransito || diasEntre(p.entradaTransito, hoje) >= 1))
      .map(p => ({ codigo: p.codigo, produto: nomeDe(p.codigo), setor: produtos.produto(p.codigo)?.setor || '', quantidade: p.transito, unidade: p.unidade || '', desde: p.entradaTransito, dias: p.entradaTransito ? diasEntre(p.entradaTransito, hoje) : null, estoqueLoja: Number(produtos.produto(p.codigo)?.estoque) || 0 }))
      .sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0))
    if (noTransito.length) {
      const semNaLoja = noTransito.filter(p => !(p.estoqueLoja > 0)).length
      r.estoque.push({ id: 'transito', tom: semNaLoja ? 'ruim' : 'alerta', icone: 'fas fa-truck-ramp-box', titulo: `${fmt(noTransito.length)} itens recebidos e parados no trânsito`, detalhe: `${oQueE('transito')}${semNaLoja ? ` ${fmt(semNaLoja)} deles estão sem estoque na loja: vendas perdidas até liberar.` : ''} Conferir o recebimento e liberar.`, evidencia: `Saldo por local no RUB, lido em ${formatarDataHora(rub.rub.listas.foraDaVenda?.em)}.`, lista: { titulo: 'Parados no trânsito', itens: noTransito, colunas: [...COL_PRODUTO, { chave: 'quantidade', titulo: 'No trânsito', tipo: 'numero', formato: (v, l) => `${fmt(v, 3)}${l.unidade ? ` ${l.unidade.toLowerCase()}` : ''}` }, { chave: 'desde', titulo: 'Desde', tipo: 'data' }, { chave: 'dias', titulo: 'Dias', tipo: 'numero' }, { chave: 'estoqueLoja', titulo: 'Na loja', tipo: 'numero', formato: v => fmt(v, 3) }] } })
    }
    if (vaiFaltar.value.length) r.estoque.push({ id: 'vai-faltar', tom: 'alerta', icone: 'fas fa-hourglass-end', titulo: `${fmt(vaiFaltar.value.length)} itens vão faltar em até 3 dias`, detalhe: 'Vendem todo dia e o estoque acaba antes da próxima entrada esperada. Confirme pedido ou transferência.', evidencia: `Venda diária pela queda do estoque, ${baseFotos}. ${textoAcerto('vai-faltar')}`, lista: { titulo: 'Vão faltar em até 3 dias', itens: vaiFaltar.value, colunas: [...COL_PRODUTO, { chave: 'estoque', titulo: 'Estoque', tipo: 'numero', formato: v => fmt(v, 3) }, { chave: 'venda', titulo: 'Vende/dia', tipo: 'numero', formato: v => fmt(v, 1) }, { chave: 'cobertura', titulo: 'Dura (dias)', tipo: 'numero', formato: v => fmt(v, 1) }] } })
    const perdaValor = semExplicacao.value.reduce((s, p) => s + p.valor, 0)
    const aConferir = semExplicacao.value.filter(p => p.conferir).length
    const descontadas = semExplicacao.value.filter(p => p.registrada > 0).length
    const notaBaixas = acompanhamento.baixas.length ? ` Já descontadas as baixas registradas no RUB${descontadas ? ` (${fmt(descontadas)} ${descontadas === 1 ? 'item teve' : 'itens tiveram'} parte da queda explicada)` : ''}.` : ''
    const notaConferir = aConferir ? ` ${fmt(aConferir)} ${aConferir === 1 ? 'item teve' : 'itens tiveram'} queda fora do normal (mais de ${FATOR_ATIPICO}× o estoque de costume, como estoque lançado errado e corrigido): ${aConferir === 1 ? 'ficou' : 'ficaram'} fora do valor; confira no RUB.` : ''
    if (semExplicacao.value.length) r.estoque.push({ id: 'sem-explicacao', tom: 'ruim', icone: 'fas fa-user-secret', titulo: `${perdaValor ? real(perdaValor) : `${fmt(semExplicacao.value.length)} itens`} saíram do estoque sem venda`, detalhe: 'Quedas de estoque sem venda e sem compra no período: perda, troca, ajuste ou furto que não aparecem nas baixas.', evidencia: `Últimos 30 dias, ${baseFotos}. Valor pelo ${origemCusto.value} (${fmt(semExplicacao.value.filter(p => p.custoConhecido).length)} de ${fmt(semExplicacao.value.length)} itens com custo conhecido).${notaBaixas}${notaConferir}`, lista: { titulo: 'Saíram sem venda (30 dias)', itens: semExplicacao.value.map(p => ({ ...p, produto: nomeDe(p.codigo) })), colunas: [...COL_PRODUTO, { chave: 'quantidade', titulo: 'Quantidade', tipo: 'numero', formato: v => fmt(v, 3) }, { chave: 'vezes', titulo: 'Vezes', tipo: 'numero' }, { chave: 'valor', titulo: 'Valor', tipo: 'numero', formato: v => (v ? real(v) : '—') }, { chave: 'atipica', titulo: 'Conferir no RUB', tipo: 'numero', formato: v => (v ? `${fmt(v, 3)} fora do normal` : '—'), badge: v => (v ? 'bg-amber-50 text-amber-800' : '') }, { chave: 'ultima', titulo: 'Última', tipo: 'data' }] } })
    const pm = perdaDoMes.value
    if (anomaliaPerdas.value) r.estoque.push({ id: 'perdas-anomalia', tom: 'ruim', icone: 'fas fa-arrow-trend-up', titulo: `Perdas da semana fora do normal: ${real(anomaliaPerdas.value.atual)}`, detalhe: `A média das 3 semanas anteriores foi ${real(anomaliaPerdas.value.media)}. Veja os motivos em Perdas.`, evidencia: 'Baixas do RUB dos últimos 28 dias.', to: { path: '/estoque', query: { aba: 'perdas' } } })
    else if (pm.confiavel) r.estoque.push({ id: 'perda-mes', tom: pm.projetado > pm.anteriores30 * 1.15 ? 'alerta' : 'neutro', icone: 'fas fa-trash-can', titulo: `Perdas devem fechar o mês em ~${real(pm.projetado)}`, detalhe: `Até hoje: ${real(pm.ate)} em ${fmt(pm.baixas)} baixas. Nos 30 dias antes do mês: ${real(pm.anteriores30)}.`, evidencia: `Ritmo de ${pm.diasPassados} de ${pm.diasNoMes} dias do mês, pelas baixas do RUB.`, to: { path: '/estoque', query: { aba: 'perdas' } } })
    // Vencimentos
    r.vencimentos = []
    const valorSobra = venceAntes.value.reduce((s, p) => s + p.valor, 0)
    if (venceAntes.value.length) r.vencimentos.push({ id: 'vence-antes', tom: 'alerta', icone: 'fas fa-calendar-xmark', titulo: `${fmt(venceAntes.value.length)} itens vão vencer antes de vender`, detalhe: `Vendem, mas no ritmo atual não acabam até a validade (próximos 30 dias)${valorSobra ? `: ~${real(valorSobra)} devem vencer` : ''}. Rebaixar ou expor na frente agora.`, evidencia: `Validade × venda diária, ${baseFotos}. ${textoAcerto('vence-antes')}`, lista: { titulo: 'Vão vencer antes de vender', itens: venceAntes.value, colunas: [...COL_PRODUTO, { chave: 'validade', titulo: 'Validade', tipo: 'data' }, { chave: 'dias', titulo: 'Dias', tipo: 'numero' }, { chave: 'estoque', titulo: 'Estoque', tipo: 'numero', formato: v => fmt(v, 3) }, { chave: 'unidade', titulo: 'Un.' }, { chave: 'venda', titulo: 'Vende/dia', tipo: 'numero', formato: v => fmt(v, 1) }, { chave: 'sobra', titulo: 'Vai vencer', tipo: 'numero', formato: v => fmt(v, 1) }] } })
    const semGiro = vencimentos.itens.filter(v => v._prazo === 'ate3' && vendas.value.get(String(v._codigo).trim()) === 0)
    if (semGiro.length) r.vencimentos.push({ id: 'vence-sem-giro', tom: 'ruim', icone: 'fas fa-ban', titulo: `${fmt(semGiro.length)} itens vencem em até 3 dias e não estão vendendo`, detalhe: 'Sem queda de estoque nas últimas fotos: a rebaixa sozinha pode não resolver. Conferir na gôndola.', evidencia: baseFotos, lista: { titulo: 'Vencem logo e não vendem', itens: semGiro.map(v => ({ codigo: v._codigo, produto: v._produto, setor: v._setor, validade: v._validadeISO, estoque: v._estoque })), colunas: [...COL_PRODUTO, { chave: 'validade', titulo: 'Validade', tipo: 'data' }, { chave: 'estoque', titulo: 'Estoque', tipo: 'numero' }] } })
    // Auditorias / Análise
    r.auditorias = []
    const piores = proximaPresenca.value.filter(s => s.acimaDaMeta)
    if (piores.length) r.auditorias.push({ id: 'proxima-presenca', tom: 'alerta', icone: 'fas fa-chart-line', titulo: `Próxima Presença: ${fmt(piores.length)} setores devem passar da meta`, detalhe: piores.slice(0, 3).map(s => `${s.setor.replace(/^\d+\s*-\s*/, '')} ~${fmt(s.previsto, 1)}% (${s.tendencia})`).join(' · '), evidencia: `Média e tendência das últimas ${piores[0].auditorias} Presenças de cada setor. Reforçar a equipe nesses setores.`, lista: { titulo: 'Previsão por setor (próxima Presença)', itens: proximaPresenca.value, colunas: [{ chave: 'setor', titulo: 'Setor' }, { chave: 'previsto', titulo: 'Previsto', tipo: 'numero', formato: v => `${fmt(v, 1)}%` }, { chave: 'ultimo', titulo: 'Último', tipo: 'numero', formato: v => `${fmt(v, 1)}%` }, { chave: 'media', titulo: 'Média', tipo: 'numero', formato: v => `${fmt(v, 1)}%` }, { chave: 'tendencia', titulo: 'Tendência', tipo: 'categoria' }] } })
    if (anomaliasSetor.value.length) {
      const a = anomaliasSetor.value[0]
      r.auditorias.push({ id: 'setor-anomalia', tom: 'ruim', icone: 'fas fa-triangle-exclamation', titulo: `${a.setor.replace(/^\d+\s*-\s*/, '')} fora do normal na última Presença`, detalhe: `${fmt(a.atual, 1)}% pendente, contra ${fmt(a.media, 1)}% de média.${anomaliasSetor.value.length > 1 ? ` Outros: ${anomaliasSetor.value.slice(1, 3).map(x => x.setor.replace(/^\d+\s*-\s*/, '')).join(', ')}.` : ''}`, evidencia: 'Acima da média + 2 desvios das auditorias anteriores do setor.', to: `/auditoria/${a.auditoriaId}` })
    }
    return r
  })

  return { fotos, fotosValidade, ciclos, ocorrencias, nomeProduto, giro, vaiFaltar, venceAntes, perdaDoMes, proximaPresenca, semExplicacao, anomaliasSetor, anomaliaPerdas, acerto, registro, insights, analiseDoItem }
}

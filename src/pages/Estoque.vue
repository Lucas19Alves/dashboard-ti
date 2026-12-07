<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAnaliseEstoque } from '../composables/useAnaliseEstoque'
import { useRelatorio } from '../composables/useRelatorio'
import { LOCAL_NAO_IDENTIFICADO, SEM_LOCAL, TIPOS_PROBLEMA, agruparProblemas, buscarItens, listaConferencia } from '../utils/estoque/problemasEstoque'
import { formatarQuantidade } from '../utils/estoque/estoqueTotal'
import UiTabela from '../components/ui/UiTabela.vue'
import { blocoBarras, blocoTabela } from '../utils/print'
import UiButton from '../components/ui/UiButton.vue'
import UiAcoes from '../components/ui/UiAcoes.vue'
import { GRUPOS, fornecerAcoesDaAba } from '../composables/useAcoes'
import UiEmptyState from '../components/ui/UiEmptyState.vue'
import UiPageHeader from '../components/ui/UiPageHeader.vue'
import UiTabs from '../components/ui/UiTabs.vue'
import ListaProblemasEstoque from '../components/estoque/ListaProblemasEstoque.vue'
import ResolvidosRub from '../components/rub/ResolvidosRub.vue'
import FichaItemEstoque from '../components/estoque/FichaItemEstoque.vue'
import AbaNaoVinculados from '../components/estoque/AbaNaoVinculados.vue'
import AbaEstoqueTotal from '../components/estoque/AbaEstoqueTotal.vue'
import AbaHistoricoEstoque from '../components/estoque/AbaHistoricoEstoque.vue'
import { useEstoqueTotalStore } from '../stores/estoqueTotalStore'
import ImportarEstoqueTotal from '../components/estoque/ImportarEstoqueTotal.vue'
import UiModal from '../components/ui/UiModal.vue'
import { COLUNAS_MOVIMENTACAO_RUB, COLUNAS_PRODUTO_RUB, useListasRub } from '../composables/useListasRub'
import StatCard from '../components/ui/StatCard.vue'
import InsightsTela from '../components/inteligencia/InsightsTela.vue'
import { useRubStore } from '../stores/rubStore'
import { formatarData, formatarDataHora } from '../utils/data'
import { GLOSSARIO, oQueE, explicar } from '../utils/glossario'
import { inteiro, reais, reaisInteiros } from '../utils/formato'

const route = useRoute()
const router = useRouter()
const {
  carregando, indice, total, infoEstoqueTotal, reincidentes, semEstoque, parados, nuncaLidos, insumos, zeradosResolvidos,
  naoVinculados, suspeitos, prioridades, problemasPorCodigo, resumo, limiarReincidencia, minimoReincidenciasRub, reincidenciasPeloRub, limiarParado, locais
} = useAnaliseEstoque()
const mostrarImportar = ref(false)
const fotosEstoque = computed(() => useEstoqueTotalStore().fotos)

// --- Abas (na URL, para o Início e a busca abrirem direto) ---
const ABAS = ['visao', 'estoque-total', 'historico', 'reincidencias', 'falta-gondola', 'sem-estoque', 'negativo', 'parados', 'nunca-lidos', 'insumos', 'nao-vinculados', 'onde-agir', 'perdas']
// Listas do RUB: falta na gôndola e estoque negativo em Problemas; baixas e locais fora da venda em Perdas.
const { temFaltaGondola, temNegativo, temPerdas, faltaGondola, negativo, especiais, totalForaDaVenda, baixas, perdasMotivo, custoPerdas } = useListasRub()
// Perdas por motivo: tabela padrão (busca, filtros, ordem e páginas).
const COLUNAS_PERDAS_MOTIVO = [
  { chave: 'motivo', titulo: 'Motivo', tipo: 'texto' },
  { chave: 'grupo', titulo: 'Grupo', tipo: 'categoria', rapido: true, valor: p => (p.vencimento ? 'Vencimento' : String(p.motivo).split(' - ')[0] || 'Outros') },
  { chave: 'quantidade', titulo: 'Baixas', tipo: 'numero' },
  { chave: 'custo', titulo: 'Custo', tipo: 'numero', formato: v => reais(v) },
  { chave: 'participacao', titulo: '% do total', tipo: 'numero', valor: p => (custoPerdas.value ? (p.custo / custoPerdas.value) * 100 : 0), formato: v => `${Math.round(v)}%` }
]
const aba = ref(ABAS.includes(route.query.aba) ? route.query.aba : 'visao')
watch(() => route.query.aba, v => { if (ABAS.includes(v)) aba.value = v })
watch(aba, v => { if (route.query.aba !== v) router.replace({ query: { ...route.query, aba: v } }) })
// Abas em grupos: a base (planilha e insumos), os problemas e onde agir. As subabas mantêm os
// mesmos endereços (?aba=reincidencias etc.), usados pelo Início e pela busca rápida.
const abas = computed(() => {
  const problemas = [
    { value: 'reincidencias', label: 'Reincidências', badge: resumo.value.reincidentes, icon: TIPOS_PROBLEMA.reincidencia.icone },
    ...(temFaltaGondola.value ? [{ value: 'falta-gondola', label: 'Falta na gôndola', badge: faltaGondola.value.length, icon: 'fas fa-box-open' }] : []),
    { value: 'sem-estoque', label: 'Estoque zerado', badge: resumo.value.semEstoque, icon: TIPOS_PROBLEMA.semEstoque.icone },
    ...(temNegativo.value ? [{ value: 'negativo', label: 'Estoque negativo', badge: negativo.value.length, icon: 'fas fa-minus' }] : []),
    { value: 'parados', label: 'Parados', badge: resumo.value.parados, icon: TIPOS_PROBLEMA.parado.icone },
    ...(total.value ? [{ value: 'nunca-lidos', label: 'Nunca lidos', badge: resumo.value.nuncaLidos, icon: TIPOS_PROBLEMA.nuncaLido.icone }] : []),
    { value: 'nao-vinculados', label: 'Não vinculados', badge: resumo.value.naoVinculados, icon: 'fas fa-link-slash' }
  ]
  const somaProblemas = problemas.reduce((s, p) => s + (Number(p.badge) || 0), 0)
  return [
    { value: 'visao', label: 'Visão geral', icon: 'fas fa-gauge' },
    total.value
      ? { value: 'g-base', label: 'Estoque da loja', icon: 'fas fa-warehouse', itens: [
        { value: 'estoque-total', label: 'Todos os itens', badge: total.value.size, icon: 'fas fa-list' },
        { value: 'insumos', label: 'Insumos', badge: resumo.value.insumos, icon: 'fas fa-box-archive' },
        { value: 'historico', label: 'Histórico', badge: fotosEstoque.value.length || '', icon: 'fas fa-clock-rotate-left' }
      ] }
      : { value: 'estoque-total', label: 'Estoque da loja', icon: 'fas fa-warehouse' },
    { value: 'g-problemas', label: 'Problemas', badge: somaProblemas, icon: 'fas fa-triangle-exclamation', itens: problemas },
    { value: 'onde-agir', label: 'Onde agir', icon: 'fas fa-map-location-dot' },
    ...(temPerdas.value ? [{ value: 'perdas', label: 'Perdas', icon: 'fas fa-trash-can' }] : [])
  ]
})

// --- Ações: as da página e as da aba aberta numa linha só, no cabeçalho ---
const acoesDaAba = fornecerAcoesDaAba()
const acoesCabecalho = computed(() => {
  const daAba = acoesDaAba.value
  const abaTemPrincipal = daAba.some(a => a.nivel === 'principal')
  const daPagina = [
    { id: 'estoque-importar', rotulo: total.value ? 'Atualizar estoque total' : 'Importar estoque total', detalhe: total.value ? `Planilha de ${dataHora(infoEstoqueTotal.value?.importadoEm)}` : '', icone: 'fas fa-file-import', nivel: abaTemPrincipal ? 'menu' : total.value ? 'secundaria' : 'principal', grupo: GRUPOS.dados, termos: 'planilha estoque total importar atualizar', executar: () => { mostrarImportar.value = true } },
    { id: 'estoque-relatorio', rotulo: 'Relatório geral do estoque', icone: 'fas fa-file-pdf', grupo: GRUPOS.exportar, desativado: !temBase.value, termos: 'pdf imprimir relatorio estoque', executar: () => relatorioGeral() }
  ]
  const ondeAgir = aba.value === 'onde-agir'
    ? [{ id: 'estoque-conferencia', rotulo: 'Lista de conferência', detalhe: `Itens por ${CAMPOS.find(c => c.valor === campoGrupo.value).rotulo.toLowerCase()}, para conferir na loja`, icone: 'fas fa-clipboard-list', nivel: 'principal', grupo: GRUPOS.exportar, desativado: !grupos.value.length, termos: 'imprimir conferir checklist corredor local', executar: () => imprimirConferencia() }]
    : []
  return [...ondeAgir, ...daAba, ...daPagina.map(a => (ondeAgir.length && a.nivel === 'principal' ? { ...a, nivel: 'menu' } : a))]
})

// Filtro vindo de "Onde agir" (local, setor ou fornecedor clicado): vale na próxima lista aberta.
const preFiltro = ref([])
let vindoDeOndeAgir = false
watch(aba, () => { if (vindoDeOndeAgir) vindoDeOndeAgir = false; else preFiltro.value = [] })
const temBase = computed(() => indice.value.auditorias > 0)

// --- Ficha do item ---
const fichaCodigo = ref('')
// ?item=codigo (busca rápida) abre a ficha; fechar tira o código do endereço.
watch(() => route.query.item, v => { if (v) fichaCodigo.value = String(v) }, { immediate: true })
watch(fichaCodigo, v => {
  if (!v && route.query.item) {
    const { item, ...query } = route.query
    router.replace({ query })
  }
})
const problemasDoCodigo = codigo => problemasPorCodigo.value.get(codigo) || []

// --- Visão geral ---
const br = iso => formatarData(iso, '—')
const dataHora = iso => formatarDataHora(iso)
const diasPlanilha = computed(() => (infoEstoqueTotal.value?.importadoEm ? Math.floor((Date.now() - Date.parse(infoEstoqueTotal.value.importadoEm)) / 86400000) : null))
// Quatro cartões por tipo de ação. O número é de produtos distintos: o mesmo item em duas listas conta uma vez.
// Ao clicar, abre a divisão (cada parte leva à sua lista em Problemas).
// Como a reincidência é contada, em palavras (cartões e relatório).
const criterioReincidencia = computed(() => (reincidenciasPeloRub.value
  ? `Pendentes em mais de ${minimoReincidenciasRub.value - 1} auditorias nos últimos 6 meses, como no RUB.`
  : `Sem leitura há ${limiarReincidencia.value}+ dias.`))
const distintos = (...listas) => new Set(listas.flat().map(l => String(l?.codigo ?? ''))).size
const cartoes = computed(() => [
  { rotulo: 'Não achados', chave: 'naoAchados', icone: 'fas fa-magnifying-glass', tom: 'red', partes: [
    { aba: 'reincidencias', rotulo: 'Reincidências', itens: reincidentes.value, nota: `${oQueE('reincidencias')} ${criterioReincidencia.value}${resumo.value.custoReincidentes ? `; ${reaisInteiros(resumo.value.custoReincidentes)} em estoque` : ''}.` },
    ...(temFaltaGondola.value ? [{ aba: 'falta-gondola', rotulo: 'Falta na gôndola', itens: faltaGondola.value, nota: oQueE('faltaGondola') }] : [])
  ] },
  { rotulo: 'Saldo errado', chave: 'saldoErrado', icone: 'fas fa-scale-unbalanced', tom: 'amber', partes: [
    { aba: 'sem-estoque', rotulo: 'Estoque zerado na gôndola', itens: semEstoque.value, nota: oQueE('zerados') },
    ...(temNegativo.value ? [{ aba: 'negativo', rotulo: 'Estoque negativo', itens: negativo.value, nota: oQueE('negativo') }] : [])
  ] },
  { rotulo: 'Parados', chave: 'parados', icone: 'fas fa-hourglass-half', tom: 'indigo', partes: [
    { aba: 'parados', rotulo: 'Estoque parado', itens: parados.value, nota: `Têm estoque e estão há ${limiarParado.value}+ dias sem vender.` }
  ] },
  { rotulo: 'Sem local', chave: 'semLocal', icone: 'fas fa-location-dot', tom: 'blue', partes: [
    { aba: 'nao-vinculados', rotulo: 'Não vinculados', itens: naoVinculados.value, nota: `${oQueE('naoVinculados')}${suspeitos.value.length ? ` Mais ${inteiro(suspeitos.value.length)} com vínculo suspeito (lidos em outro local).` : ''}` },
    ...(total.value ? [{ aba: 'nunca-lidos', rotulo: 'Nunca lidos', itens: nuncaLidos.value, nota: oQueE('nuncaLidos') }] : [])
  ] }
].map(c => ({ ...c, valor: distintos(...c.partes.map(p => p.itens)), descricao: oQueE(c.chave), explicacao: explicar(c.chave), contagem: c.partes.map(p => `${inteiro(p.itens.length)} ${p.rotulo.toLowerCase()}`).join(' · ') })))

// --- Insumos (setor Outros): só consulta, fora das listas de problemas ---
const COLUNAS_INSUMOS = [
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'classe', titulo: 'Classe', tipo: 'categoria', rapido: true },
  { chave: 'fornecedor', titulo: 'Fornecedor', tipo: 'categoria', rapido: true },
  { chave: 'estoque', titulo: 'Estoque', tipo: 'numero', formato: (v, i) => formatarQuantidade(v, i.unidade) },
  { chave: 'indisponivel', titulo: 'Indisponível', tipo: 'numero', formato: (v, i) => (v ? formatarQuantidade(v, i.unidade) : '—') },
  { chave: 'diasSemVenda', titulo: 'Dias sem venda', tipo: 'numero' },
  { chave: 'ultimaVenda', titulo: 'Última venda', tipo: 'data' },
  { chave: 'ultimaCompra', titulo: 'Última compra', tipo: 'data' },
  { chave: 'local', titulo: 'Local', tipo: 'categoria', rapido: true },
  { chave: 'gerenciado', titulo: 'Gerenciado', tipo: 'booleano' },
  { chave: 'ranking', titulo: 'Ranking de vendas', tipo: 'numero', oculta: true }
]
const ATALHOS_INSUMOS = [
  { rotulo: 'Sem venda há 30+ dias', icone: 'fas fa-hourglass-half', condicoes: [{ chave: 'diasSemVenda', op: 'maiorIgual', valor: '30' }] },
  { rotulo: 'Comprados nos últimos 30 dias', icone: 'fas fa-truck', condicoes: [{ chave: 'ultimaCompra', op: 'ultimos', valor: '30' }] }
]

// --- Onde agir (tabela padrão; cada número abre a lista filtrada) ---
const cartaoAberto = ref(null)
const abrirCartao = (c) => {
  if (c.partes.length === 1) aba.value = c.partes[0].aba
  else cartaoAberto.value = c
}
const irParaParte = (p) => { cartaoAberto.value = null; aba.value = p.aba }

// --- Onde agir ---
const campoGrupo = ref('local')
const CAMPOS = [{ valor: 'local', rotulo: 'Local' }, { valor: 'setor', rotulo: 'Setor' }, { valor: 'fornecedor', rotulo: 'Fornecedor' }]
const listasProblemas = () => ({ reincidentes: reincidentes.value, semEstoque: semEstoque.value, parados: parados.value, nuncaLidos: nuncaLidos.value, naoVinculados: naoVinculados.value, suspeitos: suspeitos.value })
const grupos = computed(() => agruparProblemas(listasProblemas(), campoGrupo.value))
// Vínculos do RUB carregados (de onde vem o local de quem não aparece nas auditorias).
const rubStore = useRubStore()
const vinculosRub = computed(() => {
  const linhas = rubStore.lista('vinculos')
  return { linhas: linhas.length, produtos: new Set(linhas.map(l => String(l.CODIGO ?? '').trim()).filter(Boolean)).size, locais: new Set(linhas.map(l => l.LOCAL)).size, todosLocais: linhas.length > 0 && 'PEGA' in linhas[0], em: rubStore.listas.vinculos?.em || null }
})
const COLUNAS_GRUPO = [
  { chave: 'reincidentes', rotulo: 'Reincidências', aba: 'reincidencias', cor: 'bg-red-500' },
  { chave: 'semEstoque', rotulo: 'Zerados', aba: 'sem-estoque', cor: 'bg-amber-400' },
  { chave: 'parados', rotulo: 'Parados', aba: 'parados', cor: 'bg-indigo-400' },
  { chave: 'nuncaLidos', rotulo: 'Nunca lidos', aba: 'nunca-lidos', cor: 'bg-cyan-500' },
  { chave: 'naoVinculados', rotulo: 'Não vinc.', aba: 'nao-vinculados', cor: 'bg-blue-400' },
  { chave: 'suspeitos', rotulo: 'Suspeitos', aba: 'nao-vinculados', cor: 'bg-slate-400' }
]
// Grupos que não são um local/setor/fornecedor de verdade (aparecem em itálico, com a explicação).
const GRUPOS_ESPECIAIS = {
  [SEM_LOCAL]: 'Itens da lista de não vinculados sem local sugerido: não têm local vinculado no sistema.',
  [LOCAL_NAO_IDENTIFICADO]: 'Itens que têm local no sistema, mas ele não aparece nas auditorias, nos vínculos do RUB nem na planilha de validades. A atualização pelo RUB traz os vínculos de cada local e resolve isso.',
  'Não informado': 'Itens sem esse dado nas planilhas.'
}
const irPara = (campo, chave, destino) => {
  preFiltro.value = destino !== 'nao-vinculados' && chave !== SEM_LOCAL && chave !== 'Não informado' ? [{ chave: campo, op: 'em', valor: [chave] }] : []
  vindoDeOndeAgir = true
  aba.value = destino
}
const colunasGrupo = computed(() => [
  { chave: 'chave', titulo: CAMPOS.find(c => c.valor === campoGrupo.value).rotulo, tipo: 'texto' },
  ...COLUNAS_GRUPO.filter(c => !(c.chave === 'suspeitos' && campoGrupo.value === 'fornecedor')).map(c => ({ chave: c.chave, titulo: c.rotulo, tipo: 'numero' })),
  { chave: 'custo', titulo: 'Valor em falta', tipo: 'numero', formato: v => (v ? reaisInteiros(v) : '—') },
  { chave: 'total', titulo: 'Total', tipo: 'numero' }
])

// --- Lista de conferência: os itens de cada grupo do "Onde agir", para conferir na loja ---
// Cada local/setor/fornecedor é uma seção do relatório (dá para escolher quais imprimir).
const COLS_CONFERENCIA = [
  { chave: 'ok', titulo: '✓' }, { chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'local', titulo: 'Local' },
  { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right' }, { chave: 'problema', titulo: 'Problema' }, { chave: 'fazer', titulo: 'O que fazer' }, { chave: 'anotacao', titulo: 'Anotação' }
]
const imprimirConferencia = () => {
  const rotulo = CAMPOS.find(c => c.valor === campoGrupo.value).rotulo.toLowerCase()
  const lista = listaConferencia(listasProblemas(), campoGrupo.value)
  const totalItens = lista.reduce((s, g) => s + g.itens.length, 0)
  abrirRelatorio({
    id: `estoque-conferencia-${campoGrupo.value}`,
    titulo: 'Lista de conferência do estoque',
    subtitulo: `Por ${rotulo} · ${formatarData(new Date())}`,
    contexto: [
      { rotulo: 'Itens', valor: `${inteiro(totalItens)} em ${inteiro(lista.length)} ${rotulo === 'local' ? 'locais' : rotulo + 'es'}` },
      { rotulo: 'Problemas', valor: 'reincidências, estoque zerado, parados, nunca lidos, não vinculados e vínculos suspeitos' },
      { rotulo: 'Como usar', valor: 'marque ✓ no que conferiu e anote o que achou (onde estava, quantidade, ajuste feito)' }
    ],
    assinaturaPadrao: true,
    secoes: lista.map((g, i) => ({
      id: g.chave,
      titulo: `${g.chave} (${g.itens.length} ${g.itens.length === 1 ? 'item' : 'itens'})`,
      padrao: i < 20,
      gerar: () => blocoTabela({
        colunas: COLS_CONFERENCIA,
        linhas: g.itens.map(l => ({
          ok: '☐', codigo: l.codigo, produto: l.produto, local: l.local || '—',
          estoque: l.estoque === null ? '—' : formatarQuantidade(l.estoque, l.unidade),
          problema: l.problemas.join(' · '), fazer: l.oQueFazer.join(' / '), anotacao: ''
        }))
      })
    }))
  })
}

// --- Consultar item (barra sempre visível acima das abas) ---
const termo = ref('')
const resultados = computed(() => buscarItens(indice.value, termo.value, 30, total.value, locais.value))
const buscaAberta = ref(false)
const campoBusca = ref(null)
const abrirResultado = (r) => { fichaCodigo.value = r.codigo; buscaAberta.value = false }
// Fecha a lista ao sair do campo (o clique num resultado usa mousedown, antes de o campo perder o foco).
const fecharBusca = () => setTimeout(() => { buscaAberta.value = false }, 120)
// ?aba=consultar (endereço antigo e busca rápida): visão geral com o cursor na busca.
const irParaBusca = () => { aba.value = 'visao'; campoBusca.value?.focus() }
onMounted(() => { if (route.query.aba === 'consultar') irParaBusca() })
watch(() => route.query.aba, v => { if (v === 'consultar') irParaBusca() })
const codigosNaoVinculados = computed(() => new Set(naoVinculados.value.map(i => i.codigo)))

// --- Relatório geral ---
const { abrir: abrirRelatorio } = useRelatorio()
const COLS = [
  { chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'local', titulo: 'Local' },
  { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right' }, { chave: 'situacao', titulo: 'Situação' }, { chave: 'diagnostico', titulo: 'O que fazer' }
]
const linhasRel = (lista, situacao) => lista.map(l => ({ codigo: l.codigo, produto: l.produto, local: l.local || l.sugerido || 'não identificado', estoque: formatarQuantidade(l.estoque, l.unidade), situacao: situacao(l), diagnostico: l.diagnostico }))
const relatorioGeral = () => abrirRelatorio({
  id: 'estoque-geral',
  titulo: 'Relatório de estoque',
  subtitulo: `Situação em ${formatarData(new Date())}`,
  contexto: [
    { rotulo: 'Auditorias de Presença e Ruptura', valor: `${indice.value.auditorias} (${br(indice.value.primeiraData)} a ${br(indice.value.ultimaData)})` },
    ...(total.value ? [{ rotulo: 'Estoque total', valor: `${inteiro(total.value.size)} itens, planilha de ${dataHora(infoEstoqueTotal.value?.importadoEm)}` }] : []),
    { rotulo: 'Reincidência', valor: criterioReincidencia.value },
    { rotulo: 'Parado a partir de', valor: `${limiarParado.value} dias sem venda` }
  ],
  indicadores: cartoes.value.map(c => ({ rotulo: c.rotulo, valor: inteiro(c.valor), detalhe: `${c.descricao} (${c.contagem})`, tom: c.valor ? 'alerta' : 'bom' })),
  assinaturaPadrao: true,
  secoes: [
    { id: 'locais', titulo: 'Locais com mais problemas', descricao: 'Soma de reincidências, zerados, parados, fora das auditorias e não vinculados por local.', padrao: true, gerar: () => blocoBarras({ titulo: 'Problemas por local (até 15)', barras: agruparProblemas({ ...listasProblemas(), suspeitos: [] }, 'local').slice(0, 15).map(g => ({ rotulo: g.chave, valor: g.total })) }) },
    { id: 'reincidencias', titulo: `Reincidências (${reincidentes.value.length})`, descricao: `${oQueE('reincidencias')} ${criterioReincidencia.value}`, padrao: true, gerar: () => blocoTabela({ colunas: COLS, linhas: linhasRel(reincidentes.value, l => (l.origem === 'RUB' ? `pendente em ${l.vezes} auditorias (6 meses)` : `${l.dias} dias sem leitura${l.saiuDaAuditoria ? ', saiu da auditoria' : ''}`)) }) || '<p class="nota">Nenhuma reincidência.</p>' },
    { id: 'zerados', titulo: `Estoque zerado na gôndola (${semEstoque.value.length})`, descricao: `${oQueE('zerados')} ${GLOSSARIO.zerados.oQueFazer}`, padrao: true, gerar: () => blocoTabela({ colunas: COLS, linhas: linhasRel(semEstoque.value, l => `zerado em ${l.vezes} auditoria(s)`) }) || '<p class="nota">Nenhum item.</p>' },
    { id: 'parados', titulo: `Estoque parado (${parados.value.length})`, descricao: `${oQueE('parados')} A partir de ${limiarParado.value} dias sem venda.`, padrao: true, gerar: () => blocoTabela({ colunas: COLS, linhas: linhasRel(parados.value, l => `${l.dias} dias sem venda`) }) || '<p class="nota">Nenhum item.</p>' },
    ...(total.value ? [{ id: 'nunca-lidos', titulo: `Nunca lidos (${nuncaLidos.value.length})`, descricao: 'Itens com estoque, comprados antes da última Presença, que nunca apareceram nas auditorias e não estão na lista de não vinculados. Insumos ficam de fora.', padrao: true, gerar: () => blocoTabela({ colunas: COLS, linhas: linhasRel(nuncaLidos.value, l => (l.diasSemVenda === null ? 'sem venda registrada' : `sem venda há ${l.diasSemVenda} d`)) }) || '<p class="nota">Nenhum item.</p>' }] : [])
  ]
})
</script>

<template>
  <div class="ui-page">
    <UiPageHeader title="Estoque" subtitle="Itens que somem da gôndola, estoque que não bate com o sistema, produtos parados e itens sem local. A planilha de estoque total é a base; auditorias, validades e não vinculados completam cada item.">
      <template #actions>
        <UiAcoes :acoes="acoesCabecalho" contexto="Estoque" />
      </template>
    </UiPageHeader>

    <!-- Consultar item: sempre visível -->
    <div class="relative" @keydown.esc="termo = ''; buscaAberta = false">
      <label for="estoque-consultar" class="sr-only">Consultar item</label>
      <div class="ui-card flex items-center gap-2.5 px-4 py-2.5 focus-within:ring-2 focus-within:ring-blue-500">
        <i class="fas fa-magnifying-glass text-slate-400" aria-hidden="true"></i>
        <input id="estoque-consultar" ref="campoBusca" v-model="termo" type="search" autocomplete="off" class="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400" placeholder="Consultar item: código ou nome do produto (ex.: 100245 ou CAFE)" @focus="buscaAberta = true" @input="buscaAberta = true" @blur="fecharBusca" @keydown.enter.prevent="resultados[0] && abrirResultado(resultados[0])" />
        <button v-if="termo" type="button" class="text-slate-400 hover:text-slate-700" aria-label="Limpar a busca" @mousedown.prevent="termo = ''"><i class="fas fa-xmark"></i></button>
      </div>
      <div v-if="buscaAberta && termo.trim().length >= 2" class="ui-card absolute inset-x-0 top-full z-30 mt-1 max-h-[26rem] overflow-y-auto shadow-lg">
        <p v-if="!resultados.length" class="px-4 py-6 text-center text-sm text-slate-500">Nenhum item encontrado{{ total ? ' nas auditorias nem no estoque total' : ' nas auditorias' }}.</p>
        <ul v-else class="divide-y divide-slate-100">
          <li v-for="r in resultados" :key="r.codigo">
            <button type="button" class="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-slate-50" @mousedown.prevent="abrirResultado(r)">
              <span class="min-w-0"><span class="block truncate text-sm font-semibold text-slate-900">{{ r.produto }}</span><span class="text-xs text-slate-500">{{ r.codigo }}, {{ r.local || (codigosNaoVinculados.has(r.codigo) ? 'sem local (não vinculado)' : 'local não identificado') }}, {{ r.setor }}</span></span>
              <span class="flex flex-wrap items-center gap-1.5">
                <span v-for="p in problemasDoCodigo(r.codigo)" :key="p.tipo" class="ui-badge border-amber-200 bg-amber-50 text-[0.6875rem] text-amber-800">{{ TIPOS_PROBLEMA[p.tipo].curto }}</span>
                <span class="text-xs text-slate-500">{{ formatarQuantidade(r.estoque, r.unidade) }} em estoque · última leitura {{ r.ultimaLeitura ? br(r.ultimaLeitura) : 'nunca' }}</span>
              </span>
            </button>
          </li>
        </ul>
      </div>
    </div>

    <UiTabs v-model="aba" :items="abas" sticky />

    <!-- Visão geral -->
    <template v-if="aba === 'visao'">
      <div v-if="!total" class="flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <i class="fas fa-warehouse text-blue-600"></i>
        <p class="min-w-0 flex-1">Importe a planilha de <b>estoque total</b> da loja: as listas passam a usar o estoque e os dias sem venda dela, entram os itens que não aparecem nas auditorias e somem os que já zeraram.</p>
        <UiButton size="sm" @click="mostrarImportar = true"><i class="fas fa-file-import"></i>Importar</UiButton>
      </div>
      <div v-else-if="diasPlanilha >= 2" class="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <i class="fas fa-clock text-amber-600"></i>
        <p class="min-w-0 flex-1">A planilha de estoque total é de {{ dataHora(infoEstoqueTotal?.importadoEm) }} ({{ diasPlanilha }} dias). Importe a de hoje para o estoque bater com o sistema.</p>
        <UiButton size="sm" variant="secondary" @click="mostrarImportar = true"><i class="fas fa-rotate"></i>Atualizar</UiButton>
      </div>
      <UiEmptyState v-if="carregando && !temBase" title="Carregando os itens das auditorias" description="Leva só um instante. As análises aparecem assim que os itens chegarem." icon="fas fa-spinner fa-spin" />
      <UiEmptyState v-else-if="!temBase" title="Sem auditorias de Presença ou Ruptura" description="As análises de estoque usam as auditorias de Presença e Ruptura. Importe auditorias para ver reincidências, estoque zerado e parados." icon="fas fa-boxes-stacked">
        <template #actions><UiButton to="/auditorias"><i class="fas fa-clipboard-check"></i>Ir para Auditorias</UiButton></template>
      </UiEmptyState>
      <template v-else>
        <!-- 4 cartões por tipo de ação (painel e RUB juntos, sem repetir item); cada um abre a sua divisão. -->
        <section class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumo">
          <StatCard v-for="c in cartoes" :key="c.rotulo" :title="c.rotulo" :value="inteiro(c.valor)" :description="c.descricao" :icon="c.icone" :tone="c.valor ? c.tom : 'green'" @abrir="abrirCartao(c)" />
        </section>
        <InsightsTela tela="estoque" />
        <UiModal v-if="cartaoAberto" :title="cartaoAberto.rotulo" :subtitle="`${inteiro(cartaoAberto.valor)} produtos distintos`" width="max-w-lg" @close="cartaoAberto = null">
          <p class="mb-3 text-sm text-slate-600">{{ cartaoAberto.explicacao }} <span class="text-slate-500">Um item que está em duas listas conta uma vez no total.</span></p>
          <ul class="divide-y divide-slate-100 rounded-xl border border-slate-200">
            <li v-for="p in cartaoAberto.partes" :key="p.aba">
              <button type="button" class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50" @click="irParaParte(p)">
                <span><span class="block text-sm font-semibold text-slate-900">{{ p.rotulo }}</span><span class="block text-xs text-slate-500">{{ p.nota }}</span></span>
                <span class="flex items-center gap-2 text-lg font-semibold tabular-nums text-slate-900">{{ inteiro(p.itens.length) }}<i class="fas fa-chevron-right text-xs text-slate-300" aria-hidden="true"></i></span>
              </button>
            </li>
          </ul>
        </UiModal>

        <div class="space-y-3">
          <section class="space-y-3">
            <div class="flex items-end justify-between gap-2">
              <div>
                <h2 class="text-lg font-semibold text-slate-900">Mais graves</h2>
                <p class="text-xs text-slate-500">Os itens mais graves de todas as listas: reincidências, estoque zerado, parados{{ total ? ' e nunca lidos' : '' }}.</p>
              </div>
              <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="campoGrupo = 'local'; aba = 'onde-agir'">Ver por local, setor ou fornecedor</button>
            </div>
            <ListaProblemasEstoque :linhas="prioridades" compacto :limite="10" vazio="Nenhum problema de estoque." @abrir="fichaCodigo = $event" />
          </section>

          <details class="ui-card px-5 py-3 text-sm leading-relaxed text-slate-600">
              <summary class="cursor-pointer text-xs font-semibold text-slate-500"><i class="fas fa-circle-info mr-1" aria-hidden="true"></i>De onde vêm estes números</summary>
              <p class="mt-1"><b class="text-slate-800">Vínculos do RUB:</b> <template v-if="vinculosRub.linhas">{{ inteiro(vinculosRub.produtos) }} produtos em {{ inteiro(vinculosRub.locais) }} locais{{ vinculosRub.todosLocais ? ' (todos os locais ativos)' : ' (só locais de venda: atualize pelo RUB)' }}, de {{ dataHora(vinculosRub.em) }}. É de onde vem o local de quem não aparece nas auditorias.</template><template v-else>ainda não vieram. Atualize pelo RUB para cada item ter o local em que está vinculado.</template></p>
              <p v-if="total" class="mt-1"><b class="text-slate-800">Estoque total:</b> {{ inteiro(total.size) }} itens da planilha de {{ dataHora(infoEstoqueTotal?.importadoEm) }}. Só entram os itens dela, com o estoque e os dias sem venda dela.</p>
              <p class="mt-1">{{ indice.auditorias }} auditorias de Presença e Ruptura, de {{ br(indice.primeiraData) }} a {{ br(indice.ultimaData) }}. Leituras e local vêm dos itens que apareceram desde a última Presença ({{ br(indice.inicioCiclo) }}).</p>
              <p class="mt-2">"Lido não pertence" não conta como leitura: o local vinculado continuou vazio.</p>
          </details>
        </div>
      </template>
    </template>

    <!-- Estoque da loja -->
    <AbaEstoqueTotal v-else-if="aba === 'estoque-total'" @abrir="fichaCodigo = $event" @importar="mostrarImportar = true" />

    <!-- Histórico do estoque -->
    <AbaHistoricoEstoque v-else-if="aba === 'historico'" @abrir="fichaCodigo = $event" @importar="mostrarImportar = true" />

    <!-- Reincidências -->
    <section v-else-if="aba === 'reincidencias'" class="space-y-4">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <p v-if="reincidenciasPeloRub" class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Os mesmos itens da tela <b>Reincidências</b> das auditorias de Presença do RUB: produtos ativos que ficaram pendentes (não foram achados no local) em mais de {{ minimoReincidenciasRub - 1 }} auditorias nos últimos 6 meses. Presença e Ruptura contam cada uma, então "mais de 2" quer dizer pendente em mais de uma semana. O painel completa cada item com o local, onde ele foi achado e o que fazer.</p>
        <p v-else class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Itens com estoque que não são lidos nas auditorias de Presença ou Ruptura há {{ limiarReincidencia }} dias ou mais. Ou o produto não está no local (depósito, outro local), ou o estoque do sistema não existe.<template v-if="total"> Entram também os que têm estoque na planilha e saíram da auditoria (não estão na última Presença), qualquer que seja o tempo sem leitura.</template></p>
        <label v-if="reincidenciasPeloRub"><span class="ui-label">Pendente em</span>
          <select v-model.number="minimoReincidenciasRub" class="ui-input"><option :value="3">mais de 2 auditorias (como no RUB)</option><option :value="5">mais de 4 auditorias</option><option :value="9">mais de 8 auditorias</option></select>
        </label>
        <label v-else><span class="ui-label">Sem leitura há</span>
          <select v-model.number="limiarReincidencia" class="ui-input"><option :value="14">14+ dias</option><option :value="21">21+ dias</option><option :value="30">30+ dias</option><option :value="60">60+ dias</option></select>
        </label>
      </div>
      <ListaProblemasEstoque id="estoque-reincidencias" titulo="Reincidências de estoque" :linhas="reincidentes" :filtros-iniciais="preFiltro" :vazio="carregando ? 'Carregando os itens das auditorias...' : temBase ? 'Nenhum item com estoque sem leitura nesse período.' : 'Importe auditorias de Presença ou Ruptura.'" @abrir="fichaCodigo = $event" />
    </section>

    <!-- Falta na gôndola (RUB) -->
    <section v-else-if="aba === 'falta-gondola'" class="space-y-4">
      <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Itens com estoque no depósito e nada na área de venda, segundo o RUB. Os que mais vendem aparecem primeiro: abastecer a gôndola. Insumos (setor Outros) ficam de fora.</p>
      <UiTabela id="estoque-falta-gondola" titulo="Falta na gôndola" :itens="faltaGondola" :colunas="COLUNAS_PRODUTO_RUB" chave-item="codigo" clicavel vazio="Nenhum item com estoque só no depósito." @linha="fichaCodigo = $event.codigo" />
      <ResolvidosRub tipo="faltaGondola" titulo="Abastecidos nos últimos 30 dias" @abrir="fichaCodigo = $event" />
    </section>

    <!-- Estoque negativo (RUB) -->
    <section v-else-if="aba === 'negativo'" class="space-y-4">
      <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Produtos com saldo abaixo de zero no sistema: erro de inventário (venda sem entrada lançada, troca de código, contagem errada). Conferir e ajustar no RUB.</p>
      <UiTabela id="estoque-negativo" titulo="Estoque negativo" :itens="negativo" :colunas="COLUNAS_PRODUTO_RUB" :ordem-inicial="{ chave: 'estoque', direcao: 'asc' }" chave-item="codigo" clicavel vazio="Nenhum produto com estoque negativo." @linha="fichaCodigo = $event.codigo" />
      <ResolvidosRub tipo="negativo" titulo="Corrigidos nos últimos 30 dias" @abrir="fichaCodigo = $event" />
    </section>

    <!-- Estoque zerado -->
    <section v-else-if="aba === 'sem-estoque'" class="space-y-4">
      <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Itens lidos na gôndola na última auditoria, mas com estoque zerado no sistema. Normalmente é nota de entrada não lançada ou ajuste errado: o item some das próximas auditorias e da reposição automática.<template v-if="total"> Continuam fora da planilha de estoque total (zerados).</template></p>
      <p v-if="zeradosResolvidos" class="text-xs text-emerald-700"><i class="fas fa-check mr-1"></i>{{ inteiro(zeradosResolvidos) }} {{ zeradosResolvidos === 1 ? 'item saiu' : 'itens saíram' }} da lista: a planilha de estoque total já mostra estoque (entrada lançada depois da auditoria).</p>
      <ListaProblemasEstoque id="estoque-zerados" titulo="Estoque zerado na gôndola" :linhas="semEstoque" :filtros-iniciais="preFiltro" vazio="Nenhum item lido com estoque zerado." @abrir="fichaCodigo = $event" />
    </section>

    <!-- Parados -->
    <section v-else-if="aba === 'parados'" class="space-y-4">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Itens com estoque e sem venda há {{ limiarParado }} dias ou mais, cruzados com as validades importadas. Os que vencem logo aparecem primeiro.<template v-if="total"> Com a planilha de estoque total, entram todos os itens da loja, também os que não aparecem nas auditorias.</template></p>
        <label><span class="ui-label">Sem venda há</span>
          <select v-model.number="limiarParado" class="ui-input"><option :value="30">30+ dias</option><option :value="60">60+ dias</option><option :value="90">90+ dias</option></select>
        </label>
      </div>
      <ListaProblemasEstoque id="estoque-parados" titulo="Estoque parado" :linhas="parados" :filtros-iniciais="preFiltro" vazio="Nenhum item parado nesse período." @abrir="fichaCodigo = $event" />
    </section>

    <!-- Nunca lidos -->
    <section v-else-if="aba === 'nunca-lidos'" class="space-y-4">
      <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Itens com estoque na planilha que nunca apareceram em nenhuma auditoria de Presença ou Ruptura, embora tenham sido comprados antes da última Presença ({{ br(indice.inicioCiclo) }}). Ficam de fora: os que chegaram depois da última auditoria (ainda não houve como ler), os da lista de não vinculados (aba Não vinculados) e os insumos.</p>
      <ListaProblemasEstoque id="estoque-nunca-lidos" titulo="Nunca lidos" :linhas="nuncaLidos" :filtros-iniciais="preFiltro" :vazio="indice.auditorias ? 'Todos os itens com estoque já apareceram nas auditorias.' : 'Importe auditorias de Presença para cruzar com a planilha.'" @abrir="fichaCodigo = $event" />
    </section>

    <!-- Insumos -->
    <section v-else-if="aba === 'insumos'" class="space-y-4">
      <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Itens do setor Outros (sacolas, bobinas, pallets, tabloides, material de uso da loja). Não entram na auditoria e ficam fora das listas de reincidência, parados, nunca lidos e não vinculados. Aqui dá para acompanhar o estoque e o consumo deles.</p>
      <UiTabela id="estoque-insumos" titulo="Insumos" :itens="insumos" :colunas="COLUNAS_INSUMOS" :atalhos="ATALHOS_INSUMOS" :ordem-inicial="{ chave: 'estoque', direcao: 'desc' }" chave-item="codigo" clicavel vazio="Nenhum insumo na planilha de estoque total." @linha="fichaCodigo = $event.codigo" />
    </section>

    <!-- Não vinculados -->
    <AbaNaoVinculados v-else-if="aba === 'nao-vinculados'" />

    <!-- Onde agir -->
    <section v-else-if="aba === 'onde-agir'" class="space-y-4">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Problemas somados por {{ CAMPOS.find(c => c.valor === campoGrupo).rotulo.toLowerCase() }}. Clique num número para ver os itens.</p>
        <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group">
          <button v-for="c in CAMPOS" :key="c.valor" type="button" class="rounded-md px-3 py-1.5 text-sm font-medium transition" :class="campoGrupo === c.valor ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'" @click="campoGrupo = c.valor">{{ c.rotulo }}</button>
        </div>
      </div>
      <UiTabela :id="`estoque-onde-agir-${campoGrupo}`" :key="campoGrupo" :titulo="`Problemas por ${CAMPOS.find(c => c.valor === campoGrupo).rotulo.toLowerCase()}`" :itens="grupos" :colunas="colunasGrupo" :ordem-inicial="{ chave: 'total', direcao: 'desc' }" chave-item="chave" :agrupavel="false" vazio="Nenhum problema encontrado.">
        <template #celula-chave="{ item: g }">
          <span v-if="GRUPOS_ESPECIAIS[g.chave]" class="italic text-slate-500" :title="GRUPOS_ESPECIAIS[g.chave]"><i class="fas fa-circle-question mr-1 text-[0.6875rem] text-slate-400"></i>{{ g.chave }}</span>
          <span v-else>{{ g.chave }}</span>
        </template>
        <template v-for="c in COLUNAS_GRUPO" :key="c.chave" #[`celula-${c.chave}`]="{ item: g }">
          <button v-if="g[c.chave]" type="button" class="rounded px-1.5 font-semibold text-blue-700 hover:bg-blue-50 hover:underline" @click="irPara(campoGrupo, g.chave, c.aba)">{{ inteiro(g[c.chave]) }}</button>
          <span v-else class="text-slate-300">0</span>
        </template>
      </UiTabela>
    </section>

    <!-- Perdas (RUB): todas as baixas, por motivo, inclusive vencimento; e o que está fora da venda -->
    <section v-else-if="aba === 'perdas'" class="space-y-4">
      <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">Baixas dos últimos 30 dias no RUB (movimentações internas), por motivo, inclusive as por vencimento: <b class="text-slate-800">{{ reais(custoPerdas) }}</b> em {{ inteiro(baixas.length) }} baixas.</p>
      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <section class="ui-card p-4">
          <h2 class="mb-2 text-sm font-semibold text-slate-900">Por motivo</h2>
          <UiTabela id="estoque-perdas-motivo" titulo="Perdas por motivo" :itens="perdasMotivo" :colunas="COLUNAS_PERDAS_MOTIVO" :ordem-inicial="{ chave: 'custo', direcao: 'desc' }" chave-item="motivo" :tamanho-pagina="10" :agrupavel="false" vazio="Nenhuma baixa nos últimos 30 dias." />
        </section>
        <section v-if="especiais.length" class="ui-card p-4">
          <h2 class="text-sm font-semibold text-slate-900">Fora da venda: {{ inteiro(totalForaDaVenda) }} produtos</h2>
          <p class="text-xs text-slate-500">Com estoque em locais fora da área de venda. Conferir se voltam para a venda ou viram baixa.</p>
          <ul class="mt-2 divide-y divide-slate-100 text-sm">
            <li v-for="e in especiais" :key="e.local" class="flex justify-between py-1.5" :title="e.dica"><span class="text-slate-700">{{ e.local }}</span><b class="tabular-nums text-slate-900">{{ inteiro(e.produtos) }}</b></li>
          </ul>
        </section>
      </div>
      <UiTabela id="estoque-perdas" titulo="Baixas dos últimos 30 dias" :itens="baixas" :colunas="COLUNAS_MOVIMENTACAO_RUB" :ordem-inicial="{ chave: 'inicio', direcao: 'desc' }" chave-item="numero" vazio="Nenhuma baixa." />
      <ResolvidosRub tipo="transito" titulo="Liberados do trânsito nos últimos 30 dias" @abrir="fichaCodigo = $event" />
    </section>


    <ImportarEstoqueTotal v-if="mostrarImportar" @close="mostrarImportar = false" />
    <FichaItemEstoque v-if="fichaCodigo" :codigo="fichaCodigo" :indice="indice" :problemas="problemasDoCodigo(fichaCodigo)" @close="fichaCodigo = ''" />
  </div>
</template>

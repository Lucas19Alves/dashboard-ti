<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useVencimentosStore } from '../../stores/vencimentosStore'
import { abrirTutorial } from '../../composables/useTutorial'
import { usePaleta } from '../../composables/usePaleta'
import { exportarBackupJson } from '../../utils/backup/backup'
import { useAparencia } from '../../composables/useAparencia'
import { correspondeBusca, formatarDataBR } from '../../utils/busca'
import { acoesDaTela, executarAcao } from '../../composables/useAcoes'
import { interpretarBusca, dataCorresponde, auditoriasCandidatas, localCorresponde, removerToken } from '../../utils/buscaRapida'
import { codigoDoItem, codigoLocal, produtoDoItem, setorDoItem } from '../../utils/auditoria/itemAuditoria'
import { hojeISO } from '../../utils/data'

const router = useRouter()
const auditoriasStore = useAuditoriasStore()
const vencStore = useVencimentosStore()
const { aberta, abrir, fechar, alternar } = usePaleta()

const consulta = ref('')
const indiceAtivo = ref(0)
const campo = ref(null)
const lista = ref(null)

// Consulta interpretada: data, tipo, situação, local, código e texto livre (utils/buscaRapida.js).
const busca = computed(() => interpretarBusca(consulta.value, hojeISO()))
const textoLivre = computed(() => busca.value.livre.join(' '))
const temFiltros = computed(() => busca.value.filtros.length > 0)

// A busca nos itens das auditorias (milhares de linhas) espera uma pausa curta na digitação.
const consultaConteudo = ref(busca.value)
let esperaConteudo = null
watch(busca, valor => {
  clearTimeout(esperaConteudo)
  esperaConteudo = setTimeout(() => { consultaConteudo.value = valor }, 120)
})

// --- Recentes: o que foi aberto pela busca (só itens com rota), salvos neste navegador ---
const CHAVE_RECENTES = 'paleta-recentes'
const lerRecentes = () => {
  try { return JSON.parse(localStorage.getItem(CHAVE_RECENTES) || '[]').slice(0, 6) } catch { return [] }
}
const recentes = ref(lerRecentes())
const lembrar = (item) => {
  if (!item.rota) return
  const novo = { id: item.id, titulo: item.titulo, detalhe: item.detalhe, icone: item.icone, rota: item.rota }
  recentes.value = [novo, ...recentes.value.filter(r => r.id !== item.id)].slice(0, 6)
  try { localStorage.setItem(CHAVE_RECENTES, JSON.stringify(recentes.value)) } catch {}
}
const comRota = (item) => ({ ...item, acao: () => router.push(item.rota) })

const paginas = [
  { id: 'p-inicio', titulo: 'Início', detalhe: 'Painel operacional', icone: 'fas fa-home', termos: 'painel dashboard home', acao: () => router.push('/') },
  { id: 'p-auditorias', titulo: 'Auditorias', detalhe: 'Calendário e histórico', icone: 'fas fa-clipboard-check', termos: 'calendario historico', acao: () => router.push('/auditorias') },
  { id: 'p-analise', titulo: 'Análise de auditorias', detalhe: 'Comparativos e evolução', icone: 'fas fa-chart-line', termos: 'analise graficos', acao: () => router.push('/auditorias/analise') },
  { id: 'p-tutorial', titulo: 'Tutorial', detalhe: 'Como usar cada página do sistema', icone: 'fas fa-graduation-cap', termos: 'ajuda como usar passo a passo aprender', acao: () => abrirTutorial() },
  { id: 'p-documentacao', titulo: 'Documentação', detalhe: 'Como o sistema funciona', icone: 'fas fa-book', termos: 'ajuda manual docs guia', acao: () => router.push('/documentacao') },
  { id: 'p-vencimentos', titulo: 'Vencimentos', detalhe: 'Controle de validades', icone: 'fas fa-calendar-alt', termos: 'validade vencidos', acao: () => router.push('/vencimentos') },
  { id: 'p-estoque', titulo: 'Estoque', detalhe: 'Reincidências, estoque zerado, parados e onde agir', icone: 'fas fa-boxes-stacked', termos: 'estoque reincidencia reincidente sumiu gondola parado sem venda zerado ajuste inventario', acao: () => router.push('/estoque') },
  { id: 'p-estoque-reincidencias', titulo: 'Reincidências de estoque', detalhe: 'Itens com estoque sem leitura há semanas', icone: 'fas fa-repeat', termos: 'reincidencia sem leitura sumido ruptura recorrente', acao: () => router.push({ path: '/estoque', query: { aba: 'reincidencias' } }) },
  { id: 'p-estoque-consultar', titulo: 'Consultar item', detalhe: 'Ficha do produto em todas as auditorias', icone: 'fas fa-magnifying-glass', termos: 'ficha produto historico codigo item', acao: () => router.push({ path: '/estoque', query: { aba: 'consultar' } }) },
  { id: 'p-rub', titulo: 'RUB', detalhe: 'Coletores, Papa-Fila e divergências com o RUB', icone: 'fas fa-server', termos: 'rub coletores coletor dispositivos papa fila cesta cartao divergencia conferencia', acao: () => router.push('/rub') },
  { id: 'p-rub-papafila', titulo: 'Papa-Fila', detalhe: 'Cestas montadas na fila do caixa (RUB)', icone: 'fas fa-cart-shopping', termos: 'papa fila cesta cartao caixa fila', acao: () => router.push({ path: '/rub', query: { aba: 'papafila' } }) },
  { id: 'p-rub-divergencias', titulo: 'Divergências com o RUB', detalhe: 'Cada dia de auditoria no painel e no RUB', icone: 'fas fa-scale-balanced', termos: 'divergencia conferir rub bate diferente', acao: () => router.push({ path: '/rub', query: { aba: 'divergencias' } }) },
  { id: 'p-nao-vinculados', titulo: 'Não vinculados', detalhe: 'Itens sem local no sistema (em Estoque)', icone: 'fas fa-link-slash', termos: 'vinculo local sem local vincular endereco', acao: () => router.push({ path: '/estoque', query: { aba: 'nao-vinculados' } }) }
]

const acoes = computed(() => {
  const tiposHoje = auditoriasStore.tiposAuditoriaPorDia[new Date().getDay()] || []
  const itens = tiposHoje.map(tipo => ({
    id: `a-nova-${tipo}`,
    titulo: `Nova auditoria de ${tipo} hoje`,
    detalhe: 'Abre o formulário com a data de hoje',
    icone: 'fas fa-plus',
    termos: 'criar nova auditoria',
    acao: () => router.push({ path: '/auditorias', query: { data: hojeISO(), tipo } })
  }))
  itens.push(
    { id: 'a-tema', titulo: 'Alternar tema claro/escuro', detalhe: 'Aparência salva neste navegador', icone: 'fas fa-circle-half-stroke', termos: 'tema escuro claro dark modo noturno aparencia', acao: () => useAparencia().alternarTema() },
    { id: 'a-criticos', titulo: 'Ver itens vencidos', detalhe: 'Explorar filtrado por vencidos', icone: 'fas fa-triangle-exclamation', termos: 'vencidos criticos', acao: () => router.push({ path: '/vencimentos', query: { prazo: 'vencidos' } }) },
    {
      id: 'a-backup',
      titulo: 'Exportar backup',
      detalhe: 'Baixa um arquivo .json.gz com todos os dados',
      icone: 'fas fa-download',
      termos: 'backup exportar salvar',
      acao: async () => {
        try {
          await exportarBackupJson()
          auditoriasStore.addToast('Backup exportado.', 'success')
        } catch (erro) {
          auditoriasStore.addToast('Erro ao exportar backup: ' + (erro?.message || 'desconhecido'), 'error')
        }
      }
    }
  )
  return itens
})

const rotuloAuditoria = a => `${a.tipo} ${formatarDataBR(a.data)}`
const todasAuditorias = computed(() => [...(auditoriasStore.auditorias || [])]
  .sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.id - a.id))

// Auditorias: pelo filtro interpretado (data, tipo, situação) e pelo texto que sobrar.
const auditoriasEncontradas = computed(() => {
  const b = busca.value
  if (b.temConteudo && !b.datas.length && !b.tipos.length) return []
  const filtradas = todasAuditorias.value
    .filter(a => dataCorresponde(b.datas, a.data))
    .filter(a => !b.tipos.length || b.tipos.includes(a.tipo))
    .filter(a => !b.status || (b.status === 'fechada') === (a.status === 'fechada'))
    .filter(a => b.temConteudo || correspondeBusca(textoLivre.value, [a.tipo, formatarDataBR(a.data), `#${a.id}`]))
  return filtradas.slice(0, consulta.value.trim() ? 8 : 4).map(a => comRota({
    id: `aud-${a.id}`,
    titulo: `${a.tipo} · ${formatarDataBR(a.data)}`,
    detalhe: `#${a.id} · ${a.status === 'fechada' ? 'Fechada' : 'Em andamento'}${a.parcial !== undefined && a.parcial !== null ? ` · ${Number(a.parcial).toFixed(2).replace('.', ',')}% pendente` : ''}`,
    icone: a.status === 'fechada' ? 'fas fa-lock' : 'fas fa-clipboard-list',
    rota: `/auditoria/${a.id}`
  }))
})

// --- Conteúdo das auditorias: locais e itens ---
// Os itens chegam aos poucos (carregamento em segundo plano); pede já os das auditorias da busca.
const versaoItens = ref(0)
const candidatas = computed(() => {
  const b = consultaConteudo.value
  return b.temConteudo ? auditoriasCandidatas(auditoriasStore.auditorias, b, b.datas.length ? 10 : 6) : []
})
const carregando = ref(false)
watch(candidatas, async lista => {
  const faltando = lista.filter(a => !Array.isArray(a.dados) || !a.dados.length)
  if (!faltando.length) return
  carregando.value = true
  try {
    await Promise.all(faltando.map(a => auditoriasStore.garantirItens(a.id)))
  } finally {
    carregando.value = false
    versaoItens.value++
  }
})
const dadosDe = a => (versaoItens.value, Array.isArray(a.dados) ? a.dados : [])
const localDe = item => codigoLocal(item?.['Local']).toUpperCase()
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`
const estaLido = item => item?._temPresenca === true && !item?._lidoNaoPertence

// "PL02 12/05": o local em cada auditoria do filtro, com quantos itens lidos e pendentes.
const locaisEncontrados = computed(() => {
  const b = consultaConteudo.value
  if (!b.locais.length) return []
  const resultado = []
  for (const a of candidatas.value) {
    const porLocal = new Map()
    for (const item of dadosDe(a)) {
      const local = localDe(item)
      if (!b.locais.some(f => localCorresponde(f, local))) continue
      const r = porLocal.get(local) || { local, nome: String(item['Local'] || local).trim(), total: 0, lidos: 0, pendentes: 0, setores: new Map() }
      r.total++
      if (estaLido(item)) r.lidos++
      else if (!item._lidoNaoPertence && Number(item._estoque || 0) > 0) r.pendentes++
      const setor = setorDoItem(item)
      r.setores.set(setor, (r.setores.get(setor) || 0) + 1)
      porLocal.set(local, r)
    }
    // Local exato antes dos que só começam igual.
    const locais = [...porLocal.values()].sort((x, y) => Number(b.locais.includes(y.local)) - Number(b.locais.includes(x.local)) || x.local.localeCompare(y.local))
    for (const r of locais) {
      const setor = [...r.setores.entries()].sort((x, y) => y[1] - x[1])[0]?.[0]
      resultado.push(comRota({
        id: `loc-${a.id}-${r.local}`,
        titulo: `${r.local} · ${rotuloAuditoria(a)}`,
        detalhe: `${plural(r.total, 'item', 'itens')} · ${plural(r.pendentes, 'pendente', 'pendentes')} · ${plural(r.lidos, 'lido', 'lidos')}${setor ? ` · ${setor}` : ''}`,
        icone: r.pendentes ? 'fas fa-location-dot' : 'fas fa-circle-check',
        rota: { path: `/auditoria/${a.id}`, query: { local: r.nome } }
      }))
      if (resultado.length >= 8) return resultado
    }
  }
  return resultado
})

// Itens das auditorias por código ou nome (e local, se digitado). Um por código, o mais recente.
const itensEncontrados = computed(() => {
  const b = consultaConteudo.value
  const livre = b.livre.join(' ')
  if (!b.codigos.length && livre.length < 3) return []
  const resultado = []
  const vistos = new Set()
  for (const a of candidatas.value) {
    for (const item of dadosDe(a)) {
      const codigo = codigoDoItem(item)
      if (!codigo || vistos.has(codigo)) continue
      if (b.codigos.length && !b.codigos.some(c => codigo.startsWith(c))) continue
      if (b.locais.length && !b.locais.some(f => localCorresponde(f, localDe(item)))) continue
      if (livre && !correspondeBusca(livre, [produtoDoItem(item), codigo])) continue
      vistos.add(codigo)
      const local = String(item['Local'] || '').trim()
      const situacao = item._lidoNaoPertence ? 'lido fora do local' : estaLido(item) ? 'lido' : Number(item._estoque || 0) > 0 ? 'pendente' : 'sem estoque'
      resultado.push(comRota({
        id: `item-${a.id}-${codigo}`,
        titulo: produtoDoItem(item),
        detalhe: `${codigo} · ${local ? codigoLocal(local) : 'sem local'} · ${rotuloAuditoria(a)} · ${situacao}`,
        icone: situacao === 'pendente' ? 'fas fa-box-open' : 'fas fa-box',
        rota: local ? { path: `/auditoria/${a.id}`, query: { local, item: codigo } } : `/auditoria/${a.id}`
      }))
      if (resultado.length >= 8) return resultado
    }
  }
  return resultado
})

// Ficha do item em Estoque (histórico em todas as auditorias) quando a busca aponta um código só.
const fichaItem = computed(() => {
  const codigos = new Set(itensEncontrados.value.map(i => i.id.split('-').pop()))
  if (codigos.size !== 1) return []
  const [codigo] = codigos
  const titulo = itensEncontrados.value[0].titulo
  return [comRota({ id: `ficha-${codigo}`, titulo: `Ficha de ${titulo}`, detalhe: `${codigo} · histórico em todas as auditorias (Estoque)`, icone: 'fas fa-id-card', rota: { path: '/estoque', query: { aba: 'consultar', item: codigo } } })]
})

// Sem consulta: exemplos montados com dados reais (a última auditoria, um local e um item dela).
const exemplos = computed(() => {
  const ultima = todasAuditorias.value[0]
  const lista = []
  if (ultima) {
    const dia = formatarDataBR(ultima.data).slice(0, 5)
    const item = (Array.isArray(ultima.dados) ? ultima.dados : []).find(i => localDe(i) && codigoDoItem(i))
    if (item) lista.push({ consulta: `${localDe(item).toLowerCase()} ${dia}`, explicacao: `local ${localDe(item)} na auditoria de ${dia}` })
    lista.push({ consulta: `${ultima.tipo.toLowerCase().slice(0, 4)} ${dia}`, explicacao: `auditoria de ${ultima.tipo} do dia` })
    if (item) lista.push({ consulta: codigoDoItem(item), explicacao: 'item pelo código' })
  }
  lista.push({ consulta: 'ruptura ontem', explicacao: 'tipo + hoje, ontem ou dia da semana' })
  return lista.map(e => ({ id: `ex-${e.consulta}`, titulo: e.consulta, detalhe: e.explicacao, icone: 'fas fa-wand-magic-sparkles', manter: true, acao: () => preencher(e.consulta) }))
})

const preencher = async (texto) => {
  consulta.value = `${texto} `
  await nextTick()
  campo.value?.focus()
}
const removerFiltro = (filtro) => {
  consulta.value = removerToken(consulta.value, filtro.token)
  campo.value?.focus()
}
const ICONE_FILTRO = { data: 'fas fa-calendar-day', tipo: 'fas fa-clipboard-check', status: 'fas fa-lock-open', local: 'fas fa-location-dot', codigo: 'fas fa-barcode' }

const produtosEncontrados = computed(() => {
  const termo = consulta.value.trim()
  if (termo.length < 2 || busca.value.locais.length || busca.value.datas.length) return []
  const resultado = []
  for (const item of vencStore.itens || []) {
    if (!correspondeBusca(termo, [item._codigo, item._produto])) continue
    resultado.push({
      id: `v-${item.id ?? item._codigo}-${item._validadeISO}`,
      titulo: String(item._produto || item._codigo || '-'),
      detalhe: `${item._codigo || '-'} · validade ${formatarDataBR(item._validadeISO)} · ${item._setor || '-'}`,
      icone: 'fas fa-box',
      acao: () => router.push({ path: '/vencimentos', query: { busca: String(item._codigo || item._produto || '') } })
    })
    if (resultado.length >= 6) break
  }
  return resultado
})

const grupos = computed(() => {
  const filtrar = itens => itens.filter(i => correspondeBusca(consulta.value, [i.titulo, i.detalhe, i.termos]))
  // Ações da tela aberta (cabeçalhos, abas, tabelas): tudo que está nos botões e no menu "Mais".
  const daTela = acoesDaTela.value.map((a, i) => ({
    id: `t-${i}-${a.id || a.rotulo}`,
    titulo: a.rotulo,
    detalhe: [a.contexto, a.grupo].filter(Boolean).join(' · '),
    icone: a.icone || 'fas fa-bolt',
    termos: [a.termos, a.dica, a.grupo].filter(Boolean).join(' '),
    acao: () => executarAcao(a)
  }))
  const vazia = !consulta.value.trim()
  // Com filtros (data, local, código), as ações e páginas só atrapalham: ficam de fora.
  const comandos = temFiltros.value ? [] : [
    { nome: 'Nesta tela', itens: filtrar(daTela) },
    { nome: 'Ações', itens: filtrar(acoes.value) },
    { nome: 'Páginas', itens: filtrar(paginas) }
  ]
  return [
    { nome: 'Recentes', itens: vazia ? recentes.value.map(comRota) : [] },
    { nome: 'Locais nas auditorias', itens: locaisEncontrados.value },
    { nome: 'Itens nas auditorias', itens: [...itensEncontrados.value, ...fichaItem.value] },
    ...(busca.value.temConteudo ? [] : [{ nome: 'Auditorias', itens: auditoriasEncontradas.value }]),
    ...comandos,
    ...(busca.value.temConteudo ? [{ nome: 'Auditorias', itens: auditoriasEncontradas.value }] : []),
    { nome: 'Produtos com validade', itens: produtosEncontrados.value },
    { nome: 'Experimente', itens: vazia ? exemplos.value : [] }
  ].filter(g => g.itens.length)
})

const resultadosPlanos = computed(() => grupos.value.flatMap(g => g.itens))
const posicao = item => resultadosPlanos.value.indexOf(item)
// A busca nos itens ainda não respondeu à última tecla (ou os itens ainda estão chegando).
const buscandoConteudo = computed(() => busca.value.temConteudo && (carregando.value || consultaConteudo.value !== busca.value))

watch(consulta, () => { indiceAtivo.value = 0 })
watch(aberta, async valor => {
  if (!valor) return
  consulta.value = ''
  indiceAtivo.value = 0
  recentes.value = lerRecentes()
  await nextTick()
  campo.value?.focus()
})

const executar = async (item) => {
  if (!item) return
  if (item.manter) return item.acao()
  lembrar(item)
  fechar()
  await item.acao()
}

const mover = async (passo) => {
  const total = resultadosPlanos.value.length
  if (!total) return
  indiceAtivo.value = (indiceAtivo.value + passo + total) % total
  await nextTick()
  lista.value?.querySelector('[data-ativo="true"]')?.scrollIntoView({ block: 'nearest' })
}

const aoTeclarCampo = (evento) => {
  if (evento.key === 'ArrowDown') { evento.preventDefault(); mover(1) }
  else if (evento.key === 'ArrowUp') { evento.preventDefault(); mover(-1) }
  else if (evento.key === 'Enter') { evento.preventDefault(); executar(resultadosPlanos.value[indiceAtivo.value]) }
  else if (evento.key === 'Escape') { evento.preventDefault(); fechar() }
}

const estaDigitando = alvo => alvo instanceof HTMLElement && (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName))

const atalhoGlobal = (evento) => {
  if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
    evento.preventDefault()
    alternar()
  } else if (evento.key === '/' && !aberta.value && !estaDigitando(evento.target)) {
    evento.preventDefault()
    abrir()
  }
}

onMounted(() => window.addEventListener('keydown', atalhoGlobal))
onBeforeUnmount(() => window.removeEventListener('keydown', atalhoGlobal))
</script>

<template>
  <Teleport to="body">
    <div v-if="aberta" class="ui-fade-in fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/40 px-4 pt-[12vh]" @click.self="fechar">
      <section class="ui-pop-in w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="Busca rápida">
        <div class="flex items-center gap-3 border-b border-slate-100 px-4">
          <i class="fas fa-search text-slate-400"></i>
          <input
            ref="campo"
            v-model="consulta"
            type="search"
            class="h-14 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
            placeholder="Buscar auditorias, locais, itens, páginas... ex.: pl02 12/05"
            aria-label="Buscar"
            aria-describedby="paleta-filtros"
            autocomplete="off"
            spellcheck="false"
            @keydown="aoTeclarCampo"
          >
          <i v-if="buscandoConteudo" class="fas fa-circle-notch fa-spin text-xs text-slate-400" aria-hidden="true"></i>
          <kbd class="hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-slate-500 sm:inline">Esc</kbd>
        </div>

        <!-- O que a busca entendeu: cada filtro vira um chip; o "x" tira o termo da busca. -->
        <div v-if="temFiltros" id="paleta-filtros" class="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-4 py-2" aria-label="Filtros entendidos na busca">
          <span class="text-[0.6875rem] font-medium text-slate-400">Buscando:</span>
          <span v-for="(f, i) in busca.filtros" :key="`${f.tipo}-${f.token}-${i}`" class="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 py-0.5 pl-2 pr-1 text-xs font-medium text-blue-800">
            <i :class="[ICONE_FILTRO[f.tipo], 'text-[0.625rem] text-blue-500']" aria-hidden="true"></i>
            {{ f.rotulo }}
            <button type="button" class="inline-flex size-4 items-center justify-center rounded-full text-blue-400 hover:bg-blue-100 hover:text-blue-700" :aria-label="`Tirar ${f.rotulo} da busca`" @click="removerFiltro(f)">
              <i class="fas fa-times text-[0.5625rem]"></i>
            </button>
          </span>
          <span v-if="textoLivre" class="text-xs text-slate-500">+ "{{ textoLivre }}"</span>
        </div>

        <div ref="lista" class="max-h-[55vh] overflow-y-auto p-2">
          <p v-if="!resultadosPlanos.length && buscandoConteudo" class="px-3 py-10 text-center text-sm text-slate-500">
            Procurando nos itens das auditorias...
          </p>
          <div v-else-if="!resultadosPlanos.length" class="px-3 py-10 text-center text-sm text-slate-500">
            <p>Nada encontrado para "{{ consulta.trim() }}".</p>
            <p v-if="busca.locais.length && !busca.datas.length" class="mt-1 text-xs text-slate-400">Sem data, a busca olha só as 6 auditorias mais recentes. Digite o dia, ex.: {{ busca.locais[0].toLowerCase() }} 12/05</p>
            <p v-else-if="temFiltros" class="mt-1 text-xs text-slate-400">Tire um dos filtros acima para ampliar a busca.</p>
          </div>
          <div v-for="grupo in grupos" :key="grupo.nome" class="mb-1">
            <p class="px-3 pb-1 pt-2 text-xs font-semibold text-slate-400">{{ grupo.nome }}</p>
            <button
              v-for="item in grupo.itens"
              :key="item.id"
              type="button"
              class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition"
              :class="posicao(item) === indiceAtivo ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'"
              :data-ativo="posicao(item) === indiceAtivo"
              @mousemove="indiceAtivo = posicao(item)"
              @click="executar(item)"
            >
              <span class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg" :class="posicao(item) === indiceAtivo ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'">
                <i :class="[item.icone, 'text-xs']"></i>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold">{{ item.titulo }}</span>
                <span v-if="item.detalhe" class="block truncate text-xs text-slate-500">{{ item.detalhe }}</span>
              </span>
              <i v-if="posicao(item) === indiceAtivo" class="fas fa-arrow-turn-down rotate-90 text-xs text-blue-500"></i>
            </button>
          </div>
        </div>

        <footer class="flex items-center gap-4 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[0.6875rem] text-slate-500">
          <span><kbd class="font-semibold">↑↓</kbd> navegar</span>
          <span><kbd class="font-semibold">Enter</kbd> abrir</span>
          <span class="hidden md:inline">Combine: local, data, tipo, código ou nome</span>
          <span class="ml-auto"><kbd class="font-semibold">Ctrl K</kbd> ou <kbd class="font-semibold">/</kbd> abre a busca</span>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

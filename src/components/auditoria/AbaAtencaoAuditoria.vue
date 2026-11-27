<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import UiTabela from '../ui/UiTabela.vue'
import TrajetoUsuario from './TrajetoUsuario.vue'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useRubStore } from '../../stores/rubStore'
import { isItemLido } from '../../utils/auditoria/itemLido'
import {
  NIVEIS, auditoriasDoTipo, chaveUsuario, colaboradoresAConferir, contarPorNivel, foraDoProprioPadrao, historicoDeAtencao,
  mediana, medidasDosColaboradores, pontosDeAtencao, recorrenciaDeUsuarios, rotuloNivel, sinaisDeColaboradores
} from '../../utils/auditoria/atencaoAuditoria'
import { formatarData } from '../../utils/data'
import { inteiro } from '../../utils/formato'

// Aba "Atenção" da auditoria (aberta pelo endereço ?aba=atencao): colaboradores com padrões de
// leitura que pedem conferência, por nível. Para cada pessoa: os pontos, as medidas comparadas com o
// próprio histórico e com a equipe, e o percurso no mapa da loja.
const props = defineProps({
  auditoria: { type: Object, required: true },
  analise: { type: Object, required: true } // resultado de analisarSinaisAuditoria (página)
})
const router = useRouter()
const store = useAuditoriasStore()
const rub = useRubStore()

// ---------- Vizinhas do mesmo tipo e histórico (calculado depois de a aba aparecer) ----------
const doTipo = computed(() => auditoriasDoTipo(store.auditoriasValidas, props.auditoria.tipo))
const posicao = computed(() => doTipo.value.findIndex(a => a.id === props.auditoria.id))
const anteriores = computed(() => (posicao.value > 0 ? doTipo.value.slice(0, posicao.value) : []))
const seguinte = computed(() => (posicao.value >= 0 ? doTipo.value[posicao.value + 1] || null : null))
const historico = ref([])
const calculandoHistorico = ref(true)
const calcularHistorico = () => {
  calculandoHistorico.value = true
  setTimeout(() => {
    try { historico.value = historicoDeAtencao(store.auditoriasValidas, props.auditoria, { quantas: 12 }) } finally { calculandoHistorico.value = false }
  }, 50)
}
onMounted(calcularHistorico)
watch(() => [props.auditoria?.id, store.itensCarregados], calcularHistorico)
const historicoAnterior = computed(() => historico.value.filter(h => h.id !== props.auditoria.id))
const recorrencia = computed(() => recorrenciaDeUsuarios(historico.value, props.auditoria.id))

// ---------- Medidas e pontos desta auditoria ----------
const reincidenciasRub = computed(() => new Map(rub.lista('reincidencias').map(r => [String(r.CODIGO ?? '').trim(), Number(r.U0_ID_PRODUTO) || 0])))
const medidas = computed(() => medidasDosColaboradores({ auditoria: props.auditoria, anteriores: anteriores.value, reincidenciasRub: reincidenciasRub.value }))
const pontos = computed(() => pontosDeAtencao({
  sinais: [
    ...(props.analise.sinais || []),
    ...sinaisDeColaboradores({ auditoria: props.auditoria, anteriores: anteriores.value, seguinte: seguinte.value, reincidenciasRub: reincidenciasRub.value }),
    ...foraDoProprioPadrao(medidas.value, historicoAnterior.value.map(h => h.medidas))
  ],
  recorrencia: recorrencia.value
}))
const porNivel = computed(() => contarPorNivel(pontos.value))
const sinalizados = computed(() => colaboradoresAConferir(pontos.value, recorrencia.value))
// Todos os que leram, sinalizados primeiro (para investigar qualquer pessoa).
const todos = computed(() => {
  const vistos = new Set(sinalizados.value.map(c => chaveUsuario(c.usuario)))
  const outros = [...medidas.value.values()].filter(m => !vistos.has(chaveUsuario(m.usuario))).sort((a, b) => b.leituras - a.leituras).map(m => ({ usuario: m.usuario, nivel: 0, pontos: 0, recorrencia: recorrencia.value.get(chaveUsuario(m.usuario)) || null }))
  return [...sinalizados.value, ...outros]
})
const nivelEscolhido = ref(null)
const verTodos = ref(false)
const lista = computed(() => {
  const base = verTodos.value ? todos.value : sinalizados.value
  return nivelEscolhido.value ? base.filter(c => c.nivel === nivelEscolhido.value) : base
})
const escolhido = ref('')
watch(sinalizados, (l) => { if (!escolhido.value || !todos.value.some(c => chaveUsuario(c.usuario) === escolhido.value)) escolhido.value = l[0] ? chaveUsuario(l[0].usuario) : '' }, { immediate: true })
const pessoa = computed(() => todos.value.find(c => chaveUsuario(c.usuario) === escolhido.value) || null)
const pontosDaPessoa = computed(() => pontos.value.filter(p => chaveUsuario(p.usuario) === escolhido.value))

// ---------- Medidas da pessoa: nesta auditoria, o normal dela e a equipe ----------
const equipe = computed(() => {
  const lista = [...medidas.value.values()]
  const leituras = lista.reduce((s, m) => s + m.leituras, 0)
  return {
    ritmo: mediana(lista.map(m => m.ritmo)),
    taxaExcecoes: leituras ? lista.reduce((s, m) => s + m.excecoes, 0) / leituras : 0,
    taxaRaros: lista.some(m => m.taxaRaros !== null) && leituras ? lista.reduce((s, m) => s + m.raros, 0) / leituras : null
  }
})
const MEDIDAS = [
  { chave: 'leituras', rotulo: 'Leituras', formato: v => inteiro(v) },
  { chave: 'ritmo', rotulo: 'Ritmo (leituras por hora ativa)', formato: v => (v === null || v === undefined ? '—' : inteiro(Math.round(v))) },
  { chave: 'taxaExcecoes', rotulo: 'Leituras com exceção', formato: v => (v === null || v === undefined ? '—' : pct(v)) },
  { chave: 'taxaRaros', rotulo: 'Itens que a equipe não encontra', formato: v => (v === null || v === undefined ? '—' : pct(v)) }
]
const serieDa = (chave, medida) => historico.value.map(h => (h.id === props.auditoria.id ? medidas.value.get(chave)?.[medida] : h.medidas?.get(chave)?.[medida]) ?? null)
const linhasMedidas = computed(() => {
  const k = escolhido.value
  const atual = medidas.value.get(k)
  if (!atual) return []
  return MEDIDAS.map(m => {
    const passadas = historicoAnterior.value.map(h => h.medidas?.get(k)?.[m.chave]).filter(v => v !== null && v !== undefined)
    return { ...m, atual: atual[m.chave], normal: passadas.length >= 2 ? mediana(passadas) : null, equipe: m.chave === 'leituras' ? null : equipe.value[m.chave], serie: serieDa(k, m.chave) }
  })
})
// Linha da pessoa no histórico: em quais auditorias ela foi sinalizada e com qual nível de pontos.
const historicoDaPessoa = computed(() => historico.value.map(h => ({ id: h.id, data: h.data, sinalizado: h.usuarios.some(u => chaveUsuario(u) === escolhido.value), atual: h.id === props.auditoria.id, tipos: h.tiposPorUsuario?.get(escolhido.value) || [] })))
const usuariosMapa = computed(() => [...medidas.value.values()].map(m => ({ nome: m.usuario, exibicao: m.usuario, leituras: m.leituras })))

// Escala de gravidade: uma cor só, do claro (baixo) ao escuro (crítico). Pelas variáveis do tema,
// o modo escuro inverte sozinho (o crítico fica o tom mais forte contra o fundo escuro).
const COR = { 4: 'var(--color-rose-900)', 3: 'var(--color-rose-600)', 2: 'var(--color-rose-300)', 1: 'var(--color-rose-100)' }
const TEXTO_PILULA = { 4: 'text-white', 3: 'text-white', 2: 'text-rose-950', 1: 'text-rose-900' }

// ---------- Gráfico do histórico: colunas empilhadas por nível ----------
const G = { esq: 32, dir: 8, topo: 16, base: 44, alturaPlot: 160, barra: 28 }
const largura = ref(900)
const caixa = ref(null)
const medir = () => { if (caixa.value) largura.value = Math.max(360, caixa.value.clientWidth) }
onMounted(() => { medir(); window.addEventListener('resize', medir) })
onBeforeUnmount(() => window.removeEventListener('resize', medir))
watch(historico, () => setTimeout(medir, 0))
const coluna = computed(() => (largura.value - G.esq - G.dir) / Math.max(1, historico.value.length))
const totalDe = h => NIVEIS.reduce((s, n) => s + (h.porNivel[n.nivel] || 0), 0)
const escala = computed(() => {
  const maior = Math.max(1, ...historico.value.map(totalDe))
  const passo = maior <= 4 ? 1 : maior <= 10 ? 2 : maior <= 20 ? 5 : Math.ceil(maior / 4 / 5) * 5
  const topo = Math.ceil(maior / passo) * passo
  return { topo, marcas: Array.from({ length: topo / passo + 1 }, (_, k) => k * passo) }
})
const altura = G.topo + G.alturaPlot + G.base
const y = v => G.topo + G.alturaPlot - (v / escala.value.topo) * G.alturaPlot
const xCentro = k => G.esq + k * coluna.value + coluna.value / 2
// Segmentos do crítico (na base, para comparar entre auditorias) até o baixo (no topo), com 2px de
// respiro entre eles.
const segmentos = (h) => {
  let acumulado = 0
  const lista = []
  for (const n of NIVEIS) {
    const qtd = h.porNivel[n.nivel] || 0
    if (!qtd) continue
    const y0 = y(acumulado)
    acumulado += qtd
    const y1 = y(acumulado)
    // O primeiro (de baixo) encosta no eixo; os de cima deixam 2px de respiro embaixo.
    lista.push({ nivel: n.nivel, y: y1, altura: Math.max(1, y0 - y1 - (lista.length ? 2 : 0)) })
  }
  return lista
}
const dica = ref(null)
const abrirAuditoria = h => router.push({ path: `/auditoria/${h.id}`, query: { aba: 'atencao' } })
const curto = iso => formatarData(iso).slice(0, 5)

// Minigráfico de uma medida ao longo do histórico (o ponto desta auditoria em destaque).
const linhaMini = (serie) => {
  const v = serie.filter(x => x !== null)
  if (v.length < 2) return null
  const min = Math.min(...v)
  const max = Math.max(...v)
  const px = (i) => 4 + (i / Math.max(1, serie.length - 1)) * 112
  const py = x => 22 - ((x - min) / Math.max(1e-9, max - min)) * 18
  const pts = serie.map((x, i) => (x === null ? null : [px(i), py(x)])).filter(Boolean)
  const atualIdx = historico.value.findIndex(h => h.id === props.auditoria.id)
  return { caminho: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' '), atual: atualIdx >= 0 && serie[atualIdx] !== null ? [px(atualIdx), py(serie[atualIdx])] : null }
}

// ---------- Tabela dos registros de cada ponto ----------
const colunasSinal = sinal => [
  ...(sinal.registros.some(r => r.linhaPlanilha) ? [{ chave: 'linhaPlanilha', titulo: 'Linha', tipo: 'numero' }] : []),
  ...(sinal.registros.some(r => r.dataHora) ? [{ chave: 'dataHora', titulo: 'Data e hora', tipo: 'texto' }] : []),
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'classe', titulo: 'Setor / classe', tipo: 'categoria', rapido: true },
  { chave: 'local', titulo: 'Local', tipo: 'categoria', rapido: true },
  ...(sinal.tipo === 'retomada' || sinal.tipo === 'historico' ? [{ chave: 'ultimoLocal', titulo: 'Local anterior', tipo: 'categoria' }] : []),
  ...(sinal.tipo === 'excecoes' ? [{ chave: 'situacao', titulo: 'Situação', tipo: 'categoria' }] : [])
]
const maiorComparacao = s => Math.max(1, ...(s.comparacao || []).map(b => b.equipe))
const pct = v => `${(v * 100).toFixed(1).replace('.', ',')}%`
const NOMES_TIPO = { locais: 'Locais rápidos', ritmo: 'Volume em 1 min', retomada: 'Retomada', historico: 'Pico', excecoes: 'Exceções', concentracao: 'Horas finais', raros: 'Só ele encontra', naoConfirmadas: 'Não confirmadas', foraDoPadrao: 'Fora do padrão' }
</script>

<template>
  <section class="space-y-5" aria-label="Pontos de atenção da auditoria">
    <!-- Resumo por nível -->
    <div class="ui-card p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">Leituras a conferir por colaborador</h2>
          <p class="mt-1 max-w-[95ch] text-sm leading-relaxed text-slate-600">Padrões de leitura fora do comum para uma pessoa, comparados com a equipe e com o próprio histórico dela: ritmo, percurso, horários e itens que só ela encontra. Nenhum ponto prova irregularidade; cada um mostra o que foi visto e o que conferir.</p>
        </div>
        <p class="text-xs text-slate-500">{{ inteiro(analise.totalLeituras) }} leituras · {{ inteiro(medidas.size) }} colaboradores</p>
      </div>
      <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <button v-for="n in NIVEIS" :key="n.nivel" type="button" class="rounded-xl border p-3 text-left transition hover:bg-slate-50" :class="nivelEscolhido === n.nivel ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'" @click="nivelEscolhido = nivelEscolhido === n.nivel ? null : n.nivel">
          <span class="flex items-center gap-1.5 text-xs font-semibold text-slate-600"><span class="size-2.5 rounded-sm" :style="{ background: COR[n.nivel] }"></span>{{ n.rotulo }}</span>
          <span class="mt-1 block text-2xl font-semibold tabular-nums" :class="porNivel[n.nivel] ? 'text-slate-900' : 'text-slate-400'">{{ porNivel[n.nivel] }}</span>
          <span class="block text-[0.6875rem] leading-snug text-slate-500">{{ n.descricao }}</span>
        </button>
      </div>
    </div>

    <!-- Histórico (largura toda) -->
    <div class="ui-card p-5">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-sm font-semibold text-slate-900">Histórico · {{ auditoria.tipo }}</h3>
          <p class="text-xs text-slate-500">Pontos por nível nas últimas {{ historico.length || 12 }} auditorias, com quantos colaboradores foram sinalizados. Clique numa coluna para abrir a atenção daquela auditoria.</p>
        </div>
        <ul class="flex flex-wrap gap-3 text-xs text-slate-600" aria-label="Legenda">
          <li v-for="n in NIVEIS" :key="n.nivel" class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm" :style="{ background: COR[n.nivel] }"></span>{{ n.rotulo }}</li>
        </ul>
      </div>
      <div ref="caixa" class="relative mt-3" @mouseleave="dica = null">
        <p v-if="calculandoHistorico" class="py-12 text-center text-sm text-slate-500"><i class="fas fa-spinner fa-spin mr-1.5"></i>Calculando o histórico…</p>
        <p v-else-if="historico.length < 2" class="py-12 text-center text-sm text-slate-500">Ainda sem auditorias anteriores deste tipo com os itens neste navegador.</p>
        <svg v-else :viewBox="`0 0 ${largura} ${altura}`" :width="largura" :height="altura" class="block text-slate-500" role="img" :aria-label="`Pontos por nível nas últimas ${historico.length} auditorias de ${auditoria.tipo}`">
          <g v-for="m in escala.marcas" :key="m">
            <line :x1="G.esq" :x2="largura - G.dir" :y1="y(m)" :y2="y(m)" stroke="currentColor" stroke-opacity="0.15" stroke-width="1" />
            <text :x="G.esq - 6" :y="y(m) + 3" text-anchor="end" font-size="10" fill="currentColor">{{ m }}</text>
          </g>
          <g v-for="(h, k) in historico" :key="h.id" class="cursor-pointer" @mouseenter="dica = { h, k }" @click="abrirAuditoria(h)">
            <rect :x="G.esq + k * coluna + 2" :y="G.topo - 10" :width="coluna - 4" :height="G.alturaPlot + G.base + 10" :fill="h.id === auditoria.id ? 'currentColor' : 'transparent'" :fill-opacity="h.id === auditoria.id ? 0.08 : 0" rx="6" />
            <rect v-for="(s, i) in segmentos(h)" :key="s.nivel" :x="xCentro(k) - G.barra / 2" :y="s.y" :width="G.barra" :height="s.altura" :rx="i === segmentos(h).length - 1 ? 4 : 1" :style="{ fill: COR[s.nivel] }" />
            <text v-if="totalDe(h)" :x="xCentro(k)" :y="y(totalDe(h)) - 5" text-anchor="middle" font-size="10" font-weight="600" fill="currentColor">{{ totalDe(h) }}</text>
            <text :x="xCentro(k)" :y="G.topo + G.alturaPlot + 16" text-anchor="middle" font-size="10" :font-weight="h.id === auditoria.id ? 700 : 400" fill="currentColor">{{ curto(h.data) }}</text>
            <text :x="xCentro(k)" :y="G.topo + G.alturaPlot + 30" text-anchor="middle" font-size="9" fill="currentColor" fill-opacity="0.75">{{ h.usuarios.length ? `${h.usuarios.length} colab.` : '—' }}</text>
          </g>
          <line :x1="G.esq" :x2="largura - G.dir" :y1="y(0)" :y2="y(0)" stroke="currentColor" stroke-opacity="0.35" stroke-width="1" />
        </svg>
        <div v-if="dica" class="pointer-events-none absolute z-10 w-56 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg" :style="{ left: `${Math.max(0, Math.min(xCentro(dica.k) + 20, largura - 230))}px`, top: '4px' }">
          <p class="font-semibold text-slate-900">{{ formatarData(dica.h.data) }}<span v-if="dica.h.id === auditoria.id" class="ml-1 font-normal text-slate-500">(esta)</span></p>
          <ul class="mt-1.5 space-y-0.5">
            <li v-for="n in NIVEIS" :key="n.nivel" class="flex items-center justify-between gap-3 text-slate-700"><span class="flex items-center gap-1.5"><span class="size-2 rounded-sm" :style="{ background: COR[n.nivel] }"></span>{{ n.rotulo }}</span><span class="tabular-nums">{{ dica.h.porNivel[n.nivel] || 0 }}</span></li>
          </ul>
          <p class="mt-1.5 border-t border-slate-100 pt-1.5 text-slate-500">{{ dica.h.usuarios.length ? `${dica.h.usuarios.length} colaborador(es): ${dica.h.usuarios.slice(0, 3).join(', ')}${dica.h.usuarios.length > 3 ? '…' : ''}` : 'Nenhum colaborador sinalizado' }}</p>
        </div>
      </div>
      <details v-if="historico.length >= 2" class="mt-2">
        <summary class="cursor-pointer text-xs font-semibold text-blue-700">Ver em tabela</summary>
        <table class="mt-2 w-full text-left text-xs">
          <thead><tr class="text-slate-500"><th class="py-1 pr-2">Data</th><th v-for="n in NIVEIS" :key="n.nivel" class="py-1 pr-2 text-right">{{ n.rotulo }}</th><th class="py-1">Colaboradores</th></tr></thead>
          <tbody>
            <tr v-for="h in [...historico].reverse()" :key="h.id" class="border-t border-slate-100">
              <td class="py-1 pr-2 tabular-nums" :class="h.id === auditoria.id ? 'font-semibold' : ''">{{ formatarData(h.data) }}</td>
              <td v-for="n in NIVEIS" :key="n.nivel" class="py-1 pr-2 text-right tabular-nums">{{ h.porNivel[n.nivel] || 0 }}</td>
              <td class="py-1 text-slate-600">{{ h.usuarios.join(', ') || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </div>

    <!-- Colaboradores + painel da pessoa -->
    <div class="grid items-start gap-4 xl:grid-cols-[22rem_1fr]">
      <div class="ui-card p-4 xl:sticky xl:top-24">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-semibold text-slate-900">Colaboradores</h3>
          <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="verTodos = !verTodos">{{ verTodos ? 'Só os sinalizados' : `Ver todos (${todos.length})` }}</button>
        </div>
        <p class="text-xs text-slate-500">{{ nivelEscolhido ? `Nível ${rotuloNivel(nivelEscolhido)}. ` : '' }}Pelo nível mais alto nesta auditoria.</p>
        <p v-if="!lista.length" class="py-6 text-sm text-emerald-700"><i class="fas fa-circle-check mr-1.5"></i>{{ verTodos ? 'Nenhum colaborador com leituras.' : 'Nenhum colaborador com leitura fora do comum.' }}</p>
        <ul v-else class="mt-2 max-h-[32rem] divide-y divide-slate-100 overflow-y-auto">
          <li v-for="c in lista" :key="c.usuario">
            <button type="button" class="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-slate-50" :class="escolhido === chaveUsuario(c.usuario) ? 'bg-slate-100' : ''" @click="escolhido = chaveUsuario(c.usuario)">
              <span v-if="c.nivel" class="w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-[0.6875rem] font-semibold" :class="TEXTO_PILULA[c.nivel]" :style="{ background: COR[c.nivel] }">{{ rotuloNivel(c.nivel) }}</span>
              <span v-else class="w-14 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-center text-[0.6875rem] text-slate-500">—</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-slate-900">{{ c.usuario }}</span>
                <span class="block truncate text-[0.6875rem] text-slate-500">{{ inteiro(medidas.get(chaveUsuario(c.usuario))?.leituras || 0) }} leituras<template v-if="c.pontos"> · {{ c.pontos }} {{ c.pontos === 1 ? 'ponto' : 'pontos' }}</template><template v-if="c.recorrencia"> · antes em {{ c.recorrencia.vezes }} de {{ c.recorrencia.de }}</template></span>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <div v-if="pessoa" class="min-w-0 space-y-4">
        <!-- Cabeçalho da pessoa -->
        <div class="ui-card p-5">
          <div class="flex flex-wrap items-center gap-2">
            <span v-if="pessoa.nivel" class="rounded px-2 py-0.5 text-xs font-semibold" :class="TEXTO_PILULA[pessoa.nivel]" :style="{ background: COR[pessoa.nivel] }">{{ rotuloNivel(pessoa.nivel) }}</span>
            <h3 class="text-base font-semibold text-slate-900">{{ pessoa.usuario }}</h3>
          </div>
          <p class="mt-1 text-sm text-slate-600">{{ pessoa.pontos ? `${pessoa.pontos} ${pessoa.pontos === 1 ? 'ponto' : 'pontos'} nesta auditoria.` : 'Nenhum ponto nesta auditoria.' }}<template v-if="pessoa.recorrencia"> Sinalizado(a) em {{ pessoa.recorrencia.vezes }} das {{ pessoa.recorrencia.de }} auditorias anteriores deste tipo.</template></p>

          <!-- Histórico da pessoa: em quais auditorias foi sinalizada -->
          <div v-if="historicoDaPessoa.length >= 2" class="mt-3">
            <p class="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Nas últimas auditorias</p>
            <div class="mt-1.5 flex flex-wrap gap-1">
              <span v-for="h in historicoDaPessoa" :key="h.id" class="rounded px-1.5 py-1 text-[0.625rem] tabular-nums" :class="[h.sinalizado ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500', h.atual ? 'ring-2 ring-slate-400 ring-offset-1' : '']" :title="h.sinalizado ? h.tipos.map(t => NOMES_TIPO[t] || t).join(', ') : 'Sem ponto'">{{ curto(h.data) }}</span>
            </div>
          </div>

          <!-- Medidas: nesta, o normal da pessoa e a equipe -->
          <table v-if="linhasMedidas.length" class="mt-4 w-full text-left text-sm">
            <thead>
              <tr class="text-xs text-slate-500"><th class="py-1.5 pr-2 font-medium">Medida</th><th class="py-1.5 pr-2 text-right font-medium">Nesta</th><th class="py-1.5 pr-2 text-right font-medium">Normal dele(a)</th><th class="py-1.5 pr-2 text-right font-medium">Equipe nesta</th><th class="hidden py-1.5 font-medium sm:table-cell">Evolução</th></tr>
            </thead>
            <tbody>
              <tr v-for="m in linhasMedidas" :key="m.chave" class="border-t border-slate-100">
                <td class="py-2 pr-2 text-slate-700">{{ m.rotulo }}</td>
                <td class="py-2 pr-2 text-right font-semibold tabular-nums text-slate-900">{{ m.formato(m.atual) }}</td>
                <td class="py-2 pr-2 text-right tabular-nums text-slate-600">{{ m.normal === null ? '—' : m.formato(m.normal) }}</td>
                <td class="py-2 pr-2 text-right tabular-nums text-slate-600">{{ m.equipe === null || m.equipe === undefined ? '—' : m.formato(m.equipe) }}</td>
                <td class="hidden py-2 sm:table-cell">
                  <svg v-if="linhaMini(m.serie)" viewBox="0 0 120 26" width="120" height="26" class="text-slate-400" aria-hidden="true">
                    <path :d="linhaMini(m.serie).caminho" fill="none" stroke="currentColor" stroke-width="1.5" />
                    <circle v-if="linhaMini(m.serie).atual" :cx="linhaMini(m.serie).atual[0]" :cy="linhaMini(m.serie).atual[1]" r="3" :style="{ fill: COR[pessoa.nivel || 2] }" />
                  </svg>
                  <span v-else class="text-xs text-slate-400">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Pontos da pessoa -->
        <article v-for="p in pontosDaPessoa" :key="p.id" class="ui-card overflow-hidden">
          <header class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-2 text-xs">
                <span class="rounded px-2 py-0.5 font-semibold" :class="TEXTO_PILULA[p.nivel]" :style="{ background: COR[p.nivel] }">{{ rotuloNivel(p.nivel) }}</span>
                <span v-if="p.mesmoPadrao" class="rounded bg-slate-800 px-2 py-0.5 font-semibold text-white">Mesmo padrão em {{ p.mesmoPadrao }} anteriores</span>
              </p>
              <h4 class="mt-1 text-base font-semibold text-slate-900">{{ p.titulo }}</h4>
            </div>
          </header>
          <div class="space-y-3 px-5 py-4">
            <p class="text-sm leading-relaxed text-slate-700">{{ p.resumo }}</p>
            <dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div v-for="e in p.evidencias" :key="e.rotulo" class="rounded-lg bg-slate-50 px-3 py-2">
                <dt class="text-[0.6875rem] text-slate-500">{{ e.rotulo }}</dt>
                <dd class="text-sm font-semibold tabular-nums text-slate-900">{{ typeof e.valor === 'number' ? inteiro(e.valor) : e.valor }}</dd>
              </div>
            </dl>
            <div v-if="p.sinal.taxas" class="space-y-1.5 text-xs">
              <div class="flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Colaborador</span><span class="h-2.5 rounded" :style="{ width: `${Math.max(2, (p.sinal.taxas.colaborador / Math.max(p.sinal.taxas.colaborador, p.sinal.taxas.equipe)) * 60)}%`, background: COR[p.nivel] }"></span><span class="tabular-nums text-slate-700">{{ pct(p.sinal.taxas.colaborador) }}</span></div>
              <div class="flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Equipe</span><span class="h-2.5 rounded bg-slate-300" :style="{ width: `${Math.max(2, (p.sinal.taxas.equipe / Math.max(p.sinal.taxas.colaborador, p.sinal.taxas.equipe)) * 60)}%` }"></span><span class="tabular-nums text-slate-700">{{ pct(p.sinal.taxas.equipe) }}</span></div>
            </div>
            <div v-if="p.sinal.desvios" class="space-y-1.5 text-xs">
              <div v-for="d in p.sinal.desvios" :key="d.medida">
                <p class="font-semibold text-slate-600">{{ d.medida }}</p>
                <div class="mt-1 flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Nesta</span><span class="h-2.5 rounded" :style="{ width: `${Math.max(2, (d.atual / Math.max(d.atual, d.normal || 0)) * 60)}%`, background: COR[p.nivel] }"></span><span class="tabular-nums text-slate-700">{{ d.formato === 'pct' ? pct(d.atual) : d.atual }}</span></div>
                <div class="mt-1 flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Normal</span><span class="h-2.5 rounded bg-slate-300" :style="{ width: `${Math.max(2, ((d.normal || 0) / Math.max(d.atual, d.normal || 0)) * 60)}%` }"></span><span class="tabular-nums text-slate-700">{{ d.formato === 'pct' ? pct(d.normal) : d.normal }}</span></div>
              </div>
            </div>
            <div v-if="p.sinal.comparacao" class="space-y-2">
              <div v-for="b in p.sinal.comparacao" :key="b.periodo" class="text-xs">
                <p class="font-semibold text-slate-600">{{ b.periodo }}</p>
                <div class="mt-1 flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Equipe</span><span class="h-2.5 rounded bg-slate-300" :style="{ width: `${(b.equipe / maiorComparacao(p.sinal)) * 60}%` }"></span><span class="tabular-nums text-slate-700">{{ b.equipe }}</span></div>
                <div class="mt-1 flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Colaborador</span><span class="h-2.5 rounded" :style="{ width: `${(b.usuario / maiorComparacao(p.sinal)) * 60}%`, background: COR[p.nivel] }"></span><span class="tabular-nums text-slate-700">{{ b.usuario }}</span></div>
              </div>
            </div>
            <div v-if="p.sinal.contextoHistorico?.length" class="rounded-lg bg-blue-50 px-4 py-3 text-xs text-blue-900">
              <p v-for="(linha, k) in p.sinal.contextoHistorico" :key="k" class="mt-1 first:mt-0">{{ linha }}</p>
            </div>
            <p class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><b class="font-semibold">O que fazer:</b> {{ p.acao }}</p>
            <p v-if="p.criterio" class="text-xs text-slate-500">Critério: {{ p.criterio }}</p>
            <details v-if="p.sinal.registros?.length">
              <summary class="cursor-pointer text-sm font-semibold text-blue-700">Conferir os itens ({{ p.sinal.registros.length }})</summary>
              <div class="mt-3">
                <UiTabela :id="`atencao-${p.id}`" :titulo="`${p.titulo} · ${p.usuario}`" :itens="p.sinal.registros" :colunas="colunasSinal(p.sinal)" />
              </div>
            </details>
          </div>
        </article>

        <!-- Percurso no mapa da loja -->
        <TrajetoUsuario :key="escolhido" :auditoria="auditoria" :is-item-lido="isItemLido" :usuarios="usuariosMapa" :usuario-inicial="pessoa.usuario" />
      </div>
      <div v-else class="ui-card p-8 text-center text-slate-600">
        <p class="font-semibold text-slate-800">Escolha um colaborador</p>
        <p class="mt-1 text-sm">Nenhum colaborador sinalizado nesta auditoria. Use "Ver todos" para olhar qualquer pessoa.</p>
      </div>
    </div>
  </section>
</template>

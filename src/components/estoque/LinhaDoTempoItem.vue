<script setup>
import { computed, ref } from 'vue'
import { diasEntre, formatarData, formatarDataSemana, hojeISO } from '../../utils/data'

// Linha do tempo de um item (ficha do item): gráfico do estoque nas fotos diárias com os eventos
// marcados, filtro por tipo, o que vem pela frente (validades) e o passado agrupado por mês.
const props = defineProps({
  eventos: { type: Array, default: () => [] }, // linhaDoTempo (utils/inteligencia)
  serie: { type: Array, default: () => [] }, // [{ data, estoque }]
  unidade: { type: String, default: '' }
})

const GRUPOS = [
  { valor: 'todos', rotulo: 'Tudo' },
  { valor: 'estoque', rotulo: 'Estoque' },
  { valor: 'auditoria', rotulo: 'Auditorias' },
  { valor: 'validade', rotulo: 'Validades' },
  { valor: 'outros', rotulo: 'Local e tarefas' }
]
const ICONE = { entrada: 'fas fa-truck-ramp-box', transito: 'fas fa-truck', queda: 'fas fa-arrow-trend-down', venda: 'fas fa-cart-shopping', ajuste: 'fas fa-sliders', auditoria: 'fas fa-clipboard-check', validade: 'fas fa-calendar-day', baixa: 'fas fa-trash-can', lista: 'fas fa-list', local: 'fas fa-location-dot', tarefa: 'fas fa-list-check' }
const TOM = { bom: 'bg-emerald-50 text-emerald-700 ring-emerald-200', ruim: 'bg-red-50 text-red-700 ring-red-200', alerta: 'bg-amber-50 text-amber-800 ring-amber-200', neutro: 'bg-slate-100 text-slate-500 ring-slate-200' }
const COR_MARCA = { bom: 'text-emerald-600', ruim: 'text-red-600', alerta: 'text-amber-500', neutro: 'text-slate-400' }

const filtro = ref('todos')
const mostrarTudo = ref(false)
const LIMITE = 15
const contagem = computed(() => {
  const c = { todos: props.eventos.length }
  for (const e of props.eventos) c[e.grupo] = (c[e.grupo] || 0) + 1
  return c
})
const grupos = computed(() => GRUPOS.filter(g => g.valor === 'todos' || contagem.value[g.valor]))
const doFiltro = computed(() => props.eventos.filter(e => filtro.value === 'todos' || e.grupo === filtro.value))
const proximos = computed(() => doFiltro.value.filter(e => e.futuro).reverse())
const passados = computed(() => doFiltro.value.filter(e => !e.futuro))
const visiveis = computed(() => (mostrarTudo.value ? passados.value : passados.value.slice(0, LIMITE)))
const porMes = computed(() => {
  const meses = []
  for (const e of visiveis.value) {
    const mes = e.data.slice(0, 7)
    if (meses.at(-1)?.mes !== mes) {
      const [a, m] = mes.split('-').map(Number)
      const rotulo = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
      meses.push({ mes, rotulo: rotulo.charAt(0).toUpperCase() + rotulo.slice(1), eventos: [] })
    }
    meses.at(-1).eventos.push(e)
  }
  return meses
})

const qtd = v => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${props.unidade ? ` ${props.unidade.toLowerCase()}` : ''}`
const quando = e => formatarDataSemana(`${e.data}T12:00:00`, formatarData(e.data))
const faltam = e => {
  const d = diasEntre(hojeISO(), e.data)
  return d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`
}

// --- Gráfico do estoque ---
const L = 640
const A = 120
const M = { t: 10, r: 10, b: 20, l: 42 }
const grafico = computed(() => {
  const s = props.serie
  if (s.length < 2) return null
  const inicio = s[0].data
  const fim = s.at(-1).data
  const total = Math.max(1, diasEntre(inicio, fim))
  const max = Math.max(1, ...s.map(p => p.estoque))
  const x = data => M.l + (diasEntre(inicio, data) / total) * (L - M.l - M.r)
  const y = v => M.t + (1 - Math.max(0, v) / max) * (A - M.t - M.b)
  const pontos = s.map(p => [x(p.data), y(p.estoque)])
  const linha = pontos.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${linha} L${pontos.at(-1)[0].toFixed(1)},${A - M.b} L${pontos[0][0].toFixed(1)},${A - M.b} Z`
  // Estoque no dia do evento; sem foto naquele dia, o ponto da linha entre as fotos vizinhas (a marca fica
  // sobre a linha, não na base do gráfico).
  const valorEm = (data) => {
    const k = s.findIndex(p => p.data >= data)
    if (k <= 0) return s[Math.max(0, k)].estoque
    const a = s[k - 1]
    const b = s[k]
    if (b.data === data) return b.estoque
    const f = diasEntre(a.data, data) / Math.max(1, diasEntre(a.data, b.data))
    return a.estoque + (b.estoque - a.estoque) * f
  }
  const marcas = props.eventos
    .filter(e => !e.futuro && e.data >= inicio && e.data <= fim && e.tipo !== 'venda' && e.grupo !== 'outros')
    .map(e => ({ cx: x(e.data), cy: y(valorEm(e.data)), tom: e.tom, titulo: `${formatarData(e.data)} · ${e.titulo}` }))
  const meio = s[Math.floor(s.length / 2)].data
  return { linha, area, marcas, max, eixoX: [[inicio, x(inicio), 'start'], [meio, x(meio), 'middle'], [fim, x(fim), 'end']], pontos: s.map(p => ({ cx: x(p.data), cy: y(p.estoque), titulo: `${formatarData(p.data)}: ${qtd(p.estoque)}` })) }
})
</script>

<template>
  <section class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-sm font-semibold text-slate-900">Linha do tempo</h3>
      <div class="flex flex-wrap gap-1" role="group" aria-label="Filtrar eventos">
        <button v-for="g in grupos" :key="g.valor" type="button" class="rounded-full px-2.5 py-1 text-xs font-semibold transition-colors" :class="filtro === g.valor ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'" :aria-pressed="filtro === g.valor" @click="filtro = g.valor; mostrarTudo = false">
          {{ g.rotulo }} <span class="tabular-nums opacity-70">{{ contagem[g.valor] || 0 }}</span>
        </button>
      </div>
    </div>

    <!-- Estoque nas fotos diárias, com os eventos marcados -->
    <figure v-if="grafico" class="rounded-lg border border-slate-200 px-3 pb-1 pt-2">
      <figcaption class="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
        <span><b class="font-semibold text-slate-700">Estoque</b> nas fotos diárias</span>
        <span class="flex flex-wrap gap-x-3">
          <span><i class="fas fa-circle mr-1 text-[0.5rem] text-emerald-600"></i>entrada / lote vendido</span>
          <span><i class="fas fa-circle mr-1 text-[0.5rem] text-red-600"></i>saída sem venda / venceu</span>
          <span><i class="fas fa-circle mr-1 text-[0.5rem] text-amber-500"></i>conferir</span>
        </span>
      </figcaption>
      <svg :viewBox="`0 0 ${L} ${A}`" class="h-auto w-full" role="img" :aria-label="`Estoque de ${formatarData(serie[0].data)} a ${formatarData(serie.at(-1).data)}, máximo ${qtd(grafico.max)}`">
        <line :x1="M.l" :x2="L - M.r" :y1="A - M.b" :y2="A - M.b" class="text-slate-200" stroke="currentColor" />
        <line :x1="M.l" :x2="L - M.r" :y1="M.t" :y2="M.t" class="text-slate-100" stroke="currentColor" stroke-dasharray="3 3" />
        <text :x="M.l - 6" :y="M.t + 4" text-anchor="end" class="fill-slate-400 text-[10px]">{{ qtd(grafico.max) }}</text>
        <text :x="M.l - 6" :y="A - M.b + 3" text-anchor="end" class="fill-slate-400 text-[10px]">0</text>
        <text v-for="t in grafico.eixoX" :key="t[0]" :x="t[1]" :y="A - 5" :text-anchor="t[2]" class="fill-slate-400 text-[10px]">{{ formatarData(t[0]).slice(0, 5) }}</text>
        <path :d="grafico.area" class="text-blue-600" fill="currentColor" fill-opacity="0.08" />
        <path :d="grafico.linha" class="text-blue-600" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />
        <circle v-for="(p, k) in grafico.pontos" :key="`p${k}`" :cx="p.cx" :cy="p.cy" r="6" fill="transparent"><title>{{ p.titulo }}</title></circle>
        <circle v-for="(m, k) in grafico.marcas" :key="`m${k}`" :cx="m.cx" :cy="m.cy" r="4" :class="COR_MARCA[m.tom]" fill="currentColor" stroke="white" stroke-width="1.5"><title>{{ m.titulo }}</title></circle>
      </svg>
    </figure>

    <!-- Pela frente -->
    <div v-if="proximos.length" class="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
      <p class="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-800">Pela frente</p>
      <ul class="space-y-2">
        <li v-for="(e, k) in proximos" :key="`f${k}`" class="flex gap-3">
          <span class="grid size-7 shrink-0 place-items-center rounded-full ring-1" :class="TOM[e.tom]"><i :class="ICONE[e.tipo] || 'fas fa-circle'" class="text-xs" aria-hidden="true"></i></span>
          <div class="min-w-0">
            <p class="text-sm font-semibold text-slate-900">{{ e.titulo }} <span class="font-normal text-slate-500">· {{ quando(e) }} ({{ faltam(e) }})</span></p>
            <p class="text-xs text-slate-600">{{ e.detalhe }}</p>
          </div>
        </li>
      </ul>
    </div>

    <!-- Passado, por mês -->
    <p v-if="!passados.length" class="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">Nenhum evento deste tipo.</p>
    <div v-for="m in porMes" :key="m.mes">
      <p class="mb-2 text-xs font-semibold text-slate-500">{{ m.rotulo }}</p>
      <ol class="relative space-y-3 before:absolute before:bottom-2 before:left-[0.8125rem] before:top-2 before:w-px before:bg-slate-200">
        <li v-for="(e, k) in m.eventos" :key="k" class="relative flex gap-3">
          <span class="relative grid size-7 shrink-0 place-items-center rounded-full ring-1" :class="TOM[e.tom]"><i :class="ICONE[e.tipo] || 'fas fa-circle'" class="text-xs" aria-hidden="true"></i></span>
          <div class="min-w-0 flex-1 pb-0.5">
            <div class="flex flex-wrap items-baseline justify-between gap-x-3">
              <p class="text-sm font-semibold text-slate-900">
                <RouterLink v-if="e.auditoriaId" :to="`/auditoria/${e.auditoriaId}`" class="hover:text-blue-700 hover:underline">{{ e.titulo }}</RouterLink>
                <template v-else>{{ e.titulo }}</template>
              </p>
              <span class="text-xs tabular-nums text-slate-500">{{ quando(e) }}</span>
            </div>
            <p class="text-xs text-slate-600">{{ e.detalhe }}</p>
            <p v-if="e.antes !== undefined && e.depois !== undefined && e.antes !== e.depois" class="mt-1 inline-flex items-center gap-1.5 rounded bg-slate-50 px-1.5 py-0.5 text-[0.6875rem] tabular-nums text-slate-600">
              Estoque {{ qtd(e.antes) }} <i class="fas fa-arrow-right text-[0.5625rem] text-slate-400" aria-hidden="true"></i> <b class="font-semibold text-slate-800">{{ qtd(e.depois) }}</b>
            </p>
          </div>
        </li>
      </ol>
    </div>
    <button v-if="passados.length > LIMITE" type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="mostrarTudo = !mostrarTudo">{{ mostrarTudo ? 'Mostrar menos' : `Ver os ${passados.length} eventos` }}</button>
  </section>
</template>

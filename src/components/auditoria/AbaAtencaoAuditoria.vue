<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import UiTabela from '../ui/UiTabela.vue'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useRubStore } from '../../stores/rubStore'
import {
  NIVEIS, auditoriasDoTipo, chaveUsuario, colaboradoresAConferir, contarPorNivel, historicoDeAtencao,
  pontosDeAtencao, recorrenciaDeUsuarios, rotuloNivel, sinaisDeColaboradores
} from '../../utils/auditoria/atencaoAuditoria'
import { formatarData } from '../../utils/data'
import { inteiro } from '../../utils/formato'

// Aba "Atenção" da auditoria (aberta pelo endereço ?aba=atencao): colaboradores com padrões de
// leitura que pedem conferência, por nível, com o histórico das auditorias do mesmo tipo.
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
const recorrencia = computed(() => recorrenciaDeUsuarios(historico.value, props.auditoria.id))

// ---------- Pontos ----------
const reincidenciasRub = computed(() => new Map(rub.lista('reincidencias').map(r => [String(r.CODIGO ?? '').trim(), Number(r.U0_ID_PRODUTO) || 0])))
const pontos = computed(() => pontosDeAtencao({
  sinais: [
    ...(props.analise.sinais || []),
    ...sinaisDeColaboradores({ auditoria: props.auditoria, anteriores: anteriores.value, seguinte: seguinte.value, reincidenciasRub: reincidenciasRub.value })
  ],
  recorrencia: recorrencia.value
}))
const porNivel = computed(() => contarPorNivel(pontos.value))
const colaboradores = computed(() => colaboradoresAConferir(pontos.value, recorrencia.value))
const nivelEscolhido = ref(null)
const usuarioEscolhido = ref('')
const visiveis = computed(() => pontos.value.filter(p => (!nivelEscolhido.value || p.nivel === nivelEscolhido.value) && (!usuarioEscolhido.value || chaveUsuario(p.usuario) === usuarioEscolhido.value)))
const escolherUsuario = u => { usuarioEscolhido.value = usuarioEscolhido.value === chaveUsuario(u) ? '' : chaveUsuario(u) }

// Escala de gravidade: uma cor só, do claro (baixo) ao escuro (crítico). Pelas variáveis do tema,
// o modo escuro inverte sozinho (o crítico fica o tom mais forte contra o fundo escuro).
const COR = { 4: 'var(--color-rose-900)', 3: 'var(--color-rose-600)', 2: 'var(--color-rose-300)', 1: 'var(--color-rose-100)' }
const TEXTO_PILULA = { 4: 'text-white', 3: 'text-white', 2: 'text-rose-950', 1: 'text-rose-900' }

// ---------- Gráfico do histórico: colunas empilhadas por nível ----------
const G = { esq: 32, dir: 8, topo: 16, base: 44, alturaPlot: 150, coluna: 52, barra: 26 }
const totalDe = h => NIVEIS.reduce((s, n) => s + (h.porNivel[n.nivel] || 0), 0)
const escala = computed(() => {
  const maior = Math.max(1, ...historico.value.map(totalDe))
  const passo = maior <= 4 ? 1 : maior <= 10 ? 2 : maior <= 20 ? 5 : Math.ceil(maior / 4 / 5) * 5
  const topo = Math.ceil(maior / passo) * passo
  return { topo, marcas: Array.from({ length: topo / passo + 1 }, (_, k) => k * passo) }
})
const largura = computed(() => G.esq + G.dir + historico.value.length * G.coluna)
const altura = G.topo + G.alturaPlot + G.base
const y = v => G.topo + G.alturaPlot - (v / escala.value.topo) * G.alturaPlot
const xCentro = k => G.esq + k * G.coluna + G.coluna / 2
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
</script>

<template>
  <section class="space-y-5" aria-label="Pontos de atenção da auditoria">
    <!-- Resumo por nível -->
    <div class="ui-card p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">Leituras a conferir por colaborador</h2>
          <p class="mt-1 max-w-[90ch] text-sm leading-relaxed text-slate-600">Padrões de leitura fora do comum para uma pessoa: ritmo, percurso, horários e itens que só ela encontra. Nenhum ponto prova irregularidade; cada um mostra o que foi visto, a comparação com a equipe e o que conferir.</p>
        </div>
        <p class="text-xs text-slate-500">{{ inteiro(analise.totalLeituras) }} leituras · {{ inteiro(analise.leiturasComHorario) }} com data, hora e usuário</p>
      </div>
      <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <button v-for="n in NIVEIS" :key="n.nivel" type="button" class="rounded-xl border p-3 text-left transition hover:bg-slate-50" :class="nivelEscolhido === n.nivel ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'" @click="nivelEscolhido = nivelEscolhido === n.nivel ? null : n.nivel">
          <span class="flex items-center gap-1.5 text-xs font-semibold text-slate-600"><span class="size-2.5 rounded-sm" :style="{ background: COR[n.nivel] }"></span>{{ n.rotulo }}</span>
          <span class="mt-1 block text-2xl font-semibold tabular-nums" :class="porNivel[n.nivel] ? 'text-slate-900' : 'text-slate-400'">{{ porNivel[n.nivel] }}</span>
          <span class="block text-[0.6875rem] leading-snug text-slate-500">{{ n.descricao }}</span>
        </button>
      </div>
    </div>

    <div class="grid gap-4 xl:grid-cols-5">
      <!-- Colaboradores a conferir -->
      <div class="ui-card p-5 xl:col-span-2">
        <h3 class="text-sm font-semibold text-slate-900">Colaboradores a conferir</h3>
        <p class="text-xs text-slate-500">Nesta auditoria, pelo nível mais alto. Clique para ver só os pontos da pessoa.</p>
        <p v-if="!colaboradores.length" class="py-6 text-sm text-emerald-700"><i class="fas fa-circle-check mr-1.5"></i>Nenhum colaborador com leitura fora do comum.</p>
        <ul v-else class="mt-3 divide-y divide-slate-100">
          <li v-for="c in colaboradores" :key="c.usuario">
            <button type="button" class="flex w-full items-center gap-3 py-2.5 text-left hover:bg-slate-50" :class="usuarioEscolhido === chaveUsuario(c.usuario) ? 'bg-slate-50' : ''" @click="escolherUsuario(c.usuario)">
              <span class="shrink-0 rounded px-2 py-0.5 text-[0.6875rem] font-semibold" :class="TEXTO_PILULA[c.nivel]" :style="{ background: COR[c.nivel] }">{{ rotuloNivel(c.nivel) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold text-slate-900">{{ c.usuario }}</span>
                <span class="block truncate text-xs text-slate-500">{{ c.pontos }} {{ c.pontos === 1 ? 'ponto' : 'pontos' }}<template v-if="c.recorrencia"> · sinalizado em {{ c.recorrencia.vezes }} de {{ c.recorrencia.de }} auditorias anteriores</template></span>
              </span>
              <i class="fas fa-chevron-right text-[0.625rem] text-slate-400"></i>
            </button>
          </li>
        </ul>
      </div>

      <!-- Histórico -->
      <div class="ui-card p-5 xl:col-span-3">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-slate-900">Histórico · {{ auditoria.tipo }}</h3>
            <p class="text-xs text-slate-500">Pontos por nível nas últimas {{ historico.length || 12 }} auditorias. Clique numa coluna para abrir a atenção daquela auditoria.</p>
          </div>
          <ul class="flex flex-wrap gap-3 text-xs text-slate-600" aria-label="Legenda">
            <li v-for="n in NIVEIS" :key="n.nivel" class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm" :style="{ background: COR[n.nivel] }"></span>{{ n.rotulo }}</li>
          </ul>
        </div>
        <p v-if="calculandoHistorico" class="py-10 text-center text-sm text-slate-500"><i class="fas fa-spinner fa-spin mr-1.5"></i>Calculando o histórico…</p>
        <p v-else-if="historico.length < 2" class="py-10 text-center text-sm text-slate-500">Ainda sem auditorias anteriores deste tipo com os itens neste navegador.</p>
        <div v-else class="relative mt-3 overflow-x-auto" @mouseleave="dica = null">
          <svg :viewBox="`0 0 ${largura} ${altura}`" :width="largura" :height="altura" class="max-w-none text-slate-500" role="img" :aria-label="`Pontos de atenção por nível nas últimas ${historico.length} auditorias de ${auditoria.tipo}`">
            <!-- grade e eixo -->
            <g v-for="m in escala.marcas" :key="m">
              <line :x1="G.esq" :x2="largura - G.dir" :y1="y(m)" :y2="y(m)" stroke="currentColor" stroke-opacity="0.15" stroke-width="1" />
              <text :x="G.esq - 6" :y="y(m) + 3" text-anchor="end" font-size="10" fill="currentColor">{{ m }}</text>
            </g>
            <g v-for="(h, k) in historico" :key="h.id" class="cursor-pointer" @mouseenter="dica = { h, k }" @click="abrirAuditoria(h)">
              <!-- área de clique maior que a barra; a auditoria aberta ganha um fundo -->
              <rect :x="G.esq + k * G.coluna + 2" :y="G.topo - 8" :width="G.coluna - 4" :height="G.alturaPlot + G.base + 8" :fill="h.id === auditoria.id ? 'currentColor' : 'transparent'" :fill-opacity="h.id === auditoria.id ? 0.08 : 0" rx="6" />
              <rect v-for="(s, i) in segmentos(h)" :key="s.nivel" :x="xCentro(k) - G.barra / 2" :y="s.y" :width="G.barra" :height="s.altura" :rx="i === segmentos(h).length - 1 ? 4 : 1" :style="{ fill: COR[s.nivel] }" />
              <text v-if="totalDe(h)" :x="xCentro(k)" :y="y(totalDe(h)) - 5" text-anchor="middle" font-size="10" font-weight="600" fill="currentColor">{{ totalDe(h) }}</text>
              <text :x="xCentro(k)" :y="G.topo + G.alturaPlot + 16" text-anchor="middle" font-size="10" :font-weight="h.id === auditoria.id ? 700 : 400" fill="currentColor">{{ curto(h.data) }}</text>
              <text :x="xCentro(k)" :y="G.topo + G.alturaPlot + 30" text-anchor="middle" font-size="9" fill="currentColor" fill-opacity="0.7">{{ h.usuarios.length ? `${h.usuarios.length} colab.` : '—' }}</text>
            </g>
            <line :x1="G.esq" :x2="largura - G.dir" :y1="y(0)" :y2="y(0)" stroke="currentColor" stroke-opacity="0.35" stroke-width="1" />
          </svg>
          <!-- dica ao passar o mouse -->
          <div v-if="dica" class="pointer-events-none absolute z-10 w-52 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg" :style="{ left: `${Math.min(xCentro(dica.k) + 18, largura - 216)}px`, top: '8px' }">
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
    </div>

    <!-- Filtro ativo -->
    <p v-if="nivelEscolhido || usuarioEscolhido" class="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      Mostrando<template v-if="nivelEscolhido"> nível <b>{{ rotuloNivel(nivelEscolhido) }}</b></template><template v-if="usuarioEscolhido"> de <b>{{ colaboradores.find(c => chaveUsuario(c.usuario) === usuarioEscolhido)?.usuario }}</b></template>.
      <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="nivelEscolhido = null; usuarioEscolhido = ''">Mostrar tudo</button>
    </p>

    <!-- Pontos -->
    <div v-if="!visiveis.length" class="ui-card p-8 text-center text-slate-600">
      <p class="font-semibold text-slate-800">Nenhum ponto de atenção{{ nivelEscolhido || usuarioEscolhido ? ' com esse filtro' : '' }}</p>
      <p class="mt-1 text-sm">A ausência de ponto não substitui a conferência habitual.</p>
    </div>
    <article v-for="p in visiveis" :key="p.id" class="ui-card overflow-hidden">
      <header class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div class="min-w-0">
          <p class="flex flex-wrap items-center gap-2 text-xs">
            <span class="rounded px-2 py-0.5 font-semibold" :class="TEXTO_PILULA[p.nivel]" :style="{ background: COR[p.nivel] }">{{ rotuloNivel(p.nivel) }}</span>
            <span class="font-semibold text-slate-800"><i class="fas fa-user mr-1 text-slate-400"></i>{{ p.usuario }}</span>
          </p>
          <h3 class="mt-1 text-base font-semibold text-slate-900">{{ p.titulo }}</h3>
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
        <!-- Colaborador × equipe (taxa) -->
        <div v-if="p.sinal.taxas" class="space-y-1.5 text-xs">
          <div class="flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Colaborador</span><span class="h-2.5 rounded" :style="{ width: `${Math.max(2, (p.sinal.taxas.colaborador / Math.max(p.sinal.taxas.colaborador, p.sinal.taxas.equipe)) * 60)}%`, background: COR[p.nivel] }"></span><span class="tabular-nums text-slate-700">{{ pct(p.sinal.taxas.colaborador) }}</span></div>
          <div class="flex items-center gap-2"><span class="w-24 shrink-0 text-slate-500">Equipe</span><span class="h-2.5 rounded bg-slate-300" :style="{ width: `${Math.max(2, (p.sinal.taxas.equipe / Math.max(p.sinal.taxas.colaborador, p.sinal.taxas.equipe)) * 60)}%` }"></span><span class="tabular-nums text-slate-700">{{ pct(p.sinal.taxas.equipe) }}</span></div>
        </div>
        <!-- Equipe × colaborador nos blocos comparados (retomada) -->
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
  </section>
</template>

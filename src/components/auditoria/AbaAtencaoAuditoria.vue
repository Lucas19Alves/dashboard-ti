<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import UiTabela from '../ui/UiTabela.vue'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useRubStore } from '../../stores/rubStore'
import { useProdutos } from '../../composables/useProdutos'
import { conferenciaAuditorias } from '../../rub/extras'
import { NIVEIS, contarPorNivel, historicoDeAtencao, pontosDeAtencao, recorrenciaDeUsuarios, rotuloNivel } from '../../utils/auditoria/atencaoAuditoria'
import { formatarData } from '../../utils/data'
import { inteiro } from '../../utils/formato'

// Aba "Atenção" da auditoria (aberta pelo endereço ?aba=atencao). Pontos de atenção por nível:
// sinais das leituras do coletor e cruzamentos com o RUB, com o histórico das auditorias do mesmo tipo.
const props = defineProps({
  auditoria: { type: Object, required: true },
  analise: { type: Object, required: true } // resultado de analisarSinaisAuditoria (página)
})
const router = useRouter()
const store = useAuditoriasStore()
const rub = useRubStore()
const { todos: produtos } = useProdutos()

// ---------- Histórico (calculado depois de a aba aparecer) ----------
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
const recorrentes = computed(() => [...recorrencia.value.values()].filter(r => r.vezes >= 2).sort((a, b) => b.vezes - a.vezes))

// ---------- Pontos ----------
const reincidenciasRub = computed(() => new Map(rub.lista('reincidencias').map(r => [String(r.CODIGO ?? '').trim(), Number(r.U0_ID_PRODUTO) || 0])))
const conferencia = computed(() => conferenciaAuditorias(rub.grupos, [props.auditoria]).find(l => l.auditoriaId === props.auditoria.id) || null)
const pontos = computed(() => pontosDeAtencao({
  auditoria: props.auditoria,
  sinais: props.analise.sinais || [],
  produtos: produtos.value,
  reincidenciasRub: reincidenciasRub.value,
  conferencia: conferencia.value,
  recorrencia: recorrencia.value
}))
const porNivel = computed(() => contarPorNivel(pontos.value))
const categorias = computed(() => [...new Set(pontos.value.map(p => p.categoria))])
const nivelEscolhido = ref(null)
const categoriaEscolhida = ref('')
const visiveis = computed(() => pontos.value.filter(p => (!nivelEscolhido.value || p.nivel === nivelEscolhido.value) && (!categoriaEscolhida.value || p.categoria === categoriaEscolhida.value)))

const COR = {
  4: { pilula: 'bg-red-600 text-white', numero: 'text-red-700', barra: 'bg-red-600', ponto: 'bg-red-600' },
  3: { pilula: 'bg-orange-500 text-white', numero: 'text-orange-700', barra: 'bg-orange-500', ponto: 'bg-orange-500' },
  2: { pilula: 'bg-amber-300 text-amber-950', numero: 'text-amber-700', barra: 'bg-amber-300', ponto: 'bg-amber-300' },
  1: { pilula: 'bg-slate-200 text-slate-800', numero: 'text-slate-700', barra: 'bg-slate-300', ponto: 'bg-slate-300' }
}

// ---------- Gráfico do histórico ----------
const maiorTotal = computed(() => Math.max(1, ...historico.value.map(h => Object.values(h.porNivel).reduce((s, n) => s + n, 0))))
const segmentos = h => NIVEIS.map(n => ({ nivel: n.nivel, qtd: h.porNivel[n.nivel] || 0 })).filter(s => s.qtd)
const pct = v => `${Number(v || 0).toFixed(1).replace('.', ',')}%`
const curto = iso => formatarData(iso).slice(0, 5)

// ---------- Tabelas ----------
const colunasSinal = sinal => [
  { chave: 'linhaPlanilha', titulo: 'Linha', tipo: 'numero' },
  { chave: 'dataHora', titulo: 'Data e hora', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'classe', titulo: 'Classe', tipo: 'categoria', rapido: true },
  { chave: 'local', titulo: 'Local', tipo: 'categoria', rapido: true },
  ...(sinal.tipo === 'retomada' || sinal.tipo === 'historico' ? [{ chave: 'ultimoLocal', titulo: 'Local anterior', tipo: 'categoria' }] : []),
  { chave: 'usuario', titulo: 'Usuário', tipo: 'categoria', rapido: true },
  ...(sinal.tipo === 'excecoes' ? [{ chave: 'situacao', titulo: 'Situação', tipo: 'categoria' }] : []),
  ...(sinal.tipo === 'estoque' ? [{ chave: 'estoque', titulo: 'Estoque', tipo: 'numero' }, { chave: 'diasSemVenda', titulo: 'Dias sem venda', tipo: 'numero' }] : [])
]
const EXTRAS_ITEM = {
  ultimaVenda: { titulo: 'Última venda', tipo: 'data' },
  vezes: { titulo: 'Vezes pendente (RUB)', tipo: 'numero' },
  diasSemVenda: { titulo: 'Dias sem venda', tipo: 'numero' },
  foraDaVenda: { titulo: 'Fora da venda', tipo: 'numero' },
  transito: { titulo: 'No trânsito', tipo: 'numero' },
  usuario: { titulo: 'Quem leu', tipo: 'categoria', rapido: true }
}
const colunasItens = itens => [
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'setor', titulo: 'Setor', tipo: 'categoria', rapido: true },
  { chave: 'local', titulo: 'Local', tipo: 'categoria', rapido: true },
  { chave: 'estoque', titulo: 'Estoque', tipo: 'numero' },
  ...Object.entries(EXTRAS_ITEM).filter(([k]) => itens.some(i => i[k] !== undefined)).map(([chave, c]) => ({ chave, ...c }))
]
const maiorComparacao = s => Math.max(1, ...(s.comparacao || []).map(b => b.equipe))
</script>

<template>
  <section class="space-y-5" aria-label="Pontos de atenção da auditoria">
    <!-- Resumo por nível -->
    <div class="ui-card p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">Pontos de atenção</h2>
          <p class="mt-1 max-w-[90ch] text-sm leading-relaxed text-slate-600">Leituras do coletor fora do padrão e cruzamentos com o que o RUB registrou para cada produto. Nenhum ponto prova erro ou fraude: cada um mostra o que foi visto, os números e o que conferir.</p>
        </div>
        <p class="text-xs text-slate-500">{{ inteiro(analise.totalLeituras) }} leituras · {{ inteiro(analise.leiturasComHorario) }} com data, hora e usuário</p>
      </div>
      <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <button v-for="n in NIVEIS" :key="n.nivel" type="button" class="rounded-xl border p-3 text-left transition hover:bg-slate-50" :class="nivelEscolhido === n.nivel ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'" :title="n.descricao" @click="nivelEscolhido = nivelEscolhido === n.nivel ? null : n.nivel">
          <span class="flex items-center gap-1.5 text-xs font-semibold text-slate-600"><span class="size-2.5 rounded-full" :class="COR[n.nivel].ponto"></span>{{ n.rotulo }}</span>
          <span class="mt-1 block text-2xl font-semibold tabular-nums" :class="porNivel[n.nivel] ? COR[n.nivel].numero : 'text-slate-400'">{{ porNivel[n.nivel] }}</span>
          <span class="block text-[0.6875rem] leading-snug text-slate-500">{{ n.descricao }}</span>
        </button>
      </div>
    </div>

    <!-- Histórico -->
    <div class="grid gap-4 xl:grid-cols-3">
      <div class="ui-card p-5 xl:col-span-2">
        <h3 class="text-sm font-semibold text-slate-900">Histórico · últimas {{ historico.length || 12 }} auditorias de {{ auditoria.tipo }}</h3>
        <p class="text-xs text-slate-500">Sinais de leitura por nível em cada auditoria e o % pendente embaixo. Clique numa barra para abrir a atenção daquela auditoria.</p>
        <p v-if="calculandoHistorico" class="py-8 text-center text-sm text-slate-500"><i class="fas fa-spinner fa-spin mr-1.5"></i>Calculando o histórico…</p>
        <p v-else-if="historico.length < 2" class="py-8 text-center text-sm text-slate-500">Ainda sem auditorias anteriores deste tipo com os itens neste navegador.</p>
        <div v-else class="mt-4 flex h-48 items-end gap-1.5 overflow-x-auto pb-1">
          <button v-for="h in historico" :key="h.id" type="button" class="group flex min-w-[2.75rem] flex-1 flex-col items-center gap-1" :title="`${formatarData(h.data)}: ${Object.values(h.porNivel).reduce((s, n) => s + n, 0)} sinais · ${pct(h.pendente)} pendente`" @click="router.push({ path: `/auditoria/${h.id}`, query: { aba: 'atencao' } })">
            <span class="text-[0.6875rem] tabular-nums text-slate-500">{{ Object.values(h.porNivel).reduce((s, n) => s + n, 0) || '' }}</span>
            <span class="flex w-full max-w-[2.25rem] flex-col-reverse overflow-hidden rounded-t" :class="h.id === auditoria.id ? 'ring-2 ring-slate-900 ring-offset-1' : ''" :style="{ height: `${Math.max(4, (Object.values(h.porNivel).reduce((s, n) => s + n, 0) / maiorTotal) * 120)}px` }">
              <span v-for="s in segmentos(h)" :key="s.nivel" class="w-full" :class="COR[s.nivel].barra" :style="{ flexGrow: s.qtd }"></span>
              <span v-if="!segmentos(h).length" class="w-full flex-1 bg-emerald-200"></span>
            </span>
            <span class="text-[0.6875rem] font-semibold tabular-nums" :class="h.id === auditoria.id ? 'text-slate-900' : 'text-slate-500'">{{ curto(h.data) }}</span>
            <span class="text-[0.625rem] tabular-nums text-slate-400">{{ pct(h.pendente) }}</span>
          </button>
        </div>
      </div>
      <div class="ui-card p-5">
        <h3 class="text-sm font-semibold text-slate-900">Colaboradores que se repetem</h3>
        <p class="text-xs text-slate-500">Sinalizados em 2 ou mais das auditorias anteriores deste tipo. Um sinal recorrente sobe um nível.</p>
        <p v-if="!recorrentes.length" class="py-6 text-sm text-emerald-700"><i class="fas fa-circle-check mr-1.5"></i>Ninguém se repete no histórico.</p>
        <ul v-else class="mt-3 divide-y divide-slate-100">
          <li v-for="r in recorrentes.slice(0, 8)" :key="r.usuario" class="flex items-center justify-between gap-3 py-2 text-sm">
            <span class="min-w-0 truncate font-medium text-slate-800">{{ r.usuario }}</span>
            <span class="shrink-0 text-xs tabular-nums text-slate-500">{{ r.vezes }} de {{ r.de }} · última {{ formatarData(r.ultima) }}</span>
          </li>
        </ul>
      </div>
    </div>

    <!-- Filtro por assunto -->
    <div v-if="categorias.length > 1" class="flex flex-wrap items-center gap-2">
      <button type="button" class="ui-badge" :class="!categoriaEscolhida ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'" @click="categoriaEscolhida = ''">Todos ({{ pontos.length }})</button>
      <button v-for="c in categorias" :key="c" type="button" class="ui-badge" :class="categoriaEscolhida === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'" @click="categoriaEscolhida = categoriaEscolhida === c ? '' : c">{{ c }} ({{ pontos.filter(p => p.categoria === c).length }})</button>
      <button v-if="nivelEscolhido" type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="nivelEscolhido = null">Mostrar todos os níveis</button>
    </div>

    <!-- Pontos -->
    <div v-if="!visiveis.length" class="ui-card p-8 text-center text-slate-600">
      <p class="font-semibold text-slate-800">Nenhum ponto de atenção{{ nivelEscolhido || categoriaEscolhida ? ' com esse filtro' : '' }}</p>
      <p class="mt-1 text-sm">A ausência de ponto não substitui a conferência habitual.</p>
    </div>
    <article v-for="p in visiveis" :key="p.id" class="ui-card overflow-hidden">
      <header class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div class="min-w-0">
          <p class="flex flex-wrap items-center gap-2 text-xs">
            <span class="rounded-full px-2 py-0.5 font-semibold" :class="COR[p.nivel].pilula">{{ rotuloNivel(p.nivel) }}</span>
            <span class="font-medium text-slate-500">{{ p.categoria }}</span>
          </p>
          <h3 class="mt-1 text-base font-semibold text-slate-900">{{ p.titulo }}</h3>
          <p v-if="p.usuario" class="text-sm text-slate-600"><i class="fas fa-user mr-1 text-slate-400"></i>{{ p.usuario }}</p>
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
        <!-- Equipe × colaborador nos blocos comparados (sinal de retomada) -->
        <div v-if="p.sinal?.comparacao" class="space-y-2">
          <div v-for="b in p.sinal.comparacao" :key="b.periodo" class="text-xs">
            <p class="font-semibold text-slate-600">{{ b.periodo }}</p>
            <div class="mt-1 flex items-center gap-2"><span class="w-24 text-slate-500">Equipe</span><span class="h-2.5 rounded bg-slate-300" :style="{ width: `${(b.equipe / maiorComparacao(p.sinal)) * 60}%` }"></span><span class="tabular-nums text-slate-700">{{ b.equipe }}</span></div>
            <div class="mt-1 flex items-center gap-2"><span class="w-24 text-slate-500">Colaborador</span><span class="h-2.5 rounded bg-orange-500" :style="{ width: `${(b.usuario / maiorComparacao(p.sinal)) * 60}%` }"></span><span class="tabular-nums text-slate-700">{{ b.usuario }}</span></div>
          </div>
        </div>
        <div v-if="p.sinal?.contextoHistorico?.length" class="rounded-lg bg-blue-50 px-4 py-3 text-xs text-blue-900">
          <p v-for="(linha, k) in p.sinal.contextoHistorico" :key="k" class="mt-1 first:mt-0">{{ linha }}</p>
        </div>
        <p class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><b class="font-semibold">O que fazer:</b> {{ p.acao }}</p>
        <p v-if="p.criterio" class="text-xs text-slate-500">Critério: {{ p.criterio }}</p>
        <details v-if="p.sinal?.registros?.length || p.itens?.length">
          <summary class="cursor-pointer text-sm font-semibold text-blue-700">{{ p.sinal ? `Conferir registros (${p.sinal.registros.length})` : `Ver os itens (${p.itens.length})` }}</summary>
          <div class="mt-3">
            <UiTabela v-if="p.sinal" :id="`atencao-${p.id}`" :titulo="p.titulo" :itens="p.sinal.registros" :colunas="colunasSinal(p.sinal)" :ordem-inicial="{ chave: 'dataHora', direcao: 'asc' }" />
            <UiTabela v-else :id="`atencao-${p.id}`" :titulo="p.titulo" :itens="p.itens" :colunas="colunasItens(p.itens)" />
          </div>
        </details>
      </div>
    </article>
  </section>
</template>

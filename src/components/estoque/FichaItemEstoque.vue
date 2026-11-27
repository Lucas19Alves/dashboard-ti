<script setup>
import { computed, ref } from 'vue'
import { useVencimentosStore } from '../../stores/vencimentosStore'
import { useNaoVinculadosStore } from '../../stores/naoVinculadosStore'
import { TIPOS_PROBLEMA } from '../../utils/estoque/problemasEstoque'
import { formatarQuantidade } from '../../utils/estoque/estoqueTotal'
import { useAnaliseEstoque } from '../../composables/useAnaliseEstoque'
import UiModal from '../ui/UiModal.vue'
import { formatarData } from '../../utils/data'
import { useInteligencia } from '../../composables/useInteligencia'

// Tudo o que o sistema sabe de um código: estoque total, situação atual, histórico nas auditorias
// de leitura, validades e não vinculado.
const props = defineProps({
  codigo: { type: String, required: true },
  indice: { type: Object, required: true },
  problemas: { type: Array, default: () => [] }
})
const emit = defineEmits(['close'])

const registro = computed(() => props.indice.itens.get(props.codigo) || null)
const { total, infoEstoqueTotal } = useAnaliseEstoque()
const planilha = computed(() => total.value?.get(props.codigo) || null)
const validades = computed(() => useVencimentosStore().itens.filter(v => String(v._codigo).trim() === props.codigo).sort((a, b) => String(a._validadeISO).localeCompare(String(b._validadeISO))))
const naoVinculado = computed(() => useNaoVinculadosStore().itens.find(i => i.codigo === props.codigo) || null)
const titulo = computed(() => registro.value?.produto || planilha.value?.produto || naoVinculado.value?.produto || validades.value[0]?._produto || props.codigo)
// Inteligência: etapa (depósito, gôndola, sem local...), diagnóstico e linha do tempo do item.
const { analiseDoItem } = useInteligencia()
const analise = computed(() => analiseDoItem(props.codigo))
// Os problemas das listas do Estoque já trazem o diagnóstico deles; os da inteligência que dizem o mesmo não se repetem.
const MESMO_PROBLEMA = { reincidencia: ['nao-achado', 'estoque-fantasma'], semEstoque: ['gondola-sem-sistema'], parado: ['parado'] }
const diagnosticos = computed(() => {
  const cobertos = new Set(props.problemas.flatMap(p => MESMO_PROBLEMA[p.tipo] || []))
  return analise.value.diagnosticos.filter(d => !cobertos.has(d.regra))
})
const mostrarTudo = ref(false)
const eventos = computed(() => (mostrarTudo.value ? analise.value.linhaDoTempo : analise.value.linhaDoTempo.slice(0, 12)))
const COR_ETAPA = { 'sem-local': 'bg-blue-50 text-blue-800', transito: 'bg-violet-50 text-violet-800', deposito: 'bg-amber-50 text-amber-800', 'nao-achado': 'bg-red-50 text-red-700', gondola: 'bg-emerald-50 text-emerald-700', estoque: 'bg-slate-100 text-slate-700', 'sem-estoque': 'bg-slate-100 text-slate-500' }
const COR_EVENTO = { bom: 'bg-emerald-500', ruim: 'bg-red-500', alerta: 'bg-amber-500', neutro: 'bg-slate-400' }
const GRAVIDADE = { 3: 'border-red-200 bg-red-50/60', 2: 'border-amber-200 bg-amber-50/60', 1: 'border-slate-200 bg-slate-50' }

const br = iso => formatarData(iso, '—')
const dadosPlanilha = computed(() => {
  const t = planilha.value
  if (!t) return []
  return [
    { rotulo: 'Estoque', valor: formatarQuantidade(t.estoque, t.unidade) },
    { rotulo: 'Indisponível', valor: t.indisponivel ? formatarQuantidade(t.indisponivel, t.unidade) : '—' },
    { rotulo: 'Dias sem venda', valor: t.diasSemVenda ?? '—' },
    { rotulo: 'Última venda', valor: br(t.ultimaVenda) },
    { rotulo: 'Última compra', valor: br(t.ultimaCompra) },
    { rotulo: 'Ranking de vendas', valor: t.ranking ? `${t.ranking.toLocaleString('pt-BR')}º` : '—' },
    { rotulo: 'Classe', valor: t.classe || '—' },
    { rotulo: 'Gerenciado', valor: t.gerenciado ? 'Sim' : 'Não' }
  ]
})
const resumo = computed(() => {
  const r = registro.value
  if (!r) return []
  const t = planilha.value
  return [
    { rotulo: 'Local vinculado', valor: r.local || '—' },
    { rotulo: t ? 'Estoque na última auditoria' : 'Estoque', valor: r.estoque?.toLocaleString('pt-BR') ?? '—' },
    { rotulo: t ? 'Sem venda (na auditoria)' : 'Dias sem venda', valor: r.diasSemVenda ?? '—' },
    { rotulo: 'Última leitura', valor: r.ultimaLeitura ? br(r.ultimaLeitura) : 'Nunca' },
    { rotulo: 'Lido', valor: `${r.leituras} de ${r.aparicoes}` },
    { rotulo: 'Valor em falta', valor: r.valorEmFalta ? r.valorEmFalta.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
  ]
})
</script>

<template>
  <UiModal :title="titulo" :subtitle="`${codigo}${(registro || planilha) ? ` · ${(registro || planilha).setor}` : ''}${(registro || planilha)?.fornecedor ? ` · ${(registro || planilha).fornecedor}` : ''}`" width="max-w-3xl" @close="emit('close')">
    <div class="space-y-5">
      <!-- Onde o item está e o que fazer -->
      <section class="space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded-full px-2.5 py-1 text-xs font-semibold" :class="COR_ETAPA[analise.etapa.etapa]"><i class="fas fa-location-crosshairs mr-1" aria-hidden="true"></i>{{ analise.etapa.rotulo }}</span>
          <span v-if="analise.giro" class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{{ analise.giro.venda > 0 ? `Vende ~${analise.giro.venda.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/dia${analise.giro.cobertura !== null ? ` · dura ~${Math.round(analise.giro.cobertura)} dias` : ''}` : 'Sem giro nas fotos' }}</span>
          <span class="text-[0.6875rem] text-slate-400">{{ analise.fotos ? `${analise.fotos} fotos do estoque` : 'Sem fotos do estoque ainda' }}</span>
        </div>
        <article v-for="p in problemas" :key="p.tipo" class="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5">
          <p class="text-xs font-semibold text-slate-600"><i :class="[TIPOS_PROBLEMA[p.tipo].icone, 'mr-1']"></i>{{ TIPOS_PROBLEMA[p.tipo].rotulo }}</p>
          <p class="text-sm text-slate-800">{{ p.diagnostico }}</p>
        </article>
        <article v-for="d in diagnosticos" :key="d.regra" class="rounded-lg border px-3 py-2.5" :class="GRAVIDADE[d.gravidade]">
          <p class="text-xs font-semibold text-slate-600">{{ d.titulo }}</p>
          <p class="text-sm text-slate-800">{{ d.detalhe }} <b class="font-semibold">{{ d.acao }}</b></p>
        </article>
        <p v-if="!problemas.length && !diagnosticos.length" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><i class="fas fa-circle-check mr-1" aria-hidden="true"></i>Nada de errado com este item.</p>
      </section>

      <section v-if="planilha">
        <h3 class="mb-2 text-sm font-semibold text-slate-900">Estoque total <span class="text-xs font-normal text-slate-500">planilha de {{ br(infoEstoqueTotal?.importadoEm?.slice(0, 10)) }}</span></h3>
        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="r in dadosPlanilha" :key="r.rotulo" class="rounded-lg bg-blue-50/60 px-3 py-2">
            <dt class="text-xs text-slate-500">{{ r.rotulo }}</dt>
            <dd class="truncate font-semibold tabular-nums text-slate-900" :title="String(r.valor)">{{ r.valor }}</dd>
          </div>
        </dl>
      </section>
      <p v-else-if="total" class="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">Este código não está na planilha de estoque total (sem estoque na loja).</p>

      <dl v-if="resumo.length" class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div v-for="r in resumo" :key="r.rotulo" class="rounded-lg bg-slate-50 px-3 py-2">
          <dt class="text-xs text-slate-500">{{ r.rotulo }}</dt>
          <dd class="font-semibold tabular-nums text-slate-900">{{ r.valor }}</dd>
        </div>
      </dl>
      <p v-else class="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">Este código não aparece em nenhuma auditoria de Presença ou Ruptura.</p>

      <section v-if="naoVinculado || validades.length" class="grid gap-3 md:grid-cols-2">
        <div v-if="naoVinculado" class="rounded-lg border border-slate-200 p-3 text-sm">
          <p class="text-xs font-semibold text-slate-500">Não vinculado</p>
          <p class="mt-1">{{ naoVinculado.status === 'resolvido' ? `Vinculado em ${br(naoVinculado.resolvidoEm)}` : `Sem local desde ${br(naoVinculado.primeiroVisto)}` }}</p>
          <p v-if="naoVinculado.status !== 'resolvido' && naoVinculado.sugestao?.local" class="text-xs text-slate-500">Sugerido: <b>{{ naoVinculado.sugestao.local }}</b></p>
        </div>
        <div v-if="validades.length" class="rounded-lg border border-slate-200 p-3 text-sm">
          <p class="text-xs font-semibold text-slate-500">Validades</p>
          <p v-for="v in validades.slice(0, 3)" :key="v._validadeISO" class="mt-1 tabular-nums">{{ br(v._validadeISO) }} <span class="text-xs text-slate-500">{{ v._estoque }} un.</span></p>
        </div>
      </section>

      <!-- Linha do tempo: estoque (fotos), auditorias, validades, local e tarefas -->
      <section v-if="analise.linhaDoTempo.length">
        <h3 class="mb-2 text-sm font-semibold text-slate-900">Linha do tempo</h3>
        <ol class="relative space-y-3 border-l border-slate-200 pl-5">
          <li v-for="(e, k) in eventos" :key="k" class="relative">
            <span class="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full ring-2 ring-white" :class="COR_EVENTO[e.tom]"></span>
            <p class="text-xs text-slate-500"><span class="tabular-nums">{{ br(e.data) }}</span><span v-if="e.futuro" class="ml-1 rounded bg-amber-50 px-1 font-semibold text-amber-700">a vencer</span></p>
            <p class="text-sm font-semibold text-slate-900"><RouterLink v-if="e.auditoriaId" :to="`/auditoria/${e.auditoriaId}`" class="hover:text-blue-700 hover:underline">{{ e.titulo }}</RouterLink><template v-else>{{ e.titulo }}</template></p>
            <p class="text-xs text-slate-600">{{ e.detalhe }}</p>
          </li>
        </ol>
        <button v-if="analise.linhaDoTempo.length > 12" type="button" class="mt-2 text-xs font-semibold text-blue-700 hover:underline" @click="mostrarTudo = !mostrarTudo">{{ mostrarTudo ? 'Mostrar menos' : `Ver os ${analise.linhaDoTempo.length} eventos` }}</button>
      </section>
    </div>
  </UiModal>
</template>

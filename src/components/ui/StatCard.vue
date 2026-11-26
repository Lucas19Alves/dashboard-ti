<script setup>
import { computed, getCurrentInstance, ref } from 'vue'
import { useRouter } from 'vue-router'
import UiModal from './UiModal.vue'
import UiListaItens from './UiListaItens.vue'

// Cartão de número. Todo cartão é clicável e se expande:
// - com `@abrir`, quem usa decide o que abrir (ex.: um modal próprio);
// - senão, abre uma janela com o número, a explicação (`explicacao`), o detalhamento (`detalhes`)
//   e a lista dos itens (`itens` + `colunas`), com o botão `to` para ir à página completa;
// - só com `to` e nada para mostrar, vai direto para a página.
const props = defineProps({
  title: { type: String, required: true },
  value: { type: [String, Number], default: 0 },
  description: { type: String, default: '' },
  icon: { type: String, default: 'fas fa-chart-simple' },
  tone: { type: String, default: 'blue' },
  critical: { type: Boolean, default: false },
  // O que mostra ao expandir.
  explicacao: { type: String, default: '' },
  detalhes: { type: Array, default: () => [] }, // [{ rotulo, valor, destaque? }]
  itens: { type: Array, default: null },
  colunas: { type: Array, default: () => [] },
  facetas: { type: Array, default: () => [] },
  ordemInicial: { type: Object, default: () => ({ chave: null, direcao: 'desc' }) },
  // Clique numa linha da lista (ex.: abrir a auditoria). A janela fecha antes.
  aoClicarItem: { type: Function, default: null },
  to: { type: [String, Object], default: null },
  rotuloTo: { type: String, default: 'Abrir a página completa' }
})
const emit = defineEmits(['abrir'])
// Dois elementos na raiz (cartão e janela): classes de quem usa vão para o cartão.
defineOptions({ inheritAttrs: false })

// O tom aparece só no marcador ao lado do título; o número fica na cor do texto
// (vermelho apenas quando é crítico). Cor na tela = informação, não decoração.
const tones = {
  blue: 'bg-blue-600',
  indigo: 'bg-indigo-500',
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-red-600'
}

const router = useRouter()
const instancia = getCurrentInstance()
const aberto = ref(false)
const temLista = computed(() => Array.isArray(props.itens) && props.colunas.length > 0)
const temConteudo = computed(() => temLista.value || props.detalhes.length > 0 || Boolean(props.explicacao))
const dica = computed(() => (temLista.value || instancia?.vnode.props?.onAbrir ? 'Ver os itens' : props.to && !temConteudo.value ? 'Abrir' : 'Ver detalhes'))

const abrir = () => {
  if (instancia?.vnode.props?.onAbrir) { emit('abrir'); return }
  if (props.to && !temConteudo.value) { router.push(props.to); return }
  aberto.value = true
}
const irPara = () => { aberto.value = false; router.push(props.to) }
const clicarItem = (item) => { if (!props.aoClicarItem) return; aberto.value = false; props.aoClicarItem(item) }
</script>

<template>
  <button
    type="button"
    class="ui-card ui-card-hover group block min-h-32 w-full p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
    :aria-label="`${title}: ${value}. ${dica}`"
    v-bind="$attrs"
    @click="abrir"
  >
    <span class="flex items-center gap-2">
      <span class="size-2 shrink-0 rounded-full" :class="tones[props.tone] || tones.blue" aria-hidden="true"></span>
      <span class="truncate text-[0.8125rem] font-semibold text-slate-600">{{ title }}</span>
      <i :class="[icon, 'ml-auto text-xs text-slate-300']" aria-hidden="true"></i>
    </span>
    <span class="mt-2.5 block text-[2rem] font-semibold leading-none tracking-tight tabular-nums" :class="critical ? 'text-red-700' : 'text-slate-900'">
      {{ value }}
    </span>
    <span class="mt-2 block text-xs leading-relaxed text-slate-500">{{ description }}</span>
    <span class="mt-2 flex items-center gap-1 text-[0.6875rem] font-semibold text-blue-700 opacity-70 transition group-hover:opacity-100">{{ dica }}<i class="fas fa-chevron-right text-[0.5625rem]" aria-hidden="true"></i></span>
  </button>

  <UiModal v-if="aberto" :title="title" :subtitle="description" :width="temLista ? 'max-w-6xl' : 'max-w-lg'" @close="aberto = false">
    <div class="space-y-4">
      <div class="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
        <span class="inline-flex size-11 items-center justify-center rounded-xl bg-white shadow-sm" :class="critical ? 'text-red-700' : 'text-blue-700'"><i :class="[icon, 'text-lg']" aria-hidden="true"></i></span>
        <p class="text-3xl font-semibold tabular-nums tracking-tight" :class="critical ? 'text-red-700' : 'text-slate-900'">{{ value }}</p>
      </div>
      <p v-if="explicacao" class="text-sm leading-relaxed text-slate-600">{{ explicacao }}</p>
      <dl v-if="detalhes.length" class="divide-y divide-slate-100 rounded-xl border border-slate-200">
        <div v-for="d in detalhes" :key="d.rotulo" class="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
          <dt class="text-slate-600">{{ d.rotulo }}</dt>
          <dd class="font-semibold tabular-nums" :class="d.destaque ? 'text-red-700' : 'text-slate-900'">{{ d.valor }}</dd>
        </div>
      </dl>
      <UiListaItens v-if="temLista" :itens="itens" :colunas="colunas" :facetas="facetas" :titulo="title" :ordem-inicial="ordemInicial" :clicavel="Boolean(aoClicarItem)" @linha="clicarItem" />
      <p v-else-if="Array.isArray(itens) && !itens.length" class="text-sm text-slate-500">Nenhum item.</p>
    </div>
    <template v-if="to" #footer>
      <button type="button" class="ui-btn-secondary px-3 py-2 text-xs" @click="irPara"><i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>{{ rotuloTo }}</button>
    </template>
  </UiModal>
</template>

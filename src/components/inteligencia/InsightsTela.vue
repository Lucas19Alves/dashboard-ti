<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import UiModal from '../ui/UiModal.vue'
import UiListaItens from '../ui/UiListaItens.vue'
import { useInteligencia } from '../../composables/useInteligencia'

// Alertas inteligentes de uma tela (até 3): previsões, perdas sem explicação e anomalias do assunto
// dela. Cada um diz o que aconteceu, o que fazer e em que se baseia (com a taxa de acerto quando é
// previsão). Clicar abre os itens ou a tela certa.
const props = defineProps({ tela: { type: String, required: true } })
const router = useRouter()
const { insights } = useInteligencia()
const lista = computed(() => (insights.value[props.tela] || []).slice(0, 3))
const aberto = ref(null)
const TOM = {
  ruim: { borda: 'border-l-red-500', icone: 'text-red-600 bg-red-50' },
  alerta: { borda: 'border-l-amber-500', icone: 'text-amber-600 bg-amber-50' },
  neutro: { borda: 'border-l-blue-500', icone: 'text-blue-600 bg-blue-50' }
}
const abrir = (i) => {
  if (i.lista) aberto.value = i
  else if (i.to) router.push(i.to)
}
</script>

<template>
  <section v-if="lista.length" aria-label="Previsões e alertas" class="space-y-2">
    <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i>Previsões e alertas</p>
    <div class="grid gap-3" :class="lista.length === 1 ? '' : lista.length === 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-3'">
      <button v-for="i in lista" :key="i.id" type="button" class="ui-card ui-card-hover flex items-start gap-3 border-l-4 p-4 text-left" :class="(TOM[i.tom] || TOM.neutro).borda" @click="abrir(i)">
        <span class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg" :class="(TOM[i.tom] || TOM.neutro).icone"><i :class="i.icone" aria-hidden="true"></i></span>
        <span class="min-w-0">
          <span class="block text-sm font-semibold text-slate-900">{{ i.titulo }}</span>
          <span class="mt-0.5 block text-xs leading-relaxed text-slate-600">{{ i.detalhe }}</span>
          <span class="mt-1.5 block text-[0.6875rem] leading-relaxed text-slate-400"><i class="fas fa-circle-info mr-1" aria-hidden="true"></i>{{ i.evidencia }}</span>
          <span v-if="i.lista || i.to" class="mt-1.5 inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-blue-700">{{ i.lista ? 'Ver os itens' : 'Abrir' }}<i class="fas fa-chevron-right text-[0.5625rem]" aria-hidden="true"></i></span>
        </span>
      </button>
    </div>
    <UiModal v-if="aberto" :title="aberto.lista.titulo" :subtitle="aberto.titulo" width="max-w-6xl" @close="aberto = null">
      <div class="space-y-3">
        <p class="text-sm text-slate-600">{{ aberto.detalhe }}</p>
        <p class="text-xs text-slate-500"><i class="fas fa-circle-info mr-1" aria-hidden="true"></i>{{ aberto.evidencia }}</p>
        <UiListaItens :itens="aberto.lista.itens" :colunas="aberto.lista.colunas" :titulo="aberto.lista.titulo" />
      </div>
    </UiModal>
  </section>
</template>

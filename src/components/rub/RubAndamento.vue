<script setup>
import { computed, ref, watch } from 'vue'
import { useRubStore } from '../../stores/rubStore'
import EtapasColeta from './EtapasColeta.vue'

// Andamento da atualização pelo RUB em qualquer tela do painel (canto inferior direito), com o status
// de cada parte. Some sozinho alguns segundos depois de concluir; erro fica até a pessoa fechar.
const rub = useRubStore()
const fechado = ref(false)
let timer = null

const visivel = computed(() => !fechado.value && ['conectado', 'recebendo', 'concluido', 'erro'].includes(rub.coleta.estado))
watch(() => rub.coleta.estado, (estado) => {
  clearTimeout(timer)
  fechado.value = false
  if (estado === 'concluido') timer = setTimeout(() => { fechado.value = true }, 12000)
})
const erro = computed(() => rub.coleta.estado === 'erro')
const concluido = computed(() => rub.coleta.estado === 'concluido')
const temAviso = computed(() => (rub.coleta.etapas || []).some(e => e.status === 'semAcesso' || e.status === 'falhou'))
</script>

<template>
  <div v-if="visivel" class="fixed bottom-4 right-4 z-40 w-[min(24rem,calc(100vw-2rem))] rounded-xl border bg-white p-3 text-sm shadow-lg print:hidden" :class="erro ? 'border-red-200' : 'border-blue-200'" role="status" aria-live="polite">
    <div class="flex items-start gap-2">
      <i :class="erro ? 'fas fa-triangle-exclamation text-red-600' : concluido ? 'fas fa-circle-check text-emerald-600' : 'fas fa-rotate fa-spin text-blue-600'" class="mt-0.5" aria-hidden="true"></i>
      <div class="min-w-0 flex-1">
        <p class="font-semibold" :class="erro ? 'text-red-800' : 'text-slate-900'">{{ erro ? 'Atualização pelo RUB parou' : concluido ? 'Painel atualizado pelo RUB' : 'Atualizando pelo RUB' }}</p>
        <p class="text-xs text-slate-600">{{ rub.coleta.texto }}</p>
        <div v-if="!erro && !concluido" class="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div class="h-full bg-blue-600 transition-all" :style="{ width: `${Math.round((rub.coleta.fracao || 0) * 100)}%` }"></div>
        </div>
        <EtapasColeta class="mt-2" :etapas="rub.coleta.etapas || []" />
        <RouterLink v-if="erro || temAviso" :to="{ path: '/', hash: '#avisos-rub' }" class="mt-2 inline-block text-xs font-semibold text-blue-700 hover:underline">Ver avisos na página inicial</RouterLink>
      </div>
      <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fechar" @click="fechado = true"><i class="fas fa-times text-xs"></i></button>
    </div>
  </div>
</template>

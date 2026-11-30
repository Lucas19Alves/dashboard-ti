<script setup>
import { computed } from 'vue'
import { useAuditoriasStore } from '../../stores/auditoriasStore'

// Enquanto os itens das auditorias chegam em segundo plano (ao abrir o sistema): uma faixa logo abaixo
// do menu com o andamento e uma barra fina no topo da tela, visível mesmo rolando a página. Assim fica
// claro que o sistema está trabalhando e que dá para usar enquanto isso.
const store = useAuditoriasStore()
const visivel = computed(() => !store.itensCarregados)
const p = computed(() => store.progressoItens)
const fracao = computed(() => (p.value.etapa === 'contas' ? 1 : p.value.total ? p.value.feitas / p.value.total : 0))
const texto = computed(() => (p.value.etapa === 'contas'
  ? 'Itens carregados. Conferindo as contas das auditorias…'
  : p.value.total ? `Carregando os itens das auditorias: ${p.value.feitas.toLocaleString('pt-BR')} de ${p.value.total.toLocaleString('pt-BR')}` : 'Carregando os itens das auditorias…'))
</script>

<template>
  <template v-if="visivel">
    <div class="fixed inset-x-0 top-0 z-[70] h-1 overflow-hidden bg-blue-100 print:hidden" aria-hidden="true">
      <div class="h-full bg-blue-600 transition-[width] duration-300" :style="{ width: `${Math.max(4, Math.round(fracao * 100))}%` }"></div>
    </div>
    <div class="border-b border-blue-200 bg-blue-50 print:hidden" role="status" aria-live="polite">
      <div class="mx-auto flex max-w-[110rem] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8 2xl:px-10">
        <span class="inline-flex items-center gap-2 text-sm font-semibold text-blue-900">
          <i class="fas fa-spinner fa-spin text-blue-600" aria-hidden="true"></i>{{ texto }}
        </span>
        <span class="h-2 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-blue-100 sm:max-w-xs">
          <span class="block h-full rounded-full bg-blue-600 transition-[width] duration-300" :style="{ width: `${Math.round(fracao * 100)}%` }"></span>
        </span>
        <span class="text-xs text-blue-800">Você já pode usar o sistema; algumas listas e números se completam quando terminar.</span>
      </div>
    </div>
  </template>
</template>

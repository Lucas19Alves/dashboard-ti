<script setup>
// Lista do que está sendo atualizado pelo RUB, com o status de cada parte
// (ex.: Validades: concluído · Auditorias: pendente). Vem de rubStore.coleta.etapas.
defineProps({ etapas: { type: Array, default: () => [] } })
const STATUS = {
  pendente: { rotulo: 'pendente', icone: 'far fa-circle', cor: 'text-slate-400' },
  andamento: { rotulo: 'em andamento', icone: 'fas fa-circle-notch fa-spin', cor: 'text-blue-600' },
  concluido: { rotulo: 'concluído', icone: 'fas fa-circle-check', cor: 'text-emerald-600' },
  semAcesso: { rotulo: 'sem acesso', icone: 'fas fa-user-lock', cor: 'text-amber-600' },
  falhou: { rotulo: 'falhou', icone: 'fas fa-circle-xmark', cor: 'text-red-600' }
}
</script>

<template>
  <ul v-if="etapas.length" class="space-y-1 text-xs" aria-label="Itens da atualização">
    <li v-for="e in etapas" :key="e.id" class="flex items-baseline gap-2">
      <i :class="[STATUS[e.status]?.icone || STATUS.pendente.icone, STATUS[e.status]?.cor || STATUS.pendente.cor]" class="w-3.5 text-center" aria-hidden="true"></i>
      <span class="min-w-0 flex-1 text-slate-700">{{ e.rotulo }}<span v-if="e.detalhe" class="text-slate-400"> · {{ e.detalhe }}</span></span>
      <span class="shrink-0 font-semibold" :class="STATUS[e.status]?.cor || STATUS.pendente.cor">{{ STATUS[e.status]?.rotulo || e.status }}</span>
    </li>
  </ul>
</template>

<script setup>
import { computed } from 'vue'
import { useRubStore } from '../../stores/rubStore'
import { formatarDataHora } from '../../utils/data'

// Avisos da atualização pelo RUB na página inicial: sem acesso, item que falhou, RUB que mudou,
// estoque diferente do quadro do RUB. Cada aviso some ao dispensar ou quando o problema some.
const rub = useRubStore()
const ICONES = { acesso: 'fas fa-user-lock text-amber-600', colunas: 'fas fa-table-columns text-red-600', versao: 'fas fa-code-branch text-blue-600', estoque: 'fas fa-scale-unbalanced text-amber-600', falha: 'fas fa-triangle-exclamation text-red-600' }
const avisos = computed(() => rub.avisos)
</script>

<template>
  <section v-if="avisos.length" id="avisos-rub" class="ui-card overflow-hidden" aria-labelledby="titulo-avisos-rub">
    <header class="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
      <div>
        <h2 id="titulo-avisos-rub" class="text-lg font-semibold text-slate-900">Avisos da atualização pelo RUB</h2>
        <p class="text-xs text-slate-500">O que não foi atualizado ou precisa de atenção.</p>
      </div>
      <span class="text-xs text-slate-500">{{ avisos.length }} {{ avisos.length === 1 ? 'aviso' : 'avisos' }}</span>
    </header>
    <ul class="divide-y divide-slate-100">
      <li v-for="a in avisos" :key="a.chave" class="flex items-start gap-3 px-5 py-3">
        <i :class="ICONES[a.tipo] || ICONES.falha" class="mt-0.5 w-4 text-center" aria-hidden="true"></i>
        <div class="min-w-0 flex-1 text-sm">
          <p class="font-semibold text-slate-900">{{ a.titulo }}</p>
          <p class="text-slate-600">{{ a.detalhe }}</p>
          <p class="text-xs text-slate-400">{{ formatarDataHora(a.em) }}</p>
        </div>
        <button type="button" class="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800" @click="rub.dispensarAviso(a.chave)">Dispensar</button>
      </li>
    </ul>
  </section>
</template>

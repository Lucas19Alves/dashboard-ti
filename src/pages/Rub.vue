<script setup>
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import UiPageHeader from '../components/ui/UiPageHeader.vue'
import UiTabs from '../components/ui/UiTabs.vue'
import ColetoresRub from '../components/rub/ColetoresRub.vue'
import PapaFilaRub from '../components/rub/PapaFilaRub.vue'
import DivergenciasRub from '../components/rub/DivergenciasRub.vue'
import { useRubStore } from '../stores/rubStore'

// Página RUB: o que vem do RUB e não pertence a uma tela de assunto (auditorias, validades, estoque).
// - Coletores: aparelhos da loja e a situação de cada um;
// - Papa-Fila: cestas montadas na fila do caixa;
// - Divergências: cada dia de auditoria com o % do RUB e o do painel.
// A aba fica no endereço (?aba=coletores|papafila|divergencias).
const route = useRoute()
const router = useRouter()
const rub = useRubStore()
const ABAS = ['coletores', 'papafila', 'divergencias']
const aba = computed({
  get: () => (ABAS.includes(route.query.aba) ? route.query.aba : 'coletores'),
  set: (v) => router.replace({ query: { ...route.query, aba: v } })
})
const abas = computed(() => [
  { value: 'coletores', label: 'Coletores', icon: 'fas fa-barcode', badge: rub.lista('dispositivos').length || null },
  { value: 'papafila', label: 'Papa-Fila', icon: 'fas fa-cart-shopping' },
  { value: 'divergencias', label: 'Divergências', icon: 'fas fa-scale-balanced', badge: rub.divergencias.length || null }
])
// Endereço sem aba: grava a padrão, para o voltar do navegador funcionar como nas outras telas.
watch(() => route.query.aba, (v) => { if (route.name === 'Rub' && !ABAS.includes(v)) router.replace({ query: { ...route.query, aba: 'coletores' } }) }, { immediate: true })
</script>

<template>
  <div class="ui-page">
    <UiPageHeader title="RUB" subtitle="O que vem do RUB e não é de uma tela só: os coletores da loja, o Papa-Fila e a conferência das auditorias com o RUB." />
    <UiTabs v-model="aba" :items="abas" sticky />
    <ColetoresRub v-if="aba === 'coletores'" />
    <PapaFilaRub v-else-if="aba === 'papafila'" />
    <DivergenciasRub v-else />
  </div>
</template>

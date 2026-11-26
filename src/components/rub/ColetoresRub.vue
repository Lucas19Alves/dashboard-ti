<script setup>
import { computed } from 'vue'
import { useRubStore } from '../../stores/rubStore'
import { coletorRub } from '../../rub/extras'
import { formatarDataHora } from '../../utils/data'
import StatCard from '../ui/StatCard.vue'
import UiTabela from '../ui/UiTabela.vue'

// Auditorias → Coletores: situação de cada coletor no RUB (logado, offline, bloqueado).
const rub = useRubStore()
const coletores = computed(() => rub.lista('dispositivos').map(coletorRub))
const porStatus = computed(() => coletores.value.reduce((m, c) => { m[c.status] = (m[c.status] || 0) + 1; return m }, {}))
const TOM = { Logado: 'green', Bloqueado: 'red', Offline: 'indigo' }
const COLUNAS = [
  { chave: 'identificacao', titulo: 'Coletor' },
  { chave: 'status', titulo: 'Status', rapido: true, badge: v => (v === 'Logado' ? 'bg-emerald-50 text-emerald-700' : v === 'Bloqueado' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600') },
  { chave: 'usuario', titulo: 'Usuário' },
  { chave: 'modelo', titulo: 'Modelo', rapido: true },
  { chave: 'versao', titulo: 'Versão', rapido: true },
  { chave: 'patrimonio', titulo: 'Patrimônio' },
  { chave: 'bloqueio', titulo: 'Motivo do bloqueio' }
]
</script>

<template>
  <div class="space-y-4">
    <p v-if="!coletores.length" class="ui-card px-5 py-8 text-center text-sm text-slate-500">
      <i class="fas fa-barcode mb-2 block text-xl text-slate-300" aria-hidden="true"></i>
      Os coletores aparecem aqui depois da atualização pelo RUB.
    </p>
    <template v-else>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard v-for="(qtd, status) in porStatus" :key="status" :title="status" :value="qtd" :description="status === 'Bloqueado' ? 'Precisam de liberação no RUB.' : status === 'Logado' ? 'Em uso agora.' : 'Desligados ou sem sinal.'" icon="fas fa-barcode" :tone="TOM[status] || 'blue'" :itens="coletores.filter(c => c.status === status)" :colunas="COLUNAS" :critical="status === 'Bloqueado' && qtd > 0" />
      </div>
      <p class="text-xs text-slate-500">Situação no RUB em {{ rub.listas.dispositivos?.em ? formatarDataHora(rub.listas.dispositivos.em) : '—' }}.</p>
      <UiTabela id="auditorias-coletores" titulo="Coletores" :itens="coletores" :colunas="COLUNAS" :ordem-inicial="{ chave: 'status', direcao: 'asc' }" vazio="Nenhum coletor." />
    </template>
  </div>
</template>

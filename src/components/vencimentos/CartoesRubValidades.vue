<script setup>
import StatCard from '../ui/StatCard.vue'
import { COLUNAS_TAREFA_RUB, useListasRub } from '../../composables/useListasRub'

// Vencimentos → cartão "Tarefas de validade abertas" (vem do RUB), na mesma grade dos outros.
// As perdas por vencimento ficam em Estoque › Perdas, junto com as outras baixas.
const { temTarefas, tarefasValidade } = useListasRub()
</script>

<template>
  <StatCard
    v-if="temTarefas"
    title="Tarefas de validade abertas"
    :value="tarefasValidade.length.toLocaleString('pt-BR')"
    description="Conferências de validade pedidas e ainda não feitas."
    icon="fas fa-list-check"
    :tone="tarefasValidade.length ? 'amber' : 'green'"
    explicacao="Tarefas de validade abertas no RUB: conferir o produto, retirar ou rebaixar e encerrar a tarefa no coletor."
    :itens="tarefasValidade"
    :colunas="COLUNAS_TAREFA_RUB"
    :ordem-inicial="{ chave: 'criada', direcao: 'asc' }"
  />
</template>

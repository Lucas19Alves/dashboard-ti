<script setup>
import { computed, ref } from 'vue'
import { useRubStore } from '../../stores/rubStore'
import { locaisEspeciais, movimentacaoRub, perdasPorMotivo, porGiro, produtoRub } from '../../rub/extras'
import { formatarData, formatarDataHora } from '../../utils/data'
import StatCard from '../ui/StatCard.vue'
import UiModal from '../ui/UiModal.vue'
import UiListaItens from '../ui/UiListaItens.vue'

// Estoque → visão geral: números trazidos do RUB. Cada cartão abre a lista ao clicar.
// Perdas por vencimento ficam em Vencimentos; aqui, as outras perdas.
const rub = useRubStore()
const n = v => Number(v || 0).toLocaleString('pt-BR')
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const qtd = (v, r) => `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${r?.unidade ? ` ${r.unidade}` : ''}`

const temDados = computed(() => ['rupturaExposicao', 'estoqueNegativo', 'semVenda', 'movimentacoes'].some(l => rub.listas[l]) || Boolean(rub.quadros?.Produtos?.length))
const ruptura = computed(() => porGiro(rub.lista('rupturaExposicao').map(produtoRub)))
const negativo = computed(() => rub.lista('estoqueNegativo').map(produtoRub).sort((a, b) => a.estoque - b.estoque))
const semVenda = computed(() => rub.lista('semVenda').map(produtoRub).sort((a, b) => (b.diasSemVenda ?? 0) - (a.diasSemVenda ?? 0)))
const especiais = computed(() => locaisEspeciais(rub.quadros))
const movimentacoes = computed(() => rub.lista('movimentacoes').map(movimentacaoRub).filter(m => !m.vencimento))
const perdas = computed(() => perdasPorMotivo(rub.lista('movimentacoes')).filter(p => !p.vencimento))
const custoPerdas = computed(() => perdas.value.reduce((s, p) => s + p.custo, 0))

const COLUNAS_PRODUTO = [
  { chave: 'codigo', titulo: 'Código' },
  { chave: 'produto', titulo: 'Produto' },
  { chave: 'setor', titulo: 'Setor' },
  { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right', formato: qtd },
  { chave: 'ranking', titulo: 'Ranking de vendas', alinhamento: 'right', formato: v => (v === null ? '—' : n(v)) },
  { chave: 'diasSemVenda', titulo: 'Dias sem venda', alinhamento: 'right', formato: v => (v === null ? '—' : n(v)) },
  { chave: 'ultimaVenda', titulo: 'Última venda', formato: v => (v ? formatarData(v) : '—') }
]
const FACETAS_PRODUTO = [{ chave: 'setor', titulo: 'Setor' }, { chave: 'fornecedor', titulo: 'Fornecedor' }]
const COLUNAS_MOVIMENTACAO = [
  { chave: 'inicio', titulo: 'Início', formato: v => formatarData(v) },
  { chave: 'motivo', titulo: 'Motivo' },
  { chave: 'tipo', titulo: 'Tipo' },
  { chave: 'situacao', titulo: 'Situação' },
  { chave: 'custo', titulo: 'Custo', alinhamento: 'right', formato: brl },
  { chave: 'iniciadaPor', titulo: 'Iniciada por' }
]
const FACETAS_MOVIMENTACAO = [{ chave: 'motivo', titulo: 'Motivo' }, { chave: 'situacao', titulo: 'Situação' }]

const aberto = ref(null)
const listas = computed(() => ({
  ruptura: { titulo: 'Falta na gôndola, tem no depósito', subtitulo: 'Ruptura de exposição do RUB. Os que mais vendem primeiro.', itens: ruptura.value, colunas: COLUNAS_PRODUTO, facetas: FACETAS_PRODUTO },
  negativo: { titulo: 'Estoque negativo', subtitulo: 'Erro de inventário a corrigir no RUB.', itens: negativo.value, colunas: COLUNAS_PRODUTO, facetas: FACETAS_PRODUTO },
  semVenda: { titulo: 'Itens sem venda', subtitulo: 'Com estoque e sem venda, pelo RUB.', itens: semVenda.value, colunas: COLUNAS_PRODUTO, facetas: FACETAS_PRODUTO },
  perdas: { titulo: 'Perdas dos últimos 30 dias', subtitulo: `Movimentações internas (fora vencimento): ${brl(custoPerdas.value)}.`, itens: movimentacoes.value, colunas: COLUNAS_MOVIMENTACAO, facetas: FACETAS_MOVIMENTACAO }
}))
const lista = computed(() => (aberto.value ? listas.value[aberto.value] : null))
</script>

<template>
  <section v-if="temDados" class="space-y-3" aria-labelledby="titulo-estoque-rub">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="titulo-estoque-rub" class="text-lg font-semibold text-slate-900">Pelo RUB</h2>
      <p class="text-xs text-slate-500">Atualizado {{ rub.info.ultimaColeta ? formatarDataHora(rub.info.ultimaColeta) : '—' }}. Clique num número para ver a lista.</p>
    </div>
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard title="Falta na gôndola" :value="n(ruptura.length)" description="Tem no depósito e nada na área de venda." icon="fas fa-box-open" :tone="ruptura.length ? 'red' : 'green'" :critical="ruptura.length > 0" @abrir="aberto = 'ruptura'" />
      <StatCard title="Estoque negativo" :value="n(negativo.length)" description="Produtos com saldo abaixo de zero." icon="fas fa-minus" :tone="negativo.length ? 'amber' : 'green'" @abrir="aberto = 'negativo'" />
      <StatCard title="Itens sem venda" :value="n(semVenda.length)" description="Com estoque e sem venda no RUB." icon="fas fa-cart-arrow-down" :tone="semVenda.length ? 'amber' : 'green'" @abrir="aberto = 'semVenda'" />
      <StatCard title="Perdas (30 dias)" :value="brl(custoPerdas)" :description="`${movimentacoes.length} movimentações internas, fora vencimento.`" icon="fas fa-trash-can" :tone="custoPerdas ? 'amber' : 'green'" @abrir="aberto = 'perdas'" />
    </div>
    <div v-if="especiais.length" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <StatCard v-for="e in especiais" :key="e.local" :title="e.local" :value="n(e.produtos)" description="Produtos com estoque fora da venda." :explicacao="`${e.dica || 'Local especial do RUB.'} Os produtos ficam com estoque no sistema, mas fora da área de venda: confira no RUB se podem voltar para a venda ou precisam de baixa.`" :detalhes="[{ rotulo: 'Produtos neste local', valor: n(e.produtos) }]" icon="fas fa-box-archive" :tone="e.produtos ? 'amber' : 'green'" />
    </div>

    <UiModal v-if="lista" :title="lista.titulo" :subtitle="lista.subtitulo" width="max-w-5xl" @close="aberto = null">
      <UiListaItens :itens="lista.itens" :colunas="lista.colunas" :facetas="lista.facetas" :titulo="lista.titulo" />
    </UiModal>
  </section>
</template>

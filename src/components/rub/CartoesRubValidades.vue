<script setup>
import { computed, ref } from 'vue'
import { useRubStore } from '../../stores/rubStore'
import { movimentacaoRub, quadroValidade, tarefasDeValidadeAbertas } from '../../rub/extras'
import { formatarData, formatarDataHora } from '../../utils/data'
import StatCard from '../ui/StatCard.vue'
import UiModal from '../ui/UiModal.vue'
import UiListaItens from '../ui/UiListaItens.vue'

// Vencimentos → visão geral: o que o RUB diz sobre validade (tarefas abertas, confirmações e perda por vencimento).
const rub = useRubStore()
const n = v => Number(v || 0).toLocaleString('pt-BR')
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const tarefas = computed(() => tarefasDeValidadeAbertas(rub.lista('tarefas')))
const perdas = computed(() => rub.lista('movimentacoes').map(movimentacaoRub).filter(m => m.vencimento))
const custoPerdas = computed(() => perdas.value.reduce((s, m) => s + m.custo, 0))
const quadro = computed(() => quadroValidade(rub.quadros))
const naoConfirmadas = computed(() => quadro.value.filter(q => /n[ãa]o confirmad/i.test(q.grupo)))
const temDados = computed(() => Boolean(rub.listas.tarefas || rub.listas.movimentacoes || quadro.value.length))
// Cartão "Não confirmadas": quantas por data de validade, como no quadro Validade do RUB.
const porData = q => (rub.quadros?.painel_validade || [])
  .filter(l => l.DATA_VALIDADE && String(l.CONFIRMADAS || '').trim() === q.grupo && String(l.SITUACAO || '').replace(/^TOTAL - /, '').trim() === q.situacao)
  .sort((a, b) => String(a.DATA_VALIDADE).localeCompare(String(b.DATA_VALIDADE)))
  .map(l => ({ rotulo: formatarData(String(l.DATA_VALIDADE).slice(0, 10)), valor: n(String(l.QUANTIDADE).replace(/\D/g, '')), destaque: /vencid/i.test(q.situacao) }))

const aberto = ref(null)
const listas = computed(() => ({
  tarefas: {
    titulo: 'Tarefas de validade abertas no RUB',
    subtitulo: 'Pedidas pelo RUB e ainda não feitas.',
    itens: tarefas.value,
    colunas: [
      { chave: 'criada', titulo: 'Criada em', formato: v => formatarDataHora(v) },
      { chave: 'situacao', titulo: 'Situação' },
      { chave: 'codigo', titulo: 'Código' },
      { chave: 'produto', titulo: 'Produto' },
      { chave: 'setor', titulo: 'Setor' },
      { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right' }
    ],
    facetas: [{ chave: 'situacao', titulo: 'Situação' }, { chave: 'setor', titulo: 'Setor' }]
  },
  perdas: {
    titulo: 'Perda por vencimento (30 dias)',
    subtitulo: `Movimentações internas com motivo de vencimento: ${brl(custoPerdas.value)}.`,
    itens: perdas.value,
    colunas: [
      { chave: 'inicio', titulo: 'Início', formato: v => formatarData(v) },
      { chave: 'motivo', titulo: 'Motivo' },
      { chave: 'situacao', titulo: 'Situação' },
      { chave: 'custo', titulo: 'Custo', alinhamento: 'right', formato: brl },
      { chave: 'iniciadaPor', titulo: 'Iniciada por' }
    ],
    facetas: [{ chave: 'situacao', titulo: 'Situação' }]
  }
}))
const lista = computed(() => (aberto.value ? listas.value[aberto.value] : null))
</script>

<template>
  <section v-if="temDados" class="space-y-3" aria-labelledby="titulo-validades-rub">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="titulo-validades-rub" class="text-lg font-semibold text-slate-900">Pelo RUB</h2>
      <p class="text-xs text-slate-500">Atualizado {{ rub.info.ultimaColeta ? formatarDataHora(rub.info.ultimaColeta) : '—' }}.</p>
    </div>
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard title="Tarefas de validade abertas" :value="n(tarefas.length)" description="Pedidas pelo RUB e ainda não feitas." icon="fas fa-list-check" :tone="tarefas.length ? 'amber' : 'green'" @abrir="aberto = 'tarefas'" />
      <StatCard title="Perda por vencimento" :value="brl(custoPerdas)" :description="`${perdas.length} movimentações nos últimos 30 dias.`" icon="fas fa-calendar-xmark" :tone="custoPerdas ? 'red' : 'green'" @abrir="aberto = 'perdas'" />
      <StatCard v-for="q in naoConfirmadas" :key="q.grupo + q.situacao" :title="`Não confirmadas: ${q.situacao.toLowerCase()}`" :value="n(q.quantidade)" description="Quadro de validade do RUB." explicacao="Itens com validade nesta situação que ainda não foram confirmados no RUB (confirmar = conferir na loja e registrar no coletor). Abaixo, quantos por data de validade." :detalhes="porData(q)" icon="fas fa-hourglass-end" :tone="/vencid/i.test(q.situacao) ? 'red' : 'amber'" />
    </div>
    <UiModal v-if="lista" :title="lista.titulo" :subtitle="lista.subtitulo" width="max-w-5xl" @close="aberto = null">
      <UiListaItens :itens="lista.itens" :colunas="lista.colunas" :facetas="lista.facetas" :titulo="lista.titulo" />
    </UiModal>
  </section>
</template>

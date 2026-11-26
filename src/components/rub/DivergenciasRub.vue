<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useRubStore } from '../../stores/rubStore'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { conferenciaAuditorias } from '../../rub/extras'
import { formatarDataHora } from '../../utils/data'
import UiTabela from '../ui/UiTabela.vue'
import StatCard from '../ui/StatCard.vue'

// Análise → Divergências com o RUB: o resultado de cada dia de auditoria no painel e no RUB
// (o RUB é a fonte verdadeira; o painel já usa os dados dele) e o que era diferente.
const router = useRouter()
const rub = useRubStore()
const auditorias = useAuditoriasStore()

const n = v => Number(v || 0).toLocaleString('pt-BR')
const pct = v => (v === null || v === undefined ? '—' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`)
const linhas = computed(() => conferenciaAuditorias(rub.grupos, auditorias.auditorias))
const batem = computed(() => linhas.value.filter(l => l.situacao === 'Bate').length)
const diferentes = computed(() => linhas.value.filter(l => l.situacao !== 'Bate' && l.situacao !== 'Em andamento').length)
const COR = { Bate: 'bg-emerald-50 text-emerald-700', 'Em andamento': 'bg-blue-50 text-blue-700',Diferente: 'bg-amber-50 text-amber-800', 'Falta no painel': 'bg-red-50 text-red-700', 'Cancelada no painel': 'bg-slate-100 text-slate-600' }
const COLUNAS = [
  { chave: 'dia', titulo: 'Dia', tipo: 'data' },
  { chave: 'tipo', titulo: 'Tipo', rapido: true },
  { chave: 'situacao', titulo: 'Conferência', rapido: true, badge: v => COR[v] || '' },
  { chave: 'rubPercentual', titulo: '% pendente RUB', tipo: 'numero', formato: pct },
  { chave: 'painelPercentual', titulo: '% pendente painel', tipo: 'numero', formato: pct },
  { chave: 'rubPendentes', titulo: 'Pendentes RUB', tipo: 'numero' },
  { chave: 'painelPendentes', titulo: 'Pendentes painel', tipo: 'numero', formato: v => (v === null ? '—' : n(v)) },
  { chave: 'rubBase', titulo: 'Base RUB (SKU)', tipo: 'numero' },
  { chave: 'painelBase', titulo: 'SKU painel', tipo: 'numero', formato: v => (v === null ? '—' : n(v)) },
  { chave: 'encerradas', titulo: 'Locais encerrados', tipo: 'numero', formato: (v, r) => `${v} de ${r?.locais ?? ''}` }
]
const abrir = l => { if (l.auditoriaId) router.push(`/auditoria/${l.auditoriaId}`) }
// Cartões: os dias de cada situação e o resultado de cada parte da última atualização.
const diasQueBatem = computed(() => linhas.value.filter(l => l.situacao === 'Bate'))
const diasComDiferenca = computed(() => linhas.value.filter(l => l.situacao !== 'Bate' && l.situacao !== 'Em andamento'))
const STATUS_ETAPA = { concluido: 'concluído', semAcesso: 'sem acesso', falhou: 'falhou', andamento: 'em andamento', pendente: 'pendente' }
const ultimaEtapas = computed(() => (rub.historico[0]?.etapas || []).map(e => ({ rotulo: `${e.rotulo}${e.detalhe ? ` · ${e.detalhe}` : ''}`, valor: STATUS_ETAPA[e.status] || e.status, destaque: e.status === 'falhou' || e.status === 'semAcesso' })))
</script>

<template>
  <div class="space-y-5">
    <p v-if="!rub.grupos.length" class="ui-card px-5 py-8 text-center text-sm text-slate-500">
      <i class="fas fa-plug mb-2 block text-xl text-slate-300" aria-hidden="true"></i>
      Ainda não há auditorias trazidas do RUB. Elas aparecem aqui depois da primeira atualização pelo botão “Atualizar painel”.
    </p>
    <template v-else>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard title="Dias que batem" :value="`${batem} de ${linhas.length}`" description="Mesmo resultado no painel e no RUB." icon="fas fa-check-double" :tone="diferentes ? 'amber' : 'green'" :itens="diasQueBatem" :colunas="COLUNAS" :ao-clicar-item="abrir" />
        <StatCard title="Dias com diferença" :value="diferentes" description="Veja o motivo de cada um abaixo." icon="fas fa-scale-unbalanced" :tone="diferentes ? 'amber' : 'green'" explicacao="Dias encerrados no RUB com número diferente no painel, ou que faltam/foram cancelados no painel. Os dias ainda abertos no RUB (em andamento) não entram." :itens="diasComDiferenca" :colunas="COLUNAS" :ao-clicar-item="abrir" />
        <StatCard title="Última atualização" :value="rub.info.ultimaColeta ? formatarDataHora(rub.info.ultimaColeta) : '—'" :description="rub.info.loja ? `Loja ${rub.info.loja}` : 'Pelo RUB'" icon="fas fa-rotate" tone="blue" explicacao="Resultado de cada parte na última atualização pelo RUB." :detalhes="ultimaEtapas" />
      </div>

      <UiTabela id="rub-divergencias-dias" titulo="Painel × RUB por dia de auditoria" :itens="linhas" :colunas="COLUNAS" :ordem-inicial="{ chave: 'dia', direcao: 'desc' }" clicavel vazio="Nenhuma auditoria do RUB no período." @linha="abrir" />

      <section class="ui-card">
        <header class="border-b border-slate-100 px-4 py-3">
          <h2 class="font-semibold text-slate-900">O que era diferente</h2>
          <p class="text-xs text-slate-500">O RUB é a fonte verdadeira: o painel já usa os dados dele. Aqui fica registrada a diferença encontrada na última atualização de cada dia.</p>
        </header>
        <p v-if="!rub.divergencias.length" class="px-4 py-6 text-sm text-emerald-700"><i class="fas fa-circle-check mr-1.5" aria-hidden="true"></i>Nenhuma diferença registrada.</p>
        <ul v-else class="divide-y divide-slate-100">
          <li v-for="d in rub.divergencias" :key="`${d.tipo}|${d.chave}`" class="px-4 py-3 text-sm">
            <p class="font-semibold text-slate-900">{{ d.titulo }}</p>
            <p class="text-slate-600">{{ d.detalhe }}</p>
            <p class="text-xs text-slate-400">{{ formatarDataHora(d.em) }}</p>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

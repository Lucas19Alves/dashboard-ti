<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import UiPageHeader from '../components/ui/UiPageHeader.vue'
import UiTabela from '../components/ui/UiTabela.vue'
import UiEmptyState from '../components/ui/UiEmptyState.vue'
import { useAcompanhamento } from '../composables/useAcompanhamento'
import { TIPOS_ACOMPANHAMENTO, resumoAcompanhamento } from '../utils/acompanhamento/acompanhamento'
import { rotuloUsuario } from '../utils/colaboradores/usuario'
import { hojeISO } from '../utils/data'
import { reais } from '../utils/formato'

// Acompanhamento: o que foi resolvido, quando e por quem, identificado sozinho pelos registros
// (tarefas e baixas do RUB, auditorias, histórico das validades e listas do RUB). Nada é marcado à mão.
const router = useRouter()
const { lista, semValidade, temRegistrosRub } = useAcompanhamento()

const PERIODOS = [{ valor: 7, rotulo: '7 dias' }, { valor: 30, rotulo: '30 dias' }]
const periodo = ref(7)
const resumo = computed(() => resumoAcompanhamento(lista.value, { hoje: hojeISO(), dias: periodo.value }))

const int = v => Math.round(Number(v) || 0).toLocaleString('pt-BR')
const diasTexto = v => (v === null || v === undefined ? '—' : `${(Math.round(v * 10) / 10).toLocaleString('pt-BR')} ${v === 1 ? 'dia' : 'dias'}`)
const pct = v => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`)
const abrir = codigo => codigo && router.push({ path: '/estoque', query: { item: codigo } })

const cartoes = computed(() => [
  { rotulo: `Resolvidos em ${periodo.value} dias`, valor: int(resumo.value.resolvidos), detalhe: 'problemas que saíram pelos registros', tom: '' },
  { rotulo: 'Em aberto', valor: int(resumo.value.abertos), detalhe: 'ainda sem sinal de resolução', tom: resumo.value.abertos ? 'alerta' : 'bom' },
  { rotulo: 'Tempo até resolver', valor: diasTexto(resumo.value.mediaDias), detalhe: 'média dos resolvidos no período', tom: '' },
  { rotulo: 'Com responsável', valor: pct(resumo.value.comResponsavel), detalhe: 'dos resolvidos, com quem fez identificado', tom: '' },
  { rotulo: 'Vencidos sem baixa', valor: int(resumo.value.semBaixa), detalhe: 'lote vencido saiu da lista sem baixa por vencimento', tom: resumo.value.semBaixa ? 'ruim' : 'bom' }
])
const TOM = { bom: 'text-emerald-700', ruim: 'text-red-700', alerta: 'text-amber-700' }

const COL_TIPOS = [
  { chave: 'rotulo', titulo: 'Problema', tipo: 'texto' },
  { chave: 'resolvidos', titulo: 'Resolvidos', tipo: 'numero' },
  { chave: 'comResponsavel', titulo: 'Com responsável', tipo: 'numero' },
  { chave: 'mediaDias', titulo: 'Tempo médio', tipo: 'numero', formato: v => diasTexto(v) },
  { chave: 'abertos', titulo: 'Em aberto', tipo: 'numero' },
  { chave: 'maisAntigo', titulo: 'Aberto há mais tempo', tipo: 'numero', formato: v => (v ? diasTexto(v) : '—') }
]
const tiposComDados = computed(() => Object.keys(TIPOS_ACOMPANHAMENTO).filter(t => resumo.value.porPessoa.some(p => p.porTipo[t])))
const COL_PESSOAS = computed(() => [
  { chave: 'pessoa', titulo: 'Quem resolveu', tipo: 'texto', formato: v => rotuloUsuario(v) },
  { chave: 'total', titulo: 'Total', tipo: 'numero' },
  ...tiposComDados.value.map(t => ({ chave: `t_${t}`, titulo: TIPOS_ACOMPANHAMENTO[t].rotulo, tipo: 'numero', valor: p => p.porTipo[t] || 0 })),
  { chave: 'mediaDias', titulo: 'Tempo médio', tipo: 'numero', formato: v => diasTexto(v) }
])

const SITUACAO = o => (o.resolvido ? (o.alerta === 'semBaixa' ? 'Resolvido sem baixa' : 'Resolvido') : 'Em aberto')
const linhas = computed(() => lista.value.map(o => ({ ...o, situacao: SITUACAO(o), tipoRotulo: TIPOS_ACOMPANHAMENTO[o.tipo]?.rotulo || o.tipo, quem: o.por ? rotuloUsuario(o.por) : '' })))
const COL_LISTA = [
  { chave: 'situacao', titulo: 'Situação', tipo: 'categoria', rapido: true, badge: v => ({ Resolvido: 'bg-emerald-50 text-emerald-700', 'Resolvido sem baixa': 'bg-amber-50 text-amber-800', 'Em aberto': 'bg-red-50 text-red-700' })[v] },
  { chave: 'tipoRotulo', titulo: 'Problema', tipo: 'categoria', rapido: true },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'abertaEm', titulo: 'Desde', tipo: 'data' },
  { chave: 'resolvidaEm', titulo: 'Resolvido em', tipo: 'data' },
  { chave: 'dias', titulo: 'Dias', tipo: 'numero' },
  { chave: 'como', titulo: 'Como', tipo: 'texto' },
  { chave: 'quem', titulo: 'Por', tipo: 'categoria', rapido: true },
  { chave: 'detalhe', titulo: 'Detalhe', tipo: 'texto', oculta: true }
]
const ATALHOS = [
  { rotulo: 'Em aberto', icone: 'fas fa-hourglass-half', condicoes: [{ chave: 'situacao', op: 'em', valor: ['Em aberto'] }], ordem: [{ chave: 'dias', direcao: 'desc' }] },
  { rotulo: 'Vencidos sem baixa', icone: 'fas fa-triangle-exclamation', condicoes: [{ chave: 'situacao', op: 'em', valor: ['Resolvido sem baixa'] }], ordem: [{ chave: 'resolvidaEm', direcao: 'desc' }] },
  { rotulo: 'Resolvidos', icone: 'fas fa-circle-check', condicoes: [{ chave: 'situacao', op: 'em', valor: ['Resolvido', 'Resolvido sem baixa'] }], ordem: [{ chave: 'resolvidaEm', direcao: 'desc' }] }
]
const COL_SEM_VALIDADE = [
  { chave: 'data', titulo: 'Baixa em', tipo: 'data' },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'motivo', titulo: 'Motivo', tipo: 'categoria', rapido: true },
  { chave: 'quantidade', titulo: 'Quantidade', tipo: 'numero', formato: v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) },
  { chave: 'custo', titulo: 'Custo', tipo: 'numero', formato: v => (v ? reais(v) : '—') },
  { chave: 'usuario', titulo: 'Por', tipo: 'categoria', rapido: true },
  { chave: 'requisicao', titulo: 'Requisição', tipo: 'texto' }
]
</script>

<template>
  <div class="ui-page space-y-6">
    <UiPageHeader title="Acompanhamento" subtitle="O que foi resolvido, quando e por quem, identificado sozinho pelos registros: tarefas e baixas do RUB, auditorias, histórico das validades e listas do RUB. Nada é marcado à mão." />

    <UiEmptyState v-if="!lista.length" title="Ainda não há o que acompanhar" description="As ocorrências aparecem conforme chegam as auditorias, as fotos das validades e a atualização pelo RUB (tarefas de validade, baixas e listas de alerta)." icon="fas fa-route" />

    <template v-else>
      <p v-if="!temRegistrosRub" class="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <i class="fas fa-circle-info mr-1 text-blue-600"></i>
        Por enquanto só com as auditorias e as validades. Na próxima atualização pelo RUB entram as tarefas de validade, as baixas e as listas de alerta, com quem resolveu cada uma.
      </p>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-slate-600">Período dos resolvidos:</p>
        <div class="flex gap-1" role="group" aria-label="Período">
          <button v-for="p in PERIODOS" :key="p.valor" type="button" class="rounded-full px-3 py-1 text-xs font-semibold" :class="periodo === p.valor ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'" :aria-pressed="periodo === p.valor" @click="periodo = p.valor">{{ p.rotulo }}</button>
        </div>
      </div>

      <section class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="Indicadores do acompanhamento">
        <article v-for="c in cartoes" :key="c.rotulo" class="ui-card p-4">
          <span class="block text-[0.8125rem] font-semibold text-slate-600">{{ c.rotulo }}</span>
          <span class="mt-2 block text-[1.6rem] font-semibold leading-none tabular-nums" :class="TOM[c.tom] || 'text-slate-900'">{{ c.valor }}</span>
          <span class="mt-2 block text-[0.6875rem] leading-snug text-slate-500">{{ c.detalhe }}</span>
        </article>
      </section>

      <div class="grid gap-5 xl:grid-cols-2 [&>*]:min-w-0">
        <section class="space-y-2">
          <div>
            <h2 class="font-semibold text-slate-900">Por tipo de problema</h2>
            <p class="text-xs text-slate-500">Resolvidos no período e os que seguem em aberto.</p>
          </div>
          <UiTabela id="acomp-tipos" titulo="Por tipo de problema" :itens="resumo.porTipo" :colunas="COL_TIPOS" chave-item="tipo" :agrupavel="false" :exportar="false" :tamanho-pagina="10" vazio="Nada no período." />
        </section>
        <section class="space-y-2">
          <div>
            <h2 class="font-semibold text-slate-900">Quem resolveu</h2>
            <p class="text-xs text-slate-500">Pela pessoa do registro: quem encerrou a tarefa, fez a baixa ou leu o item na auditoria.</p>
          </div>
          <UiTabela id="acomp-pessoas" titulo="Quem resolveu" :itens="resumo.porPessoa" :colunas="COL_PESSOAS" :ordem-inicial="{ chave: 'total', direcao: 'desc' }" chave-item="pessoa" :agrupavel="false" :tamanho-pagina="10" vazio="Nenhum resolvido com responsável identificado no período." />
        </section>
      </div>

      <section class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Ocorrências</h2>
          <p class="text-xs text-slate-500">Cada problema dos últimos 60 dias e os ainda em aberto. Clique para abrir a ficha do item com a linha do tempo.</p>
        </div>
        <UiTabela id="acomp-lista" titulo="Ocorrências" :itens="linhas" :colunas="COL_LISTA" :atalhos="ATALHOS" :ordem-inicial="{ chave: 'resolvidaEm', direcao: 'desc' }" chave-item="id" clicavel @linha="abrir($event.codigo)" />
      </section>

      <section v-if="semValidade.length" class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Baixa por vencimento sem validade cadastrada</h2>
          <p class="text-xs text-slate-500">O produto teve baixa por vencimento, mas nenhum lote dele venceu perto da data no histórico das validades: a validade não estava cadastrada (ou estava com outra data).</p>
        </div>
        <UiTabela id="acomp-sem-validade" titulo="Baixa sem validade cadastrada" :itens="semValidade" :colunas="COL_SEM_VALIDADE" :ordem-inicial="{ chave: 'data', direcao: 'desc' }" :chave-item="b => `${b.requisicao}|${b.codigo}`" clicavel @linha="abrir($event.codigo)" />
      </section>
    </template>
  </div>
</template>

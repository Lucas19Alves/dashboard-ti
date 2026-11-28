<script setup>
import { computed, ref, watch } from 'vue'
import StatCard from '../ui/StatCard.vue'
import UiTabela from '../ui/UiTabela.vue'
import { useRubStore } from '../../stores/rubStore'
import { cancelamentoAlto, cestaRub, resumoPapaFila, ultimoUso } from '../../utils/papaFila'
import { rotuloUsuario } from '../../utils/colaboradores/usuario'
import { formatarData, formatarDataHora, hojeISO, somarDias } from '../../utils/data'
import { inteiro, numero, reais } from '../../utils/formato'

// RUB › Papa-Fila: cestas montadas na fila do caixa (tela Cartão Cesta do RUB). Um colaborador
// com coletor passa os produtos do carrinho do cliente; no caixa, o operador lê o cartão da cesta.
// Tem o próprio período; sem cestas nele, oferece o último período de uso (o Papa-Fila
// costuma ser usado nos picos, como no fim de ano).
// Período próprio desta aba (a página RUB não tem o filtro da Análise).
// Hoje, 7 e 30 dias contam com o dia de hoje; "Datas" usa o de/até escolhido.
const PERIODOS = [
  { valor: 'hoje', rotulo: 'Hoje', dias: 1 },
  { valor: '7d', rotulo: '7 dias', dias: 7 },
  { valor: '30d', rotulo: '30 dias', dias: 30 },
  { valor: 'todos', rotulo: 'Tudo' },
  { valor: 'datas', rotulo: 'Datas' }
]
const periodoEscolhido = ref('30d')
const dataInicio = ref(somarDias(hojeISO(), -29))
const dataFim = ref(hojeISO())
const intervalo = computed(() => {
  const p = PERIODOS.find(x => x.valor === periodoEscolhido.value)
  if (p?.dias) return { inicio: somarDias(hojeISO(), -(p.dias - 1)), fim: hojeISO() }
  if (periodoEscolhido.value === 'datas') {
    const [a, b] = [dataInicio.value || null, dataFim.value || null]
    return a && b && a > b ? { inicio: b, fim: a } : { inicio: a, fim: b }
  }
  return { inicio: null, fim: null }
})
const rub = useRubStore()
const temLista = computed(() => Boolean(rub.listas.papaFila))
const cestas = computed(() => rub.lista('papaFila').map(cestaRub))
const uso = computed(() => ultimoUso(cestas.value))

// Período: o escolhido ou, a pedido, o do último uso.
const usarUltimoUso = ref(false)
watch([periodoEscolhido, dataInicio, dataFim], () => { usarUltimoUso.value = false })
const periodo = computed(() => (usarUltimoUso.value && uso.value ? uso.value.periodo : intervalo.value))
const r = computed(() => resumoPapaFila(cestas.value, periodo.value))
const altos = computed(() => cancelamentoAlto(r.value))

const pct = v => `${(v * 100).toFixed(1).replace('.', ',')}%`
const textoPeriodo = computed(() => (periodo.value.inicio ? `${formatarData(periodo.value.inicio)} a ${formatarData(periodo.value.fim)}` : 'todo o histórico'))

// ---------- Gráficos (uma série: sem legenda; o pico em destaque) ----------
const horasVisiveis = computed(() => {
  const usadas = r.value.porHora.filter(h => h.cestas)
  if (!usadas.length) return []
  const de = Math.min(...usadas.map(h => h.hora))
  const ate = Math.max(...usadas.map(h => h.hora))
  return r.value.porHora.slice(de, ate + 1)
})
const maiorHora = computed(() => Math.max(1, ...horasVisiveis.value.map(h => h.cestas)))
const maiorDiaSemana = computed(() => Math.max(1, ...r.value.porDiaSemana.map(d => d.cestas)))
const maiorDia = computed(() => Math.max(1, ...r.value.porDia.map(d => d.finalizadas + d.canceladas + d.outras)))

// ---------- Colaboradores ----------
const COLUNAS = [
  { chave: 'usuario', titulo: 'Colaborador', tipo: 'texto', formato: v => rotuloUsuario(v) },
  { chave: 'cestas', titulo: 'Cestas', tipo: 'numero', alinhamento: 'right' },
  { chave: 'finalizadas', titulo: 'Finalizadas', tipo: 'numero', alinhamento: 'right' },
  { chave: 'canceladas', titulo: 'Canceladas', tipo: 'numero', alinhamento: 'right' },
  { chave: 'taxaCancelamento', titulo: '% canceladas', tipo: 'numero', alinhamento: 'right', formato: v => pct(v) },
  { chave: 'itensPorCesta', titulo: 'Itens por cesta', tipo: 'numero', alinhamento: 'right', formato: v => numero(v, 1) },
  { chave: 'valorPorCesta', titulo: 'Valor por cesta', tipo: 'numero', alinhamento: 'right', formato: v => reais(v) },
  { chave: 'valor', titulo: 'Valor total', tipo: 'numero', alinhamento: 'right', formato: v => reais(v) },
  { chave: 'ultima', titulo: 'Última cesta', tipo: 'data' }
]
</script>

<template>
  <section class="space-y-5" aria-label="Papa-Fila">
    <div class="ui-card p-5">
      <h2 class="text-lg font-semibold text-slate-900">Papa-Fila</h2>
      <p class="mt-1 max-w-[95ch] text-sm leading-relaxed text-slate-600">Cestas montadas na fila do caixa: um colaborador com coletor passa os produtos do carrinho do cliente e eles ficam numa cesta ligada a um cartão; no caixa, o operador lê o cartão e a compra entra de uma vez. Ajuda a ver os horários de fila, quem atende e quanto foi adiantado.</p>
      <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Período">
          <button v-for="p in PERIODOS" :key="p.valor" type="button" class="rounded-lg px-3 py-1.5 text-xs font-semibold transition" :class="periodoEscolhido === p.valor && !usarUltimoUso ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'" @click="periodoEscolhido = p.valor; usarUltimoUso = false"><i v-if="p.valor === 'datas'" class="fas fa-calendar-days mr-1" aria-hidden="true"></i>{{ p.rotulo }}</button>
        </div>
        <div v-if="periodoEscolhido === 'datas' && !usarUltimoUso" class="flex flex-wrap items-end gap-2">
          <label class="text-xs text-slate-600"><span class="ui-label">De</span><input v-model="dataInicio" type="date" class="ui-input py-1.5 text-sm" /></label>
          <label class="text-xs text-slate-600"><span class="ui-label">Até</span><input v-model="dataFim" type="date" class="ui-input py-1.5 text-sm" /></label>
        </div>
        <p v-if="temLista && uso" class="text-xs text-slate-500">{{ inteiro(cestas.length) }} cestas no RUB, de {{ formatarData(uso.primeira) }} a {{ formatarData(uso.ultima) }} · atualizado em {{ formatarDataHora(rub.listas.papaFila.em) }}</p>
      </div>
    </div>

    <!-- Sem dados -->
    <div v-if="!temLista" class="ui-card px-6 py-12 text-center">
      <i class="fas fa-cart-shopping text-3xl text-slate-300"></i>
      <p class="mt-3 font-semibold text-slate-700">Ainda sem dados do Papa-Fila</p>
      <p class="mt-1 text-sm text-slate-500">Atualize pelo RUB (botão de atalho na página do RUB): as cestas entram na próxima atualização.</p>
    </div>
    <div v-else-if="!cestas.length" class="ui-card px-6 py-12 text-center">
      <p class="font-semibold text-slate-700">O RUB não tem cestas do Papa-Fila</p>
      <p class="mt-1 text-sm text-slate-500">Quando a loja usar o Papa-Fila, as cestas aparecem aqui.</p>
    </div>
    <div v-else-if="!r.cestas" class="ui-card px-6 py-12 text-center">
      <i class="fas fa-calendar-xmark text-3xl text-slate-300"></i>
      <p class="mt-3 font-semibold text-slate-700">Nenhuma cesta de {{ textoPeriodo }}</p>
      <p class="mt-1 text-sm text-slate-500">O Papa-Fila costuma ser usado nos dias de pico. O último uso foi em {{ formatarData(uso.ultima) }}.</p>
      <button type="button" class="ui-btn-primary mt-4 py-2" @click="usarUltimoUso = true"><i class="fas fa-clock-rotate-left"></i>Ver o último período de uso</button>
    </div>

    <template v-else>
      <p v-if="usarUltimoUso" class="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <i class="fas fa-clock-rotate-left text-slate-400"></i>Mostrando o último período de uso: <b>{{ textoPeriodo }}</b>.
        <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="usarUltimoUso = false">Voltar ao período escolhido</button>
      </p>

      <!-- Indicadores -->
      <section class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores do Papa-Fila">
        <StatCard title="Cestas finalizadas" :value="inteiro(r.finalizadas)" :description="`${reais(r.valorTotal)} adiantados no caixa`" icon="fas fa-basket-shopping" tone="blue" explicacao="Cestas montadas na fila que o caixa leu e finalizou: compras que entraram de uma vez, sem passar item por item." :detalhes="[{ rotulo: 'Itens passados na fila', valor: inteiro(r.itensTotal) }, { rotulo: 'Valor', valor: reais(r.valorTotal) }]" />
        <StatCard title="Canceladas" :value="pct(r.taxaCancelamento)" :description="`${inteiro(r.canceladas)} de ${inteiro(r.cestas)} cestas`" icon="fas fa-ban" :tone="r.taxaCancelamento > 0.25 ? 'amber' : 'green'" explicacao="Cestas montadas e depois canceladas (o cliente desistiu, trocou de fila ou a cesta não foi usada no caixa). Trabalho feito sem resultado." />
        <StatCard title="Itens por cesta" :value="numero(r.itensPorCesta, 1)" description="média das finalizadas" icon="fas fa-boxes-stacked" tone="indigo" explicacao="Quantos produtos, em média, cada cesta finalizada levou para o caixa." />
        <StatCard title="Valor por cesta" :value="reais(r.valorPorCesta)" description="média das finalizadas" icon="fas fa-sack-dollar" tone="indigo" explicacao="Valor médio de cada cesta finalizada." />
      </section>

      <!-- Quando: horas e dias -->
      <div class="grid gap-4 xl:grid-cols-2">
        <div class="ui-card p-5">
          <h3 class="text-sm font-semibold text-slate-900">Cestas por hora do dia</h3>
          <p class="text-xs text-slate-500">Mostra quando a fila apertou{{ r.horaPico ? ` · pico às ${r.horaPico.hora}h (${inteiro(r.horaPico.cestas)} cestas)` : '' }}.</p>
          <div class="mt-4 flex h-40 items-end gap-1">
            <div v-for="h in horasVisiveis" :key="h.hora" class="group flex flex-1 flex-col items-center gap-1" :title="`${h.hora}h: ${h.cestas} cestas`">
              <span class="text-[0.625rem] tabular-nums text-slate-500 opacity-0 group-hover:opacity-100">{{ h.cestas }}</span>
              <span class="w-full max-w-[1.75rem] rounded-t" :class="h === r.horaPico ? 'bg-blue-700' : 'bg-blue-300'" :style="{ height: `${Math.max(h.cestas ? 3 : 0, (h.cestas / maiorHora) * 112)}px` }"></span>
              <span class="text-[0.625rem] tabular-nums text-slate-500">{{ h.hora }}h</span>
            </div>
          </div>
        </div>
        <div class="ui-card p-5">
          <h3 class="text-sm font-semibold text-slate-900">Cestas por dia da semana</h3>
          <p class="text-xs text-slate-500">Em que dias o Papa-Fila é mais usado{{ r.diaPico ? ` · mais no ${r.diaPico.rotulo.toLowerCase()} (${inteiro(r.diaPico.cestas)})` : '' }}.</p>
          <div class="mt-4 space-y-1.5">
            <div v-for="d in r.porDiaSemana" :key="d.dia" class="flex items-center gap-2 text-xs">
              <span class="w-8 shrink-0 text-slate-600">{{ d.rotulo }}</span>
              <span class="h-3 rounded" :class="d === r.diaPico ? 'bg-blue-700' : 'bg-blue-300'" :style="{ width: `${(d.cestas / maiorDiaSemana) * 80}%` }"></span>
              <span class="tabular-nums text-slate-700">{{ inteiro(d.cestas) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Dia a dia -->
      <div class="ui-card p-5">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-slate-900">Dia a dia</h3>
            <p class="text-xs text-slate-500">Cestas de cada dia do período, finalizadas e canceladas.</p>
          </div>
          <ul class="flex gap-3 text-xs text-slate-600" aria-label="Legenda">
            <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-blue-600"></span>Finalizadas</li>
            <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-slate-300"></span>Canceladas</li>
          </ul>
        </div>
        <div class="mt-4 flex h-36 items-end gap-1 overflow-x-auto pb-1">
          <div v-for="d in r.porDia" :key="d.dia" class="flex min-w-[1.5rem] flex-1 flex-col items-center gap-1" :title="`${formatarData(d.dia)}: ${d.finalizadas} finalizadas, ${d.canceladas} canceladas`">
            <span class="flex w-full max-w-[1.5rem] flex-col-reverse gap-[2px]" :style="{ height: `${((d.finalizadas + d.canceladas + d.outras) / maiorDia) * 104}px` }">
              <span v-if="d.finalizadas" class="w-full rounded-b bg-blue-600" :class="d.canceladas ? '' : 'rounded-t'" :style="{ flexGrow: d.finalizadas }"></span>
              <span v-if="d.canceladas" class="w-full rounded-t bg-slate-300" :class="d.finalizadas ? '' : 'rounded-b'" :style="{ flexGrow: d.canceladas }"></span>
            </span>
            <span class="text-[0.5625rem] tabular-nums text-slate-500">{{ formatarData(d.dia).slice(0, 5) }}</span>
          </div>
        </div>
      </div>

      <!-- Colaboradores -->
      <p v-if="altos.length" class="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900"><i class="fas fa-circle-info mr-1.5"></i>Cancelamento bem acima da equipe ({{ pct(r.taxaCancelamento) }}): {{ altos.map(u => `${rotuloUsuario(u.usuario)} (${pct(u.taxaCancelamento)})`).join(', ') }}. Vale ver se as cestas estão sendo montadas para clientes que não vão ao caixa ou se falta orientação.</p>
      <UiTabela id="papa-fila-colaboradores" titulo="Colaboradores no Papa-Fila" :itens="r.colaboradores" :colunas="COLUNAS" :ordem-inicial="{ chave: 'cestas', direcao: 'desc' }" vazio="Nenhum colaborador no período." />
    </template>
  </section>
</template>

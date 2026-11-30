<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useVencimentosStore } from '../../stores/vencimentosStore'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useCustos } from '../../composables/useCustos'
import { useInteligencia } from '../../composables/useInteligencia'
import { ciclosDosLotes, foraDaOrdem, resumoDasValidades } from '../../utils/estoque/historicoValidades'
import { diasEntre, formatarData, formatarDataHora, hojeISO, somarDias } from '../../utils/data'
import { useAcompanhamento } from '../../composables/useAcompanhamento'
import { porPessoa } from '../../utils/acompanhamento/acompanhamento'
import { rotuloUsuario } from '../../utils/colaboradores/usuario'
import { reais, reaisInteiros } from '../../utils/formato'
import UiEmptyState from '../ui/UiEmptyState.vue'
import UiMenu from '../ui/UiMenu.vue'
import UiTabela from '../ui/UiTabela.vue'

// Histórico das validades: uma foto por dia da lista de validades. Mostra como cada lote terminou
// (vendeu antes, venceu com sobra, retirada pendente), o aproveitamento por setor e fornecedor, a perda
// por vencimento, os produtos que vencem de novo, lotes que saem fora da ordem e o que deve sobrar.
const store = useVencimentosStore()
const router = useRouter()
const toast = (m, t) => useAuditoriasStore().addToast(m, t)
const { custos, textoOrigem: origemCusto } = useCustos()
const { venceAntes } = useInteligencia()

// Quem resolveu (pelos registros do RUB): como cada lote vencido saiu da lista e as tarefas de validade.
const { doTipo, semValidade } = useAcompanhamento()
const vencidos = doTipo('vencido')
const SAIDA = o => (o.estado === 'aberto' ? 'Ainda na lista' : o.fonte === 'baixa' ? 'Com baixa por vencimento' : o.fonte === 'tarefa' ? 'Só a tarefa encerrada' : 'Sem registro')
const linhasVencidos = computed(() => vencidos.value.map(o => ({ ...o, saida: SAIDA(o), quem: o.por ? rotuloUsuario(o.por) : '' })))
const semBaixa = computed(() => vencidos.value.filter(o => o.alerta === 'semBaixa'))
const COL_VENCIDOS = [
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'abertaEm', titulo: 'Venceu em', tipo: 'data' },
  { chave: 'saida', titulo: 'Como saiu', tipo: 'categoria', rapido: true, badge: v => ({ 'Com baixa por vencimento': 'bg-emerald-50 text-emerald-700', 'Só a tarefa encerrada': 'bg-amber-50 text-amber-800', 'Sem registro': 'bg-red-50 text-red-700', 'Ainda na lista': 'bg-red-50 text-red-700' })[v] },
  { chave: 'resolvidaEm', titulo: 'Saiu em', tipo: 'data' },
  { chave: 'dias', titulo: 'Dias depois de vencer', tipo: 'numero' },
  { chave: 'quem', titulo: 'Por', tipo: 'categoria', rapido: true },
  { chave: 'como', titulo: 'Registro', tipo: 'texto', oculta: true },
  { chave: 'detalhe', titulo: 'Detalhe', tipo: 'texto' }
]
const ATALHOS_VENCIDOS = [
  { rotulo: 'Saíram sem baixa', icone: 'fas fa-triangle-exclamation', condicoes: [{ chave: 'saida', op: 'em', valor: ['Só a tarefa encerrada', 'Sem registro'] }], ordem: [{ chave: 'resolvidaEm', direcao: 'desc' }] },
  { rotulo: 'Ainda na lista', icone: 'fas fa-hourglass-half', condicoes: [{ chave: 'saida', op: 'em', valor: ['Ainda na lista'] }], ordem: [{ chave: 'dias', direcao: 'desc' }] }
]

// Tarefas de validade (30 dias): conferidas (encerradas), canceladas sem conferir e abertas.
const tarefasValidade = doTipo('tarefaValidade')
const desde30 = somarDias(hojeISO(), -29)
const tarefas30 = computed(() => tarefasValidade.value.filter(o => o.estado === 'aberto' || (o.resolvidaEm || o.canceladaEm || '') >= desde30))
const SITUACAO_TAREFA = { resolvido: 'Conferida', cancelado: 'Cancelada sem conferir', aberto: 'Aberta' }
const linhasTarefas = computed(() => tarefas30.value.map(o => ({ ...o, situacao: SITUACAO_TAREFA[o.estado], quem: o.por ? rotuloUsuario(o.por) : '', fechada: o.resolvidaEm || o.canceladaEm || null })))
const resumoTarefas = computed(() => {
  const l = tarefas30.value
  const conferidas = l.filter(o => o.estado === 'resolvido')
  return { conferidas: conferidas.length, canceladas: l.filter(o => o.estado === 'cancelado').length, abertas: l.filter(o => o.estado === 'aberto').length, media: conferidas.length ? conferidas.reduce((s, o) => s + o.dias, 0) / conferidas.length : null }
})
const pessoasTarefas = computed(() => porPessoa(tarefas30.value))
const diasTexto = v => (v === null || v === undefined ? '—' : `${(Math.round(v * 10) / 10).toLocaleString('pt-BR')} ${v === 1 ? 'dia' : 'dias'}`)
const COL_PESSOAS_TAREFAS = [
  { chave: 'pessoa', titulo: 'Quem', tipo: 'texto', formato: v => rotuloUsuario(v) },
  { chave: 'resolvidos', titulo: 'Conferidas', tipo: 'numero' },
  { chave: 'canceladas', titulo: 'Canceladas sem conferir', tipo: 'numero' },
  { chave: 'mediaDias', titulo: 'Tempo até conferir', tipo: 'numero', formato: v => diasTexto(v) }
]
const COL_TAREFAS = [
  { chave: 'situacao', titulo: 'Situação', tipo: 'categoria', rapido: true, badge: v => ({ Conferida: 'bg-emerald-50 text-emerald-700', 'Cancelada sem conferir': 'bg-amber-50 text-amber-800', Aberta: 'bg-slate-100 text-slate-700' })[v] },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'abertaEm', titulo: 'Pedida em', tipo: 'data' },
  { chave: 'fechada', titulo: 'Fechada em', tipo: 'data' },
  { chave: 'dias', titulo: 'Dias', tipo: 'numero' },
  { chave: 'quem', titulo: 'Por', tipo: 'categoria', rapido: true },
  { chave: 'como', titulo: 'Registro', tipo: 'texto', oculta: true }
]
const COL_SEM_VALIDADE = [
  { chave: 'data', titulo: 'Baixa em', tipo: 'data' },
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'motivo', titulo: 'Motivo', tipo: 'categoria', rapido: true },
  { chave: 'quantidade', titulo: 'Quantidade', tipo: 'numero', formato: v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) },
  { chave: 'custo', titulo: 'Custo', tipo: 'numero', formato: v => (v ? reais(v) : '—') },
  { chave: 'usuario', titulo: 'Por', tipo: 'categoria', rapido: true, formato: v => (v ? rotuloUsuario(v) : '—') },
  { chave: 'requisicao', titulo: 'Requisição', tipo: 'texto' }
]

const fotos = shallowRef([])
const carregando = ref(true)
const carregar = async () => {
  carregando.value = true
  try { fotos.value = await store.itensDasFotos() } finally { carregando.value = false }
}
watch(() => store.fotos.map(f => `${f.id}:${f.salvaEm}`).join('|'), carregar, { immediate: true })

const ciclos = computed(() => ciclosDosLotes(fotos.value, { custos: custos.value }))
const resumo = computed(() => resumoDasValidades(ciclos.value))
const fora = computed(() => foraDaOrdem(fotos.value))
const primeira = computed(() => store.fotos[0]?.data || '')
const ultima = computed(() => store.fotos.at(-1)?.data || '')
const periodo = computed(() => (primeira.value && ultima.value ? diasEntre(primeira.value, ultima.value) + 1 : 0))

const br = iso => formatarData(iso, '—')
const int = v => Math.round(Number(v) || 0).toLocaleString('pt-BR')
const qtd = (v, u) => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${u ? ` ${String(u).toLowerCase()}` : ''}`
const pct = v => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`)
const abrir = codigo => router.push({ path: '/estoque', query: { item: codigo } })

const valorSobra = computed(() => venceAntes.value.reduce((s, p) => s + p.valor, 0))
const cartoes = computed(() => [
  { rotulo: 'Saíram antes de vencer', valor: pct(resumo.value.taxaAproveitamento), detalhe: `${int(resumo.value.sairamAntes)} de ${int(resumo.value.fechados)} lotes que já terminaram`, tom: resumo.value.taxaAproveitamento === null ? '' : resumo.value.taxaAproveitamento >= 0.8 ? 'bom' : resumo.value.taxaAproveitamento < 0.6 ? 'ruim' : '' },
  { rotulo: 'Perda por vencimento', valor: reaisInteiros(resumo.value.valorPerdido), detalhe: `${int(resumo.value.venceram)} lotes venceram com sobra${resumo.value.semCusto ? ` (${int(resumo.value.semCusto)} sem custo conhecido)` : ''}`, tom: resumo.value.valorPerdido > 0 ? 'ruim' : '' },
  { rotulo: 'Devem sobrar', valor: reaisInteiros(valorSobra.value), detalhe: `${int(venceAntes.value.length)} itens vencem antes de vender (30 dias)`, tom: venceAntes.value.length ? 'alerta' : '' },
  { rotulo: 'Retiradas pendentes', valor: int(resumo.value.retiradasPendentes.length), detalhe: 'vencidos que continuam na lista', tom: resumo.value.retiradasPendentes.length ? 'ruim' : 'bom' },
  { rotulo: 'Saíram sem baixa', valor: int(semBaixa.value.length), detalhe: 'lote vencido saiu da lista sem baixa por vencimento', tom: semBaixa.value.length ? 'ruim' : 'bom' },
  { rotulo: 'Vencem de novo', valor: int(resumo.value.recorrentes.length), detalhe: 'produtos com 2+ lotes vencidos com sobra', tom: resumo.value.recorrentes.length ? 'alerta' : '' },
  { rotulo: 'Saem fora da ordem', valor: int(fora.value.length), detalhe: 'lote novo vende antes do que vence antes', tom: fora.value.length ? 'alerta' : '' }
])
const TOM = { bom: 'text-emerald-700', ruim: 'text-red-700', alerta: 'text-amber-700' }

// Perda por semana (validade dos lotes que venceram com sobra)
const semanas = computed(() => {
  const lista = resumo.value.porSemana.slice(-10)
  const max = Math.max(1, ...lista.map(s => s.valor))
  return lista.map(s => ({ ...s, largura: `${Math.max(2, (s.valor / max) * 100)}%` }))
})

// --- Tabelas ---
const COL_PRODUTO = [
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'setor', titulo: 'Setor', tipo: 'categoria', rapido: true }
]
const COL_SOBRAR = [
  ...COL_PRODUTO,
  { chave: 'validade', titulo: 'Validade', tipo: 'data' },
  { chave: 'dias', titulo: 'Dias', tipo: 'numero' },
  { chave: 'estoque', titulo: 'Quantidade', tipo: 'numero', formato: (v, i) => qtd(v, i.unidade) },
  { chave: 'venda', titulo: 'Vende/dia', tipo: 'numero', formato: v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) },
  { chave: 'sobra', titulo: 'Deve sobrar', tipo: 'numero', formato: (v, i) => qtd(Math.round(v), i.unidade) },
  { chave: 'valor', titulo: 'Valor', tipo: 'numero', formato: v => (v ? reais(v) : '—') }
]
const COL_RETIRADA = [
  ...COL_PRODUTO,
  { chave: 'validade', titulo: 'Venceu em', tipo: 'data' },
  { chave: 'diasVencido', titulo: 'Dias na lista vencido', tipo: 'numero' },
  { chave: 'qtdUltima', titulo: 'Quantidade', tipo: 'numero', formato: (v, i) => qtd(v, i.unidade) },
  { chave: 'valorSobra', titulo: 'Valor', tipo: 'numero', formato: v => (v ? reais(v) : '—') }
]
const COL_RECORRENTES = [
  ...COL_PRODUTO,
  { chave: 'fornecedor', titulo: 'Fornecedor', tipo: 'categoria', rapido: true },
  { chave: 'vezes', titulo: 'Lotes vencidos', tipo: 'numero' },
  { chave: 'sobra', titulo: 'Sobrou no total', tipo: 'numero', formato: (v, i) => qtd(v, i.unidade) },
  { chave: 'valorPerdido', titulo: 'Perda', tipo: 'numero', formato: v => (v ? reais(v) : '—') },
  { chave: 'ultima', titulo: 'Último vencimento', tipo: 'data' }
]
const agrupamento = ref('setor')
const linhasGrupo = computed(() => (agrupamento.value === 'setor' ? resumo.value.porSetor : resumo.value.porFornecedor))
const COL_GRUPO = computed(() => [
  { chave: 'nome', titulo: agrupamento.value === 'setor' ? 'Setor' : 'Fornecedor', tipo: 'texto' },
  { chave: 'lotes', titulo: 'Lotes que terminaram', tipo: 'numero' },
  { chave: 'sairamAntes', titulo: 'Antes de vencer', tipo: 'numero' },
  { chave: 'venceram', titulo: 'Venceram', tipo: 'numero' },
  { chave: 'taxaVencidos', titulo: '% vencidos', tipo: 'numero', formato: v => pct(v), badge: v => (v >= 0.4 ? 'bg-red-50 text-red-700' : v >= 0.2 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700') },
  { chave: 'produtos', titulo: 'Produtos com vencido', tipo: 'numero' },
  { chave: 'valorPerdido', titulo: 'Perda', tipo: 'numero', formato: v => (v ? reais(v) : '—') }
])
const COL_FORA = [
  ...COL_PRODUTO,
  { chave: 'vezes', titulo: 'Vezes', tipo: 'numero' },
  { chave: 'ultima', titulo: 'Última vez', tipo: 'data' }
]
const DESTINO = { ativo: 'Na validade', saiuAntes: 'Saiu antes de vencer', venceu: 'Venceu com sobra' }
const linhasLotes = computed(() => ciclos.value.map(c => ({ ...c, situacao: c.retiradaPendente ? 'Vencido na lista' : c.incerto ? 'Saiu (sem foto perto da data)' : DESTINO[c.destino] })))
const COL_LOTES = [
  ...COL_PRODUTO,
  { chave: 'fornecedor', titulo: 'Fornecedor', tipo: 'categoria', oculta: true },
  { chave: 'validade', titulo: 'Validade', tipo: 'data' },
  { chave: 'situacao', titulo: 'Como terminou', tipo: 'categoria', rapido: true, badge: v => ({ 'Venceu com sobra': 'bg-red-50 text-red-700', 'Vencido na lista': 'bg-red-50 text-red-700', 'Saiu antes de vencer': 'bg-emerald-50 text-emerald-700', 'Na validade': 'bg-slate-100 text-slate-700' })[v] || 'bg-slate-50 text-slate-600' },
  { chave: 'primeira', titulo: 'Na lista desde', tipo: 'data' },
  { chave: 'qtdMax', titulo: 'Maior quantidade', tipo: 'numero', formato: (v, i) => qtd(v, i.unidade) },
  { chave: 'sobra', titulo: 'Sobra', tipo: 'numero', formato: (v, i) => (v ? qtd(v, i.unidade) : '—') },
  { chave: 'valorSobra', titulo: 'Perda', tipo: 'numero', formato: v => (v ? reais(v) : '—') },
  { chave: 'saiuEm', titulo: 'Saiu da lista', tipo: 'data' },
  { chave: 'estimado', titulo: 'Quantidade', tipo: 'categoria', oculta: true, valor: i => (i.estimado ? 'Estoque do produto' : 'Do lote (RUB)') }
]
const ATALHOS_LOTES = [
  { rotulo: 'Venceram com sobra', icone: 'fas fa-calendar-xmark', condicoes: [{ chave: 'situacao', op: 'em', valor: ['Venceu com sobra', 'Vencido na lista'] }], ordem: [{ chave: 'valorSobra', direcao: 'desc' }] },
  { rotulo: 'Saíram antes de vencer', icone: 'fas fa-circle-check', condicoes: [{ chave: 'situacao', op: 'em', valor: ['Saiu antes de vencer'] }] },
  { rotulo: 'Na validade', icone: 'fas fa-hourglass-half', condicoes: [{ chave: 'situacao', op: 'em', valor: ['Na validade'] }], ordem: [{ chave: 'validade', direcao: 'asc' }] }
]

// --- Fotos ---
const linhasFotos = computed(() => [...store.fotos].reverse())
const COL_FOTOS = [
  { chave: 'data', titulo: 'Validades em', tipo: 'data' },
  { chave: 'salvaEm', titulo: 'Atualizada em', tipo: 'data', formato: v => formatarDataHora(v, '—') },
  { chave: 'total', titulo: 'Lotes', tipo: 'numero' },
  { chave: 'menu', titulo: '', filtravel: false, ordenavel: false, valor: () => '' }
]
const acoesDaFoto = f => [
  { id: 'apagar', rotulo: 'Apagar esta foto', detalhe: `Validades de ${br(f.data)}`, icone: 'fas fa-trash-alt', perigo: true, confirmar: `Apagar a foto das validades de ${br(f.data)} do histórico? As validades atuais não mudam.`, executar: async () => { await store.apagarFoto(f.id); toast(`Foto de ${br(f.data)} apagada do histórico.`, 'info') } }
]
</script>

<template>
  <section class="space-y-5">
    <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">
      Cada dia em que as validades são atualizadas (pelo RUB ou pela planilha) vira uma foto, com a quantidade de cada lote. Juntando as fotos, dá para ver como cada lote terminou: vendeu antes de vencer, venceu com sobra ou ficou na lista depois de vencer.
    </p>

    <p v-if="carregando && !fotos.length" class="py-10 text-center text-sm text-slate-500"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando o histórico...</p>
    <UiEmptyState v-else-if="!store.fotos.length" title="O histórico começa hoje" description="A partir da próxima atualização das validades, cada dia vira uma foto. Em uma ou duas semanas já dá para ver como os lotes terminam." icon="fas fa-clock-rotate-left" />

    <template v-else>
      <p v-if="periodo < 14" class="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <i class="fas fa-circle-info mr-1 text-blue-600"></i>
        O histórico começou em {{ br(primeira) }} ({{ store.fotos.length }} {{ store.fotos.length === 1 ? 'foto' : 'fotos' }}). Os lotes que já estavam na lista entram com a quantidade daquele dia; os números ficam mais completos conforme os dias passam.
      </p>

      <!-- Indicadores -->
      <section class="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Indicadores do histórico das validades">
        <article v-for="c in cartoes" :key="c.rotulo" class="ui-card p-4">
          <span class="block text-[0.8125rem] font-semibold text-slate-600">{{ c.rotulo }}</span>
          <span class="mt-2 block text-[1.6rem] font-semibold leading-none tabular-nums" :class="TOM[c.tom] || 'text-slate-900'">{{ c.valor }}</span>
          <span class="mt-2 block text-[0.6875rem] leading-snug text-slate-500">{{ c.detalhe }}</span>
        </article>
      </section>
      <p class="text-xs text-slate-500">
        {{ store.fotos.length }} fotos em {{ periodo }} dias ({{ br(primeira) }} a {{ br(ultima) }}). Valores pelo {{ origemCusto }}.
        Quantidade do lote como está no RUB; sem os lotes do RUB, vale o estoque do produto (a sobra fica maior que a real).
        <template v-if="resumo.incertos"> {{ int(resumo.incertos) }} lotes saíram em dias sem foto perto da validade e ficam fora das contas.</template>
      </p>

      <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] [&>*]:min-w-0">
        <!-- Perda por semana -->
        <section class="ui-card p-5">
          <h2 class="font-semibold text-slate-900">Perda por vencimento, por semana</h2>
          <p class="mb-3 text-xs text-slate-500">Sobra dos lotes que chegaram à validade, pela semana da validade.</p>
          <p v-if="!semanas.length" class="py-6 text-center text-sm text-slate-500">Nenhum lote venceu com sobra no período.</p>
          <ul v-else class="space-y-2">
            <li v-for="s in semanas" :key="s.semana" class="grid grid-cols-[4.5rem_minmax(0,1fr)_6.5rem] items-center gap-2 text-xs">
              <span class="tabular-nums text-slate-500">{{ br(s.semana).slice(0, 5) }}</span>
              <span class="h-3 overflow-hidden rounded bg-slate-100"><span class="block h-full rounded bg-red-500/80" :style="{ width: s.largura }"></span></span>
              <span class="text-right tabular-nums"><b class="font-semibold text-slate-800">{{ reaisInteiros(s.valor) }}</b> <span class="text-slate-500">· {{ s.lotes }}</span></span>
            </li>
          </ul>
        </section>

        <!-- Devem sobrar -->
        <section class="space-y-2">
          <div>
            <h2 class="font-semibold text-slate-900">Devem sobrar nos próximos 30 dias</h2>
            <p class="text-xs text-slate-500">Quantidade do lote × venda diária pela queda do estoque. Rebaixar ou expor na frente agora.</p>
          </div>
          <UiTabela id="validades-sobrar" titulo="Devem sobrar" :itens="venceAntes" :colunas="COL_SOBRAR" :ordem-inicial="{ chave: 'valor', direcao: 'desc' }" :tamanho-pagina="8" chave-item="codigo" clicavel vazio="Nenhum item deve sobrar no ritmo atual (ou ainda não há fotos do estoque para estimar a venda)." @linha="abrir($event.codigo)" />
        </section>
      </div>

      <section v-if="resumo.retiradasPendentes.length" class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Retiradas pendentes</h2>
          <p class="text-xs text-slate-500">Lotes que já venceram e continuam na lista de validades: conferir se saíram da gôndola e dar baixa.</p>
        </div>
        <UiTabela id="validades-retiradas" titulo="Retiradas pendentes" :itens="resumo.retiradasPendentes" :colunas="COL_RETIRADA" :ordem-inicial="{ chave: 'diasVencido', direcao: 'desc' }" chave-item="chave" clicavel @linha="abrir($event.codigo)" />
      </section>

      <section v-if="linhasVencidos.length" class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Como os lotes vencidos saíram da lista</h2>
          <p class="max-w-[80ch] text-xs leading-relaxed text-slate-500">Pelos registros do RUB: baixa por vencimento do produto (o certo), só a tarefa de validade encerrada, ou nenhum registro (o produto saiu do estoque sem baixa). Por: quem fez a baixa ou encerrou a tarefa.</p>
        </div>
        <UiTabela id="validades-como-sairam" titulo="Como os lotes vencidos saíram" :itens="linhasVencidos" :colunas="COL_VENCIDOS" :atalhos="ATALHOS_VENCIDOS" :ordem-inicial="{ chave: 'abertaEm', direcao: 'desc' }" chave-item="id" clicavel :tamanho-pagina="10" @linha="abrir($event.codigo)" />
      </section>

      <section v-if="linhasTarefas.length" class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Tarefas de validade (30 dias)</h2>
          <p class="max-w-[80ch] text-xs leading-relaxed text-slate-500">
            {{ int(resumoTarefas.conferidas) }} conferidas (tarefa encerrada), em média {{ diasTexto(resumoTarefas.media) }} depois de pedidas;
            {{ int(resumoTarefas.canceladas) }} canceladas sem conferir (não contam como resolvidas); {{ int(resumoTarefas.abertas) }} abertas.
          </p>
        </div>
        <div class="grid gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] [&>*]:min-w-0">
          <UiTabela id="validades-tarefas-pessoas" titulo="Tarefas de validade por pessoa" :itens="pessoasTarefas" :colunas="COL_PESSOAS_TAREFAS" :ordem-inicial="{ chave: 'resolvidos', direcao: 'desc' }" chave-item="pessoa" :agrupavel="false" :tamanho-pagina="10" vazio="Nenhuma tarefa fechada no período." />
          <UiTabela id="validades-tarefas" titulo="Tarefas de validade" :itens="linhasTarefas" :colunas="COL_TAREFAS" :ordem-inicial="{ chave: 'fechada', direcao: 'desc' }" chave-item="id" clicavel :tamanho-pagina="10" @linha="abrir($event.codigo)" />
        </div>
      </section>

      <section v-if="semValidade.length" class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Baixa por vencimento sem validade cadastrada</h2>
          <p class="max-w-[80ch] text-xs leading-relaxed text-slate-500">O produto teve baixa por vencimento, mas nenhum lote dele venceu perto da data no histórico das validades: a validade não estava cadastrada (ou estava com outra data).</p>
        </div>
        <UiTabela id="validades-sem-cadastro" titulo="Baixa sem validade cadastrada" :itens="semValidade" :colunas="COL_SEM_VALIDADE" :ordem-inicial="{ chave: 'data', direcao: 'desc' }" :chave-item="b => `${b.requisicao}|${b.codigo}`" clicavel :tamanho-pagina="10" @linha="abrir($event.codigo)" />
      </section>

      <section class="space-y-2">
        <div class="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 class="font-semibold text-slate-900">Aproveitamento por {{ agrupamento === 'setor' ? 'setor' : 'fornecedor' }}</h2>
            <p class="text-xs text-slate-500">Dos lotes que já terminaram, quantos saíram antes de vencer e quanto se perdeu.</p>
          </div>
          <div class="flex gap-1" role="group" aria-label="Agrupar por">
            <button v-for="g in [['setor', 'Setor'], ['fornecedor', 'Fornecedor']]" :key="g[0]" type="button" class="rounded-full px-3 py-1 text-xs font-semibold" :class="agrupamento === g[0] ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'" :aria-pressed="agrupamento === g[0]" @click="agrupamento = g[0]">{{ g[1] }}</button>
          </div>
        </div>
        <UiTabela :id="`validades-${agrupamento}`" :titulo="`Aproveitamento por ${agrupamento}`" :itens="linhasGrupo" :colunas="COL_GRUPO" :ordem-inicial="{ chave: 'valorPerdido', direcao: 'desc' }" chave-item="nome" :tamanho-pagina="10" :agrupavel="false" vazio="Nenhum lote terminou ainda." />
      </section>

      <div class="grid gap-5 xl:grid-cols-2 [&>*]:min-w-0">
        <section class="space-y-2">
          <div>
            <h2 class="font-semibold text-slate-900">Produtos que vencem de novo</h2>
            <p class="text-xs text-slate-500">Dois ou mais lotes vencidos com sobra: vale pedir menos, pedir mais vezes ou mudar a exposição.</p>
          </div>
          <UiTabela id="validades-recorrentes" titulo="Vencem de novo" :itens="resumo.recorrentes" :colunas="COL_RECORRENTES" :ordem-inicial="{ chave: 'vezes', direcao: 'desc' }" :tamanho-pagina="8" chave-item="codigo" clicavel vazio="Nenhum produto venceu mais de uma vez no período." @linha="abrir($event.codigo)" />
        </section>
        <section class="space-y-2">
          <div>
            <h2 class="font-semibold text-slate-900">Lotes saindo fora da ordem</h2>
            <p class="text-xs text-slate-500">O lote que vence depois baixou enquanto o que vence antes ficou parado: a reposição não está pondo o mais antigo na frente. Só com a quantidade dos lotes do RUB.</p>
          </div>
          <UiTabela id="validades-fora-ordem" titulo="Fora da ordem" :itens="fora" :colunas="COL_FORA" :ordem-inicial="{ chave: 'vezes', direcao: 'desc' }" :tamanho-pagina="8" chave-item="codigo" clicavel vazio="Nenhum lote saindo fora da ordem." @linha="abrir($event.codigo)" />
        </section>
      </div>

      <section class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Todos os lotes</h2>
          <p class="text-xs text-slate-500">Cada lote (produto + validade) visto nas fotos e como terminou. Clique para abrir a ficha do item com a linha do tempo.</p>
        </div>
        <UiTabela id="validades-lotes" titulo="Lotes de validade" :itens="linhasLotes" :colunas="COL_LOTES" :atalhos="ATALHOS_LOTES" :ordem-inicial="{ chave: 'validade', direcao: 'desc' }" chave-item="chave" clicavel @linha="abrir($event.codigo)" />
      </section>

      <section class="space-y-2">
        <h2 class="font-semibold text-slate-900">Fotos das validades</h2>
        <UiTabela id="validades-fotos" titulo="Fotos das validades" :itens="linhasFotos" :colunas="COL_FOTOS" :ordem-inicial="{ chave: 'data', direcao: 'desc' }" :tamanho-pagina="10" chave-item="id" :agrupavel="false">
          <template #celula-menu="{ item }"><UiMenu :acoes="acoesDaFoto(item)" rotulo="" estilo="ferramenta" titulo="Ações da foto" /></template>
        </UiTabela>
      </section>
    </template>
  </section>
</template>

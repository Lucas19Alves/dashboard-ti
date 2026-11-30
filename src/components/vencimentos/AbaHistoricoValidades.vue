<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useVencimentosStore } from '../../stores/vencimentosStore'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useCustos } from '../../composables/useCustos'
import { useInteligencia } from '../../composables/useInteligencia'
import { useAcompanhamento } from '../../composables/useAcompanhamento'
import { ciclosDosLotes, foraDaOrdem, resumoDasValidades } from '../../utils/estoque/historicoValidades'
import { porPessoa } from '../../utils/acompanhamento/acompanhamento'
import { rotuloUsuario } from '../../utils/colaboradores/usuario'
import { diasEntre, formatarData, formatarDataHora, hojeISO, somarDias } from '../../utils/data'
import { reais, reaisInteiros } from '../../utils/formato'
import StatCard from '../ui/StatCard.vue'
import UiEmptyState from '../ui/UiEmptyState.vue'
import UiMenu from '../ui/UiMenu.vue'
import UiTabela from '../ui/UiTabela.vue'

// Histórico das validades: uma foto por dia da lista de validades, com a quantidade de cada lote.
// Organização: cartões (cada um abre a sua lista) sobre como os lotes terminaram e o que fazer agora;
// a perda por semana; o aproveitamento por setor ou fornecedor; todos os lotes; e as fotos (recolhidas).
const store = useVencimentosStore()
const router = useRouter()
const toast = (m, t) => useAuditoriasStore().addToast(m, t)
const { custos, textoOrigem: origemCusto } = useCustos()
const { venceAntes } = useInteligencia()
const { doTipo, semValidade } = useAcompanhamento()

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
const diasTexto = v => (v === null || v === undefined ? '—' : `${(Math.round(v * 10) / 10).toLocaleString('pt-BR')} ${v === 1 ? 'dia' : 'dias'}`)
const abrir = item => item?.codigo && router.push({ path: '/estoque', query: { item: item.codigo } })

// --- Listas dos cartões (mesmo formato das outras listas do sistema) ---
const C = {
  produto: { chave: 'produto', titulo: 'Produto', largura: 'max-w-72' },
  codigo: { chave: 'codigo', titulo: 'Código' },
  setor: { chave: 'setor', titulo: 'Setor' },
  validade: { chave: 'validade', titulo: 'Validade', formato: v => br(v) }
}
const FACETA_SETOR = [{ chave: 'setor', titulo: 'Setor' }]

// Como os lotes vencidos saíram da lista (pelos registros do RUB): com baixa, só com a tarefa, sem registro.
const comoSaiu = computed(() => new Map(doTipo('vencido').value.map(o => [o.id, o])))
const SAIDA = o => (!o ? '—' : o.estado === 'aberto' ? 'Ainda na lista' : o.fonte === 'baixa' ? 'Com baixa por vencimento' : o.fonte === 'tarefa' ? 'Só a tarefa encerrada' : 'Sem registro')
const COR_SAIDA = { 'Com baixa por vencimento': 'bg-emerald-50 text-emerald-700', 'Só a tarefa encerrada': 'bg-amber-50 text-amber-800', 'Sem registro': 'bg-red-50 text-red-700', 'Ainda na lista': 'bg-red-50 text-red-700' }
const venceram = computed(() => ciclos.value.filter(c => c.destino === 'venceu' && !c.incerto).map((c) => {
  const o = comoSaiu.value.get(`vencido|${c.chave}`)
  return { ...c, saida: SAIDA(o), por: o?.por ? rotuloUsuario(o.por) : '' }
}))
const semBaixa = computed(() => venceram.value.filter(c => c.saida === 'Só a tarefa encerrada' || c.saida === 'Sem registro'))
const COL_VENCERAM = [
  C.produto, C.codigo, { ...C.validade, titulo: 'Venceu em' },
  { chave: 'sobra', titulo: 'Venceu', alinhamento: 'right', formato: v => int(v), valor: c => c.sobra },
  { chave: 'valorSobra', titulo: 'Perda', alinhamento: 'right', formato: v => (v ? reais(v) : '—') },
  { chave: 'saida', titulo: 'Como saiu', badge: v => COR_SAIDA[v] || '' },
  { chave: 'por', titulo: 'Por' }
]
const FACETAS_VENCERAM = [{ chave: 'saida', titulo: 'Como saiu' }, ...FACETA_SETOR, { chave: 'por', titulo: 'Por' }]

const sairamAntes = computed(() => ciclos.value.filter(c => c.destino === 'saiuAntes' && !c.incerto))
const COL_SAIRAM = [C.produto, C.codigo, C.validade, { chave: 'saiuEm', titulo: 'Saiu da lista', formato: v => br(v) }, { chave: 'qtdMax', titulo: 'Quantidade', alinhamento: 'right', formato: v => int(v) }]

const COL_NA_LISTA = [C.produto, C.codigo, { ...C.validade, titulo: 'Venceu em' }, { chave: 'diasVencido', titulo: 'Dias vencido', alinhamento: 'right' }, { chave: 'qtdUltima', titulo: 'Quantidade', alinhamento: 'right', formato: v => int(v) }, { chave: 'valorSobra', titulo: 'Valor', alinhamento: 'right', formato: v => (v ? reais(v) : '—') }]

// Vão vencer nos próximos 30 dias (lote × venda diária)
const valorVaiVencer = computed(() => venceAntes.value.reduce((s, p) => s + p.valor, 0))
const COL_VAI_VENCER = [
  C.produto, C.codigo, C.validade, { chave: 'dias', titulo: 'Dias', alinhamento: 'right' },
  { chave: 'estoque', titulo: 'Quantidade', alinhamento: 'right', formato: v => int(v) },
  { chave: 'venda', titulo: 'Vende/dia', alinhamento: 'right', formato: v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) },
  { chave: 'sobra', titulo: 'Vai vencer', alinhamento: 'right', formato: v => int(v) },
  { chave: 'valor', titulo: 'Valor', alinhamento: 'right', formato: v => (v ? reais(v) : '—') }
]
const COL_RECORRENTES = [C.produto, C.codigo, { chave: 'fornecedor', titulo: 'Fornecedor' }, { chave: 'vezes', titulo: 'Lotes vencidos', alinhamento: 'right' }, { chave: 'sobra', titulo: 'Venceu no total', alinhamento: 'right', formato: v => int(v) }, { chave: 'valorPerdido', titulo: 'Perda', alinhamento: 'right', formato: v => (v ? reais(v) : '—') }]
const COL_FORA = [C.produto, C.codigo, { chave: 'vezes', titulo: 'Vezes', alinhamento: 'right' }, { chave: 'ultima', titulo: 'Última vez', formato: v => br(v) }]

// Validades conferidas (tarefas encerradas, 30 dias). Cancelada não conta para nada.
const desde30 = somarDias(hojeISO(), -29)
const conferidas = computed(() => doTipo('tarefaValidade').value.filter(o => o.estado === 'resolvido' && o.resolvidaEm >= desde30).map(o => ({ ...o, quem: o.por ? rotuloUsuario(o.por) : '' })))
const pessoasConferiram = computed(() => porPessoa(conferidas.value))
const mediaConferir = computed(() => (conferidas.value.length ? conferidas.value.reduce((s, o) => s + o.dias, 0) / conferidas.value.length : null))
const COL_CONFERIDAS = [C.produto, C.codigo, { chave: 'abertaEm', titulo: 'Pedida em', formato: v => br(v) }, { chave: 'resolvidaEm', titulo: 'Conferida em', formato: v => br(v) }, { chave: 'quem', titulo: 'Por' }]
const COL_SEM_VALIDADE = [C.produto, C.codigo, { chave: 'data', titulo: 'Baixa em', formato: v => br(v) }, { chave: 'quantidade', titulo: 'Quantidade', alinhamento: 'right', formato: v => int(v) }, { chave: 'custo', titulo: 'Custo', alinhamento: 'right', formato: v => (v ? reais(v) : '—') }, { chave: 'usuario', titulo: 'Por', formato: v => (v ? rotuloUsuario(v) : '—') }]

// --- Cartões ---
const terminaram = computed(() => [
  { titulo: 'Saíram antes de vencer', valor: pct(resumo.value.taxaAproveitamento), descricao: `${int(resumo.value.sairamAntes)} de ${int(resumo.value.fechados)} lotes que já terminaram`, icone: 'fas fa-circle-check', tom: 'green', itens: sairamAntes.value, colunas: COL_SAIRAM, facetas: FACETA_SETOR, ordem: { chave: 'saiuEm', direcao: 'desc' }, explicacao: 'Lotes que sumiram da lista de validades antes da data: venderam (ou saíram) a tempo.' },
  { titulo: 'Venceram', valor: reaisInteiros(resumo.value.valorPerdido), descricao: `${int(resumo.value.venceram)} lotes chegaram à validade sem vender`, icone: 'fas fa-calendar-xmark', tom: 'red', itens: venceram.value, colunas: COL_VENCERAM, facetas: FACETAS_VENCERAM, ordem: { chave: 'validade', direcao: 'desc' }, explicacao: `Quantidade de cada lote no dia da validade. Valor pelo ${origemCusto.value}. Como saiu e por quem vem dos registros do RUB.` },
  { titulo: 'Saíram sem baixa', valor: int(semBaixa.value.length), descricao: 'lote vencido saiu da lista sem baixa por vencimento', icone: 'fas fa-triangle-exclamation', tom: 'red', critico: semBaixa.value.length > 0, itens: semBaixa.value, colunas: COL_VENCERAM, facetas: FACETAS_VENCERAM, ordem: { chave: 'validade', direcao: 'desc' }, explicacao: 'Venceu e saiu do estoque sem baixa por vencimento registrada no RUB (só a tarefa encerrada, ou nenhum registro): perda que não aparece nas baixas.' },
  { titulo: 'Vencidos ainda na lista', valor: int(resumo.value.retiradasPendentes.length), descricao: 'retirada pendente', icone: 'fas fa-box-archive', tom: 'red', critico: resumo.value.retiradasPendentes.length > 0, itens: resumo.value.retiradasPendentes, colunas: COL_NA_LISTA, facetas: FACETA_SETOR, ordem: { chave: 'diasVencido', direcao: 'desc' }, explicacao: 'Já venceram e continuam na lista de validades: conferir se saíram da gôndola e dar baixa.' }
])
const agora = computed(() => [
  { titulo: 'Vão vencer em 30 dias', valor: reaisInteiros(valorVaiVencer.value), descricao: `${int(venceAntes.value.length)} itens não vendem tudo até a validade`, icone: 'fas fa-hourglass-half', tom: 'amber', itens: venceAntes.value, colunas: COL_VAI_VENCER, facetas: FACETA_SETOR, ordem: { chave: 'valor', direcao: 'desc' }, explicacao: 'Quantidade do lote × venda diária (pela queda do estoque): o que deve chegar à validade sem vender. Rebaixar ou expor na frente agora.' },
  { titulo: 'Vencem de novo', valor: int(resumo.value.recorrentes.length), descricao: 'produtos com 2 ou mais lotes vencidos', icone: 'fas fa-repeat', tom: 'amber', itens: resumo.value.recorrentes, colunas: COL_RECORRENTES, facetas: [...FACETA_SETOR, { chave: 'fornecedor', titulo: 'Fornecedor' }], ordem: { chave: 'vezes', direcao: 'desc' }, explicacao: 'Vale pedir menos, pedir mais vezes ou mudar a exposição.' },
  { titulo: 'Saem fora da ordem', valor: int(fora.value.length), descricao: 'o lote novo vende antes do que vence antes', icone: 'fas fa-shuffle', tom: 'amber', itens: fora.value, colunas: COL_FORA, facetas: FACETA_SETOR, ordem: { chave: 'vezes', direcao: 'desc' }, explicacao: 'O lote que vence depois baixou enquanto o que vence antes, ainda na validade, ficou parado: a reposição não está pondo o mais antigo na frente.' },
  { titulo: 'Validades conferidas', valor: int(conferidas.value.length), descricao: `30 dias · ${pessoasConferiram.value.length} ${pessoasConferiram.value.length === 1 ? 'pessoa' : 'pessoas'} · em média ${diasTexto(mediaConferir.value)}`, icone: 'fas fa-list-check', tom: 'green', itens: conferidas.value, colunas: COL_CONFERIDAS, facetas: [{ chave: 'quem', titulo: 'Por' }], ordem: { chave: 'resolvidaEm', direcao: 'desc' }, detalhes: pessoasConferiram.value.slice(0, 6).map(p => ({ rotulo: rotuloUsuario(p.pessoa), valor: `${int(p.resolvidos)} · ${diasTexto(p.mediaDias)}` })), explicacao: 'Tarefas de validade encerradas e quem encerrou. Tarefa cancelada não conta.' },
  ...(semValidade.value.length ? [{ titulo: 'Baixa sem validade cadastrada', valor: int(semValidade.value.length), descricao: 'baixa por vencimento sem lote vencido no histórico', icone: 'fas fa-circle-question', tom: 'amber', itens: semValidade.value, colunas: COL_SEM_VALIDADE, facetas: [], ordem: { chave: 'data', direcao: 'desc' }, explicacao: 'O produto teve baixa por vencimento, mas nenhum lote dele venceu perto da data: a validade não estava cadastrada (ou estava com outra data).' }] : [])
])

// --- Perda por semana ---
const semanas = computed(() => {
  const lista = resumo.value.porSemana.slice(-10)
  const max = Math.max(1, ...lista.map(s => s.valor))
  return lista.map(s => ({ ...s, largura: `${Math.max(2, (s.valor / max) * 100)}%` }))
})

// --- Aproveitamento por setor ou fornecedor ---
const agrupamento = ref('setor')
const linhasGrupo = computed(() => (agrupamento.value === 'setor' ? resumo.value.porSetor : resumo.value.porFornecedor))
const COL_GRUPO = computed(() => [
  { chave: 'nome', titulo: agrupamento.value === 'setor' ? 'Setor' : 'Fornecedor', tipo: 'texto' },
  { chave: 'lotes', titulo: 'Lotes que terminaram', tipo: 'numero' },
  { chave: 'venceram', titulo: 'Venceram', tipo: 'numero' },
  { chave: 'taxaVencidos', titulo: '% vencidos', tipo: 'numero', formato: v => pct(v), badge: v => (v >= 0.4 ? 'bg-red-50 text-red-700' : v >= 0.2 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700') },
  { chave: 'valorPerdido', titulo: 'Perda', tipo: 'numero', formato: v => (v ? reais(v) : '—') }
])

// --- Todos os lotes ---
const DESTINO = { ativo: 'Na validade', saiuAntes: 'Saiu antes de vencer', venceu: 'Venceu' }
const linhasLotes = computed(() => ciclos.value.map(c => ({ ...c, situacao: c.retiradaPendente ? 'Vencido na lista' : c.incerto ? 'Saiu (sem foto perto da data)' : DESTINO[c.destino] })))
const COL_LOTES = [
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'setor', titulo: 'Setor', tipo: 'categoria', rapido: true },
  { chave: 'fornecedor', titulo: 'Fornecedor', tipo: 'categoria', oculta: true },
  { chave: 'validade', titulo: 'Validade', tipo: 'data' },
  { chave: 'situacao', titulo: 'Situação', tipo: 'categoria', rapido: true, badge: v => ({ Venceu: 'bg-red-50 text-red-700', 'Vencido na lista': 'bg-red-50 text-red-700', 'Saiu antes de vencer': 'bg-emerald-50 text-emerald-700', 'Na validade': 'bg-slate-100 text-slate-700' })[v] || 'bg-slate-50 text-slate-600' },
  { chave: 'primeira', titulo: 'Na lista desde', tipo: 'data' },
  { chave: 'qtdMax', titulo: 'Maior quantidade', tipo: 'numero', formato: (v, i) => qtd(v, i.unidade) },
  { chave: 'sobra', titulo: 'Venceu', tipo: 'numero', formato: (v, i) => (v ? qtd(v, i.unidade) : '—') },
  { chave: 'valorSobra', titulo: 'Perda', tipo: 'numero', formato: v => (v ? reais(v) : '—') },
  { chave: 'saiuEm', titulo: 'Saiu da lista', tipo: 'data' }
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
  <section class="space-y-6">
    <p class="max-w-[80ch] text-sm leading-relaxed text-slate-600">
      Cada atualização das validades vira uma foto do dia, com a quantidade de cada lote. Com as fotos dá para ver como cada lote terminou e o que deve vencer. Clique num cartão para ver a lista.
    </p>

    <p v-if="carregando && !fotos.length" class="py-10 text-center text-sm text-slate-500"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando o histórico...</p>
    <UiEmptyState v-else-if="!store.fotos.length" title="O histórico começa hoje" description="A partir da próxima atualização das validades, cada dia vira uma foto. Em uma ou duas semanas já dá para ver como os lotes terminam." icon="fas fa-clock-rotate-left" />

    <template v-else>
      <p v-if="periodo < 14" class="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <i class="fas fa-circle-info mr-1 text-blue-600"></i>
        O histórico começou em {{ br(primeira) }}. Os números ficam mais completos conforme os dias passam.
      </p>

      <section class="space-y-3" aria-labelledby="hist-terminaram">
        <h2 id="hist-terminaram" class="font-semibold text-slate-900">Como os lotes terminaram</h2>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard v-for="c in terminaram" :key="c.titulo" :title="c.titulo" :value="c.valor" :description="c.descricao" :icon="c.icone" :tone="c.tom" :critical="Boolean(c.critico)" :explicacao="c.explicacao" :itens="c.itens" :colunas="c.colunas" :facetas="c.facetas" :ordem-inicial="c.ordem" :ao-clicar-item="abrir" />
        </div>
      </section>

      <section class="space-y-3" aria-labelledby="hist-agora">
        <h2 id="hist-agora" class="font-semibold text-slate-900">O que olhar agora</h2>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard v-for="c in agora" :key="c.titulo" :title="c.titulo" :value="c.valor" :description="c.descricao" :icon="c.icone" :tone="c.tom" :explicacao="c.explicacao" :detalhes="c.detalhes || []" :itens="c.itens" :colunas="c.colunas" :facetas="c.facetas" :ordem-inicial="c.ordem" :ao-clicar-item="abrir" />
        </div>
      </section>

      <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] [&>*]:min-w-0">
        <section class="ui-card p-5">
          <h2 class="font-semibold text-slate-900">Perda por vencimento, por semana</h2>
          <p class="mb-3 text-xs text-slate-500">Valor dos lotes que venceram, pela semana da validade.</p>
          <p v-if="!semanas.length" class="py-6 text-center text-sm text-slate-500">Nenhum lote venceu no período.</p>
          <ul v-else class="space-y-2">
            <li v-for="s in semanas" :key="s.semana" class="grid grid-cols-[4.5rem_minmax(0,1fr)_6.5rem] items-center gap-2 text-xs">
              <span class="tabular-nums text-slate-500">{{ br(s.semana).slice(0, 5) }}</span>
              <span class="h-3 overflow-hidden rounded bg-slate-100"><span class="block h-full rounded bg-red-500/80" :style="{ width: s.largura }"></span></span>
              <span class="text-right tabular-nums"><b class="font-semibold text-slate-800">{{ reaisInteiros(s.valor) }}</b> <span class="text-slate-500">· {{ s.lotes }}</span></span>
            </li>
          </ul>
        </section>

        <section class="space-y-2">
          <div class="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 class="font-semibold text-slate-900">Vencidos por {{ agrupamento === 'setor' ? 'setor' : 'fornecedor' }}</h2>
              <p class="text-xs text-slate-500">Dos lotes que já terminaram, quantos venceram e quanto se perdeu.</p>
            </div>
            <div class="flex gap-1" role="group" aria-label="Agrupar por">
              <button v-for="g in [['setor', 'Setor'], ['fornecedor', 'Fornecedor']]" :key="g[0]" type="button" class="rounded-full px-3 py-1 text-xs font-semibold" :class="agrupamento === g[0] ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'" :aria-pressed="agrupamento === g[0]" @click="agrupamento = g[0]">{{ g[1] }}</button>
            </div>
          </div>
          <UiTabela :id="`validades-${agrupamento}`" :titulo="`Vencidos por ${agrupamento}`" :itens="linhasGrupo" :colunas="COL_GRUPO" :ordem-inicial="{ chave: 'valorPerdido', direcao: 'desc' }" chave-item="nome" :tamanho-pagina="10" :agrupavel="false" vazio="Nenhum lote terminou ainda." />
        </section>
      </div>

      <section class="space-y-2">
        <div>
          <h2 class="font-semibold text-slate-900">Todos os lotes</h2>
          <p class="text-xs text-slate-500">Cada lote (produto + validade) visto nas fotos e como terminou. Clique para abrir a ficha do item com a linha do tempo.</p>
        </div>
        <UiTabela id="validades-lotes" titulo="Lotes de validade" :itens="linhasLotes" :colunas="COL_LOTES" :ordem-inicial="{ chave: 'validade', direcao: 'desc' }" chave-item="chave" clicavel @linha="abrir" />
      </section>

      <details class="ui-card group p-4">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-slate-800">
          <span><i class="fas fa-camera mr-2 text-slate-400" aria-hidden="true"></i>Fotos das validades: {{ store.fotos.length }} em {{ periodo }} dias ({{ br(primeira) }} a {{ br(ultima) }})</span>
          <i class="fas fa-chevron-down text-xs text-slate-400 transition group-open:rotate-180" aria-hidden="true"></i>
        </summary>
        <p class="mt-2 text-xs text-slate-500">Quantidade do lote como está no RUB; sem os lotes do RUB, vale o estoque do produto. Valores pelo {{ origemCusto }}.<template v-if="resumo.incertos"> {{ int(resumo.incertos) }} lotes saíram em dias sem foto perto da validade e ficam fora das contas.</template></p>
        <div class="mt-3">
          <UiTabela id="validades-fotos" titulo="Fotos das validades" :itens="linhasFotos" :colunas="COL_FOTOS" :ordem-inicial="{ chave: 'data', direcao: 'desc' }" :tamanho-pagina="10" chave-item="id" :agrupavel="false">
            <template #celula-menu="{ item }"><UiMenu :acoes="acoesDaFoto(item)" rotulo="" estilo="ferramenta" titulo="Ações da foto" /></template>
          </UiTabela>
        </div>
      </details>
    </template>
  </section>
</template>

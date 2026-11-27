<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuditoriasStore } from '../stores/auditoriasStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { exportarBackupJson } from '../utils/backup/backup'
import { formatarDataBR } from '../utils/busca'
import { formatarDataSemana } from '../utils/data'
import {
  META_PENDENTE_PERCENTUAL,
  metricasAuditoria,
  montarAgendaSemana,
  paraISOLocal,
  serieEvolucao
} from '../utils/auditoria/metricasAuditoria'
import { formatarBytes, precisaLembrarBackup } from '../utils/backup/saudeDados'
import { estadoBackup } from '../utils/backup/lembreteBackup'
import { itensParaMeta } from '../utils/auditoria/analiseHistorica'
import { useAnaliseEstoque } from '../composables/useAnaliseEstoque'
import { useNaoVinculadosStore } from '../stores/naoVinculadosStore'
import { useInteligencia } from '../composables/useInteligencia'
import { useResumoSemana } from '../composables/useResumoSemana'
import { explicar, oQueE } from '../utils/glossario'
import UiAcoes from '../components/ui/UiAcoes.vue'
import SparklineMeta from '../components/ui/SparklineMeta.vue'
import AtualizarComRub from '../components/rub/AtualizarComRub.vue'
import AvisosRub from '../components/rub/AvisosRub.vue'
import ImagemVencimentos from '../components/vencimentos/ImagemVencimentos.vue'
import ImagemNaoVinculados from '../components/estoque/ImagemNaoVinculados.vue'

const router = useRouter()
const auditoriasStore = useAuditoriasStore()
const vencStore = useVencimentosStore()
const estoque = useAnaliseEstoque()

// Resultados só com as válidas; a agenda recebe todas para mostrar as canceladas como tal.
const todasAuditorias = computed(() => (Array.isArray(auditoriasStore.auditorias) ? auditoriasStore.auditorias.filter(Boolean) : []))
const auditorias = computed(() => auditoriasStore.auditoriasValidas || [])
const totalAuditorias = computed(() => auditorias.value.length)


const resumoVenc = computed(() => vencStore.analise || { total: 0, vencidos: 0, hoje: 0, ate3: 0 })
// ---------- Saudação ----------
const agora = new Date()
const dataExtenso = (texto => texto.charAt(0).toUpperCase() + texto.slice(1))(`${agora.toLocaleDateString('pt-BR', { weekday: 'long' })}, ${formatarDataBR(agora)}`)
const tiposHoje = computed(() => auditoriasStore.tiposAuditoriaPorDia[agora.getDay()] || [])

// ---------- Agenda ----------
const agenda = computed(() => montarAgendaSemana(todasAuditorias.value, auditoriasStore.tiposAuditoriaPorDia, agora))
const estadosAgenda = {
  meta: { rotulo: 'Na meta', icone: 'fas fa-circle-check', classe: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  foraMeta: { rotulo: 'Fora da meta', icone: 'fas fa-circle-xmark', classe: 'border-red-200 bg-red-50 text-red-800' },
  andamento: { rotulo: 'Em andamento', icone: 'fas fa-spinner', classe: 'border-blue-200 bg-blue-50 text-blue-800' },
  hoje: { rotulo: 'Criar hoje', icone: 'fas fa-plus', classe: 'border-blue-300 border-dashed bg-white text-blue-700' },
  atrasada: { rotulo: 'Não criada', icone: 'fas fa-triangle-exclamation', classe: 'border-amber-200 bg-amber-50 text-amber-800' },
  futura: { rotulo: 'Planejada', icone: 'fas fa-clock', classe: 'border-slate-200 bg-slate-50 text-slate-500' },
  cancelada: { rotulo: 'Cancelada', icone: 'fas fa-ban', classe: 'border-slate-200 bg-slate-100 text-slate-500 line-through' }
}
const abrirItemAgenda = (dia, item) => {
  if (item.auditoria) router.push(`/auditoria/${item.auditoria.id}`)
  else router.push({ path: '/auditorias', query: { data: dia.data, tipo: item.tipo } })
}

// ---------- Evolução ----------
const evolucao = computed(() => ['Etiqueta', 'Presença', 'Ruptura'].map(tipo => {
  const pontos = serieEvolucao(auditorias.value, tipo, 10)
  const atual = pontos.at(-1)
  const anterior = pontos.at(-2)
  return {
    tipo,
    pontos,
    atual: atual?.valor ?? null,
    variacao: atual && anterior ? atual.valor - anterior.valor : null,
    naMeta: atual ? atual.valor <= META_PENDENTE_PERCENTUAL : null
  }
}))

// ---------- Cartões do dia: última auditoria, validades, não vinculados e reincidências ----------
// Pequenos, com a imagem para o WhatsApp onde ela existe (a mesma de cada tela).
const ultimaAuditoria = computed(() => [...auditorias.value].sort((a, b) => String(b.data).localeCompare(String(a.data)) || (b.id || 0) - (a.id || 0))[0] || null)
const metricasUltima = computed(() => (ultimaAuditoria.value ? metricasAuditoria(ultimaAuditoria.value) : null))
const salvarImagemAuditoria = () => { if (ultimaAuditoria.value) router.push({ path: `/auditoria/${ultimaAuditoria.value.id}`, query: { imagem: '1' } }) }
const RANK_PRAZO = { vencidos: 0, hoje: 1, ate3: 2 }
const setoresVenc = computed(() => Object.entries(resumoVenc.value.porSetor || {}).map(([nome, s]) => ({ nome, total: s.total, vencidos: s.vencidos || 0, hoje: s.hoje || 0, ate3: s.ate3 || 0 })))
const urgentesVenc = computed(() => vencStore.itens.filter(i => i._prazo in RANK_PRAZO).sort((a, b) => RANK_PRAZO[a._prazo] - RANK_PRAZO[b._prazo] || (a._diasParaVencer ?? 9999) - (b._diasParaVencer ?? 9999)).slice(0, 10))
const imagemVenc = ref(null)
const imagemNv = ref(null)
// alvo: o componente da imagem (no template o Vue já entrega o componente, não a ref).
const salvarComponente = async (alvo) => {
  try { await alvo?.salvar() } catch (e) { auditoriasStore.addToast(`Não foi possível gerar a imagem: ${e?.message || e}`, 'error') }
}
const nvPendentes = computed(() => estoque.naoVinculados.value)
const nvHojeCartao = computed(() => nvPendentes.value.filter(i => i.primeiroVisto === paraISOLocal(agora)).length)

// ---------- Prioridades do dia ----------
// Uma lista curta do que fazer agora, juntando auditorias, validades, estoque e backup.
// tom: urgente (vermelho) · atencao (âmbar) · info (azul)
const nvStore = useNaoVinculadosStore()
// Previsões (o que está para acontecer): detalhes e evidência nos alertas de cada tela.
const ia = useInteligencia()
const { abrirResumoSemana } = useResumoSemana()
const curtoBR = iso => formatarDataBR(iso)
const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
const prioridades = computed(() => {
  const lista = []
  for (const dia of agenda.value) {
    for (const item of dia.itens) {
      if (item.estado === 'hoje') lista.push({ tom: 'atencao', icone: 'fas fa-plus', titulo: `Criar a auditoria de ${item.tipo} de hoje`, detalhe: 'Planejada para hoje e ainda não criada.', to: { path: '/auditorias', query: { data: dia.data, tipo: item.tipo } }, ordem: 2 })
      if (item.estado === 'atrasada') lista.push({ tom: 'atencao', icone: 'fas fa-triangle-exclamation', titulo: `${item.tipo} de ${curtoBR(dia.data)} não foi criada`, detalhe: 'Auditoria planejada da semana que ficou sem registro.', to: { path: '/auditorias', query: { data: dia.data, tipo: item.tipo } }, ordem: 4 })
    }
  }
  for (const a of auditorias.value.filter(x => x.status !== 'fechada')) {
    const faltam = itensParaMeta(a)
    if (faltam === null) continue
    lista.push(faltam > 0
      ? { tom: 'urgente', icone: 'fas fa-bullseye', titulo: `${a.tipo} de ${curtoBR(a.data)}: faltam ${plural(faltam, 'item', 'itens')} para a meta`, detalhe: `${metricasAuditoria(a).percentualPendente.toFixed(1)}% pendente, meta de ${META_PENDENTE_PERCENTUAL}%.`, to: `/auditoria/${a.id}`, ordem: 1 }
      : { tom: 'info', icone: 'fas fa-lock', titulo: `${a.tipo} de ${curtoBR(a.data)} está na meta`, detalhe: 'Pode ser fechada.', to: `/auditoria/${a.id}`, ordem: 6 })
  }
  const r = resumoVenc.value
  if (r.vencidos) lista.push({ tom: 'urgente', icone: 'fas fa-ban', titulo: `Retirar ${plural(r.vencidos, 'item vencido', 'itens vencidos')}`, detalhe: explicar('vencidos'), to: { path: '/vencimentos', query: { prazo: 'vencidos' } }, ordem: 0 })
  if (r.hoje) lista.push({ tom: 'atencao', icone: 'fas fa-tag', titulo: `Rebaixar ${plural(r.hoje, 'item que vence', 'itens que vencem')} hoje`, detalhe: 'Expor na frente e rebaixar.', to: { path: '/vencimentos', query: { prazo: 'hoje' } }, ordem: 2 })
  const e = estoque.resumo.value
  if (e.reincidentes) lista.push({ tom: 'atencao', icone: 'fas fa-repeat', titulo: estoque.reincidenciasPeloRub.value ? `${plural(e.reincidentes, 'reincidência', 'reincidências')} na Presença (como no RUB)` : `${plural(e.reincidentes, 'item', 'itens')} com estoque sem leitura há ${estoque.limiarReincidencia.value}+ dias`, detalhe: explicar('reincidencias'), to: { path: '/estoque', query: { aba: 'reincidencias' } }, ordem: 3 })
  if (e.semEstoque) lista.push({ tom: 'atencao', icone: 'fas fa-box-open', titulo: `${plural(e.semEstoque, 'item', 'itens')} na gôndola com estoque zerado`, detalhe: explicar('zerados'), to: { path: '/estoque', query: { aba: 'sem-estoque' } }, ordem: 3 })
  if (e.nuncaLidos) lista.push({ tom: 'info', icone: 'fas fa-eye-slash', titulo: `${plural(e.nuncaLidos, 'item', 'itens')} com estoque e nunca lidos`, detalhe: explicar('nuncaLidos'), to: { path: '/estoque', query: { aba: 'nunca-lidos' } }, ordem: 4 })
  const hoje = paraISOLocal(agora)
  const nvHoje = nvStore.itens.filter(i => i.status !== 'resolvido' && i.primeiroVisto === hoje).length
  if (e.naoVinculados) lista.push({ tom: 'info', icone: 'fas fa-link-slash', titulo: `Vincular ${plural(e.naoVinculados, 'item sem local', 'itens sem local')}`, detalhe: `${oQueE('naoVinculados')}${nvHoje ? ` ${nvHoje} chegaram hoje.` : ''}`, to: { path: '/estoque', query: { aba: 'nao-vinculados' } }, ordem: 5 })
  const venceAntes = ia.venceAntes.value.length
  if (venceAntes) lista.push({ tom: 'atencao', icone: 'fas fa-calendar-xmark', titulo: `Rebaixar ${plural(venceAntes, 'item que vai', 'itens que vão')} vencer antes de vender`, detalhe: explicar('venceAntes'), to: '/vencimentos', ordem: 2.5 })
  const vaiFaltar = ia.vaiFaltar.value.length
  if (vaiFaltar) lista.push({ tom: 'atencao', icone: 'fas fa-hourglass-end', titulo: `${plural(vaiFaltar, 'item vai', 'itens vão')} faltar em até 3 dias`, detalhe: explicar('vaiFaltar'), to: '/estoque', ordem: 3.5 })
  const piores = ia.proximaPresenca.value.filter(s => s.acimaDaMeta)
  if (piores.length) lista.push({ tom: 'info', icone: 'fas fa-chart-line', titulo: `Reforçar ${piores.slice(0, 2).map(s => s.setor.replace(/^d+s*-s*/, '')).join(' e ')} na próxima Presença`, detalhe: `Previsão: ${plural(piores.length, 'setor deve', 'setores devem')} passar da meta.`, to: '/auditorias/analise', ordem: 5.5 })
  if (lembrarBackup.value) lista.push({ tom: 'info', icone: 'fas fa-download', titulo: 'Fazer backup', detalhe: `${estadoBackup.alteracoes.length} alterações desde o último backup.`, acao: handleExportarBackup, ordem: 7 })
  return lista.sort((a, b) => a.ordem - b.ordem)
})
const mostrarTodasPrioridades = ref(false)
const TONS = {
  urgente: { icone: 'text-red-600' },
  atencao: { icone: 'text-amber-600' },
  info: { icone: 'text-blue-600' }
}

// ---------- Backup e armazenamento ----------
const ultimoBackup = computed(() => estadoBackup.ultimo)
const temDados = computed(() => totalAuditorias.value > 0 || resumoVenc.value.total > 0)
const lembrarBackup = computed(() => precisaLembrarBackup(ultimoBackup.value, temDados.value, new Date(), estadoBackup.alteracoes.length))
const exportando = ref(false)

const handleExportarBackup = async () => {
  exportando.value = true
  try {
    const resultado = await exportarBackupJson()
    auditoriasStore.addToast(`Backup exportado: ${formatarBytes(resultado.tamanhoFinal)}.`, 'success')
  } catch (err) {
    auditoriasStore.addToast('Erro ao exportar backup: ' + (err?.message || 'desconhecido'), 'error')
  } finally {
    exportando.value = false
  }
}

// --- Ações do cabeçalho: a auditoria do dia em destaque (Validades e Estoque já estão na barra do topo) ---
const acoesCabecalho = computed(() => [
  ...tiposHoje.value.map(tipo => ({ id: `nova-${tipo}`, rotulo: `Nova auditoria de ${tipo}`, icone: 'fas fa-plus', nivel: 'principal', termos: 'criar hoje', executar: () => router.push({ path: '/auditorias', query: { data: paraISOLocal(agora), tipo } }) })),
  ...(tiposHoje.value.length ? [] : [{ id: 'nova', rotulo: 'Nova auditoria', icone: 'fas fa-plus', nivel: 'secundaria', termos: 'criar importar planilha', executar: () => router.push('/auditorias') }]),
  { id: 'resumo-semana', rotulo: 'Resumo da semana', detalhe: 'Relatório: esta semana contra a anterior, previsões e acerto', icone: 'fas fa-file-lines', nivel: 'secundaria', termos: 'relatorio semanal pdf imprimir previsoes perdas', executar: () => abrirResumoSemana() }
])
</script>

<template>
  <div class="ui-page">
    <!-- Cabeçalho: o dia e o que está planejado para ele -->
    <header class="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h1 class="text-[1.75rem] font-semibold leading-tight tracking-tight text-slate-950 first-letter:uppercase md:text-[2rem]">{{ dataExtenso }}</h1>
        <p class="mt-1 text-sm text-slate-500">
          <template v-if="tiposHoje.length">Auditoria de hoje: <span class="font-semibold text-slate-800">{{ tiposHoje.join(', ') }}</span>.</template>
          <template v-else>Nenhuma auditoria planejada para hoje.</template>
        </p>
      </div>
      <UiAcoes :acoes="acoesCabecalho" contexto="Início" />
    </header>

    <!-- RUB: avisos só quando há; a atualização numa linha (o passo a passo abre em "Como atualizar") -->
    <AvisosRub />
    <AtualizarComRub />

    <!-- Cartões do dia -->
    <section aria-label="Resumo do dia" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <article class="ui-card flex flex-col p-4">
        <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><i class="fas fa-clipboard-check" aria-hidden="true"></i>Última auditoria</p>
        <template v-if="ultimaAuditoria">
          <RouterLink :to="`/auditoria/${ultimaAuditoria.id}`" class="mt-2 block hover:text-blue-700">
            <span class="block text-sm font-semibold text-slate-900">{{ ultimaAuditoria.tipo }} · {{ curtoBR(ultimaAuditoria.data) }}</span>
            <span class="mt-1 block text-2xl font-semibold tabular-nums" :class="metricasUltima.percentualPendente <= META_PENDENTE_PERCENTUAL ? 'text-emerald-700' : 'text-red-700'">{{ metricasUltima.percentualPendente.toFixed(1).replace('.', ',') }}% <span class="text-xs font-medium text-slate-500">pendente</span></span>
            <span class="block text-xs text-slate-500">{{ metricasUltima.percentualPendente <= META_PENDENTE_PERCENTUAL ? 'Dentro da meta' : 'Fora da meta' }} de {{ META_PENDENTE_PERCENTUAL }}% · {{ ultimaAuditoria.status === 'fechada' ? 'fechada' : 'em andamento' }}</span>
          </RouterLink>
          <button type="button" class="ui-btn-secondary mt-auto self-start py-1.5 text-xs" @click="salvarImagemAuditoria"><i class="fas fa-image"></i>Salvar imagem</button>
        </template>
        <p v-else class="mt-2 text-sm text-slate-500">Nenhuma auditoria ainda.</p>
      </article>

      <article class="ui-card flex flex-col p-4">
        <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><i class="fas fa-calendar-xmark" aria-hidden="true"></i>Validades</p>
        <RouterLink to="/vencimentos" class="mt-2 grid grid-cols-3 gap-2 hover:opacity-80">
          <span><span class="block text-2xl font-semibold tabular-nums" :class="resumoVenc.vencidos ? 'text-red-700' : 'text-slate-900'">{{ resumoVenc.vencidos.toLocaleString('pt-BR') }}</span><span class="block text-xs text-slate-500">vencidos</span></span>
          <span><span class="block text-2xl font-semibold tabular-nums" :class="resumoVenc.hoje ? 'text-amber-700' : 'text-slate-900'">{{ resumoVenc.hoje.toLocaleString('pt-BR') }}</span><span class="block text-xs text-slate-500">vencem hoje</span></span>
          <span><span class="block text-2xl font-semibold tabular-nums text-slate-900">{{ resumoVenc.ate3.toLocaleString('pt-BR') }}</span><span class="block text-xs text-slate-500">em até 3 dias</span></span>
        </RouterLink>
        <p class="mt-1 text-xs text-slate-500">Vencidos saem da venda hoje; os próximos, rebaixar e expor na frente.</p>
        <button type="button" class="ui-btn-secondary mt-3 self-start py-1.5 text-xs" :disabled="!resumoVenc.total || imagemVenc?.gerando" @click="salvarComponente(imagemVenc)"><i :class="imagemVenc?.gerando ? 'fas fa-spinner fa-spin' : 'fas fa-image'"></i>Salvar imagem</button>
      </article>

      <article class="ui-card flex flex-col p-4">
        <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><i class="fas fa-link-slash" aria-hidden="true"></i>Não vinculados</p>
        <RouterLink :to="{ path: '/estoque', query: { aba: 'nao-vinculados' } }" class="mt-2 block hover:opacity-80">
          <span class="block text-2xl font-semibold tabular-nums" :class="nvPendentes.length ? 'text-amber-700' : 'text-emerald-700'">{{ nvPendentes.length.toLocaleString('pt-BR') }}</span>
          <span class="block text-xs text-slate-500">{{ oQueE('naoVinculados') }}<template v-if="nvHojeCartao"> {{ nvHojeCartao }} chegaram hoje.</template></span>
        </RouterLink>
        <button type="button" class="ui-btn-secondary mt-auto self-start py-1.5 text-xs" :disabled="!nvPendentes.length || imagemNv?.gerando" @click="salvarComponente(imagemNv)"><i :class="imagemNv?.gerando ? 'fas fa-spinner fa-spin' : 'fas fa-image'"></i>Salvar imagem</button>
      </article>

      <RouterLink :to="{ path: '/estoque', query: { aba: 'reincidencias' } }" class="ui-card ui-card-hover flex flex-col p-4">
        <span class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><i class="fas fa-repeat" aria-hidden="true"></i>Reincidências</span>
        <span class="mt-2 block text-2xl font-semibold tabular-nums" :class="estoque.resumo.value.reincidentes ? 'text-red-700' : 'text-emerald-700'">{{ estoque.resumo.value.reincidentes.toLocaleString('pt-BR') }}</span>
        <span class="block text-xs text-slate-500">{{ oQueE('reincidencias') }} {{ estoque.reincidenciasPeloRub.value ? `Pendentes em mais de ${estoque.minimoReincidenciasRub.value - 1} auditorias em 6 meses, como no RUB.` : `Sem leitura há ${estoque.limiarReincidencia.value}+ dias.` }}</span>
        <span class="mt-auto pt-3 text-xs font-semibold text-blue-700">Ver a lista <i class="fas fa-chevron-right text-[0.625rem]" aria-hidden="true"></i></span>
      </RouterLink>
    </section>
    <ImagemVencimentos ref="imagemVenc" :resumo="resumoVenc" :setores="setoresVenc" :urgentes="urgentesVenc" />
    <ImagemNaoVinculados ref="imagemNv" :itens="nvPendentes" />

    <!-- Prioridades do dia -->
    <section class="ui-card overflow-hidden" aria-labelledby="titulo-prioridades">
      <div class="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div>
          <h2 id="titulo-prioridades" class="text-lg font-semibold text-slate-900">O que fazer agora</h2>
          <p class="text-xs text-slate-500">Auditorias, validades, estoque e backup, do mais urgente para o menos.</p>
        </div>
        <span class="text-xs text-slate-500">{{ prioridades.length ? `${prioridades.length} ${prioridades.length === 1 ? 'pendência' : 'pendências'}` : '' }}</span>
      </div>
      <p v-if="!prioridades.length" class="flex items-center gap-2 px-5 py-6 text-sm text-emerald-700"><i class="fas fa-circle-check"></i>Tudo em dia. Nada pendente por aqui.</p>
      <ul v-else class="grid divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0 xl:grid-cols-3">
        <li v-for="(p, i) in (mostrarTodasPrioridades ? prioridades : prioridades.slice(0, 6))" :key="p.titulo" class="md:border-b md:border-slate-100" :class="i % 3 !== 2 ? 'xl:border-r' : ''">
          <component :is="p.to ? 'RouterLink' : 'button'" :to="p.to" type="button" class="group relative flex h-full w-full items-start gap-3 px-5 py-3.5 text-left transition hover:bg-slate-50" @click="p.acao && p.acao()">
            <i :class="[p.icone, TONS[p.tom].icone, 'mt-0.5 w-4 text-center text-sm']" aria-hidden="true"></i>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-semibold text-slate-900 group-hover:text-blue-700">{{ p.titulo }}</span>
              <span class="block text-xs text-slate-500">{{ p.detalhe }}</span>
            </span>
            <i class="fas fa-chevron-right mt-1 text-[0.625rem] text-slate-300 group-hover:text-blue-600" aria-hidden="true"></i>
          </component>
        </li>
      </ul>
      <button v-if="prioridades.length > 6" type="button" class="w-full border-t border-slate-100 py-2 text-xs font-semibold text-blue-700 hover:bg-slate-50" @click="mostrarTodasPrioridades = !mostrarTodasPrioridades">
        {{ mostrarTodasPrioridades ? 'Mostrar menos' : `Ver mais ${prioridades.length - 6}` }}
      </button>
    </section>

    <!-- O dia: agenda da semana e evolução. O resto mora na tela de cada assunto (Vencimentos, Estoque, Auditorias, Configurações). -->
    <div class="space-y-6">
      <div class="grid grid-cols-1 gap-6">
        <!-- Agenda da semana -->
        <section class="ui-card p-5 md:p-6">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-lg font-bold text-slate-900">Agenda da semana</h2>
              <p class="text-xs text-slate-500">Auditorias planejadas e situação de cada uma.</p>
            </div>
            <RouterLink to="/auditorias" class="text-xs font-semibold text-blue-600 hover:underline">Calendário</RouterLink>
          </div>
          <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div
              v-for="dia in agenda"
              :key="dia.data"
              class="rounded-xl border p-3"
              :class="dia.ehHoje ? 'border-blue-300 bg-blue-50/40 ring-2 ring-blue-100' : 'border-slate-100'"
            >
              <p class="flex items-center justify-between text-xs font-semibold capitalize" :class="dia.ehHoje ? 'text-blue-700' : 'text-slate-500'">
                {{ formatarDataSemana(dia.dia) }}
                <span v-if="dia.ehHoje" class="rounded-full bg-blue-600 px-1.5 py-0.5 text-[0.625rem] font-bold text-white">Hoje</span>
              </p>
              <button
                v-for="item in dia.itens"
                :key="item.tipo"
                type="button"
                class="mt-2 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition hover:shadow-sm"
                :class="estadosAgenda[item.estado].classe"
                @click="abrirItemAgenda(dia, item)"
              >
                <i :class="[estadosAgenda[item.estado].icone, 'text-xs']"></i>
                <span class="min-w-0">
                  <span class="block truncate text-sm font-bold">{{ item.tipo }}</span>
                  <span class="block text-[0.6875rem] font-medium opacity-80">
                    {{ estadosAgenda[item.estado].rotulo }}<template v-if="item.auditoria"> · {{ metricasAuditoria(item.auditoria).percentualPendente.toFixed(1) }}%</template>
                  </span>
                </span>
              </button>
            </div>
          </div>
        </section>

        <!-- Evolução -->
        <section class="ui-card p-5 md:p-6">
          <div>
            <h2 class="text-lg font-bold text-slate-900">Evolução do % pendente</h2>
            <p class="text-xs text-slate-500">Últimas 10 auditorias de cada tipo. Linha tracejada = meta de {{ META_PENDENTE_PERCENTUAL }}%. Menor é melhor.</p>
          </div>
          <div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <article v-for="serie in evolucao" :key="serie.tipo" class="rounded-xl border border-slate-100 p-4">
              <div class="flex items-start justify-between gap-2">
                <p class="text-xs font-semibold text-slate-500">{{ serie.tipo }}</p>
                <span
                  v-if="serie.naMeta !== null"
                  class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.625rem] font-bold"
                  :class="serie.naMeta ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'"
                >
                  <i :class="serie.naMeta ? 'fas fa-check' : 'fas fa-xmark'"></i>{{ serie.naMeta ? 'Na meta' : 'Fora' }}
                </span>
              </div>
              <template v-if="serie.pontos.length">
                <div class="mt-1 flex items-baseline gap-2">
                  <p class="text-2xl font-bold tracking-tight text-slate-900">{{ serie.atual.toFixed(1) }}%</p>
                  <p v-if="serie.variacao !== null" class="text-xs font-semibold text-slate-500">
                    <i :class="serie.variacao <= 0 ? 'fas fa-arrow-down' : 'fas fa-arrow-up'"></i>
                    {{ Math.abs(serie.variacao).toFixed(1) }} p.p.
                  </p>
                </div>
                <SparklineMeta
                  class="mt-3"
                  :pontos="serie.pontos"
                  :meta="META_PENDENTE_PERCENTUAL"
                  @selecionar="p => router.push(`/auditoria/${p.id}`)"
                />
              </template>
              <p v-else class="mt-6 pb-6 text-center text-xs text-slate-400">Sem auditorias deste tipo.</p>
            </article>
          </div>
        </section>

      </div>

    </div>

  </div>
</template>

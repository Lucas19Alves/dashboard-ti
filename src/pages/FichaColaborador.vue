<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuditoriasStore } from '../stores/auditoriasStore'
import UiPageHeader from '../components/ui/UiPageHeader.vue'
import UiAcoes from '../components/ui/UiAcoes.vue'
import { GRUPOS } from '../composables/useAcoes'
import UiListaItens from '../components/ui/UiListaItens.vue'
import StatCard from '../components/ui/StatCard.vue'
import GraficoEvolucaoUsuario from '../components/analise/GraficoEvolucaoUsuario.vue'
import MapaLoja from '../components/auditoria/MapaLoja.vue'
import { evolucaoUsuarios } from '../utils/auditoria/historicoAuditorias'
import { duplas, mapaLeiturasColaborador, problemasColaborador, ritmoPorSetor } from '../utils/colaboradores/fichaColaborador'
import { formatarDataBR } from '../utils/busca'
import { rotuloUsuario, separarUsuario } from '../utils/colaboradores/usuario'
import { blocoTabela, selo } from '../utils/print'
import { useRelatorio } from '../composables/useRelatorio'
import { useAcompanhamento } from '../composables/useAcompanhamento'
import { TIPOS_ACOMPANHAMENTO, ocorrenciasDaPessoa } from '../utils/acompanhamento/acompanhamento'

// Ficha do colaborador: tudo sobre uma pessoa ao longo das auditorias, pronta para imprimir no feedback.
const route = useRoute()
const router = useRouter()
const store = useAuditoriasStore()
const usuario = computed(() => String(route.params.usuario || ''))
const pessoa = computed(() => separarUsuario(usuario.value))

const auditorias = computed(() => store.auditoriasValidas || [])
const comLeituras = computed(() => auditorias.value.filter(a => (a.analise?.porUsuario || {})[usuario.value]))
const evolucao = computed(() => evolucaoUsuarios(comLeituras.value).find(u => u.usuario === usuario.value) || null)
const setores = computed(() => ritmoPorSetor(comLeituras.value, usuario.value))
const mapa = computed(() => mapaLeiturasColaborador(comLeituras.value, usuario.value))
const problemas = computed(() => problemasColaborador(comLeituras.value, usuario.value))
const parceiros = computed(() => duplas(auditorias.value, { minimo: 1 })
  .filter(d => d.a === usuario.value || d.b === usuario.value)
  .map(d => ({ ...d, outro: d.a === usuario.value ? d.b : d.a })))
const periodo = computed(() => {
  const datas = comLeituras.value.map(a => String(a.data).slice(0, 10)).filter(Boolean).sort()
  return datas.length ? `${formatarDataBR(datas[0])} a ${formatarDataBR(datas.at(-1))}` : '—'
})

const fmt = v => (v === null || v === undefined ? '—' : Math.round(v).toLocaleString('pt-BR'))
const TENDENCIA = { subindo: 'subindo', caindo: 'caindo', estavel: 'estável', indefinida: 'poucas auditorias' }
const kpis = computed(() => {
  const e = evolucao.value
  return [
    { rotulo: 'Auditorias', valor: comLeituras.value.length, detalhe: periodo.value },
    { rotulo: 'Leituras', valor: (e?.leituras || 0).toLocaleString('pt-BR'), detalhe: `${fmt(e ? e.leituras / Math.max(1, e.auditorias) : 0)} por auditoria` },
    { rotulo: 'Ritmo médio', valor: `${fmt(e?.ritmoMedio)}/h`, detalhe: 'leituras por hora ativa' },
    { rotulo: 'Ritmo recente', valor: `${fmt(e?.ritmoRecente)}/h`, detalhe: `últimas 3 · ${TENDENCIA[e?.tendenciaRitmo || 'indefinida']}`, tom: e?.tendenciaRitmo === 'subindo' ? 'bom' : e?.tendenciaRitmo === 'caindo' ? 'ruim' : '' },
    { rotulo: '% com problema', valor: e?.percProblemaMedio === null || e?.percProblemaMedio === undefined ? '—' : `${e.percProblemaMedio.toFixed(1).replace('.', ',')}%`, detalhe: TENDENCIA[e?.tendenciaProblema || 'indefinida'], tom: (e?.percProblemaMedio || 0) > 5 ? 'ruim' : '' },
    { rotulo: 'Setores', valor: setores.value.length, detalhe: setores.value[0] ? `principal: ${setores.value[0].setor}` : '' }
  ]
})
// Cartões: cada um abre a participação em cada auditoria (ou os setores).
const participacoes = computed(() => (evolucao.value?.serie || []).map(s => ({ ...s, id: s.auditoriaId })))
const COLUNAS_PARTICIPACAO = [
  { chave: 'data', titulo: 'Data', formato: v => formatarDataBR(v) },
  { chave: 'tipo', titulo: 'Tipo' },
  { chave: 'leituras', titulo: 'Leituras', alinhamento: 'right' },
  { chave: 'ritmo', titulo: 'Ritmo (/h)', alinhamento: 'right', formato: v => (v === null || v === undefined ? '—' : `${Math.round(v)}/h`) },
  { chave: 'percProblema', titulo: '% com problema', alinhamento: 'right', formato: v => `${Number(v || 0).toFixed(1).replace('.', ',')}%` }
]
const COLUNAS_SETORES = [
  { chave: 'setor', titulo: 'Setor' },
  { chave: 'leituras', titulo: 'Leituras', alinhamento: 'right' },
  { chave: 'ritmo', titulo: 'Ritmo (/h)', alinhamento: 'right', formato: v => (v ? `${Math.round(v)}/h` : '—') }
]
const ORDEM_KPI = { Leituras: 'leituras', 'Ritmo médio': 'ritmo', 'Ritmo recente': 'data', '% com problema': 'percProblema' }
const abrirAuditoria = l => router.push(`/auditoria/${l.id}`)
const maiorRitmoSetor = computed(() => Math.max(1, ...setores.value.map(s => s.ritmo || 0)))

const colunasProblemas = [
  { chave: 'data', titulo: 'Data', formato: v => formatarDataBR(v) },
  { chave: 'tipo', titulo: 'Tipo' },
  { chave: 'codigo', titulo: 'Código' },
  { chave: 'produto', titulo: 'Produto', largura: 'max-w-72' },
  { chave: 'local', titulo: 'Local' },
  { chave: 'motivo', titulo: 'Motivo', alinhamento: 'center', badge: v => (v === 'Estoque zero' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700') }
]
// O que a pessoa resolveu nos registros (últimos 60 dias): validades conferidas, baixas por vencimento,
// itens achados que estavam pendentes, falta na gôndola lida, estoque negativo corrigido. Tarefas que ela
// cancelou aparecem à parte: cancelar não é resolver.
const { ocorrencias } = useAcompanhamento()
const resolveu = computed(() => ocorrenciasDaPessoa(ocorrencias.value, usuario.value).map(o => ({
  ...o, tipoRotulo: TIPOS_ACOMPANHAMENTO[o.tipo]?.rotulo || o.tipo, situacao: o.estado === 'resolvido' ? 'Resolveu' : 'Cancelou sem conferir', data: o.resolvidaEm || o.canceladaEm
})))
const resumoResolveu = computed(() => {
  const mapa = new Map()
  for (const o of resolveu.value) {
    const r = mapa.get(o.tipoRotulo) || { rotulo: o.tipoRotulo, resolveu: 0, cancelou: 0 }
    if (o.estado === 'resolvido') r.resolveu++
    else r.cancelou++
    mapa.set(o.tipoRotulo, r)
  }
  return [...mapa.values()].sort((a, b) => b.resolveu - a.resolveu)
})
const colunasResolveu = [
  { chave: 'data', titulo: 'Data', formato: v => formatarDataBR(v) },
  { chave: 'tipoRotulo', titulo: 'Problema' },
  { chave: 'codigo', titulo: 'Código' },
  { chave: 'produto', titulo: 'Produto', largura: 'max-w-72' },
  { chave: 'como', titulo: 'Como' },
  { chave: 'situacao', titulo: 'Situação', alinhamento: 'center', badge: v => (v === 'Resolveu' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800') }
]
const { abrir: abrirSeletor } = useRelatorio()
const imprimir = () => {
  const e = evolucao.value
  const nome = rotuloUsuario(usuario.value)
  abrirSeletor({
    id: 'ficha-colaborador',
    titulo: `Ficha do colaborador · ${pessoa.value.nome || usuario.value}`,
    subtitulo: `Período ${periodo.value}`,
    contexto: [
      { rotulo: 'Colaborador', valor: pessoa.value.nome || usuario.value },
      { rotulo: 'Matrícula', valor: pessoa.value.matricula || '—' },
      { rotulo: 'Período', valor: periodo.value },
      { rotulo: 'Auditorias', valor: comLeituras.value.length }
    ],
    indicadores: kpis.value.map(k => ({ rotulo: k.rotulo, valor: k.valor, detalhe: k.detalhe, tom: k.tom || 'neutro' })),
    assinaturas: ['Colaborador', 'Liderança', 'Data'],
    assinaturaPadrao: true,
    secoes: [
      ...(e?.serie?.length ? [{ id: 'evolucao', titulo: 'Evolução por auditoria', descricao: 'Leituras, ritmo e % com problema em cada auditoria.', gerar: () => blocoTabela({
        colunas: [
          { chave: 'data', titulo: 'Data', format: v => formatarDataBR(v) }, { chave: 'tipo', titulo: 'Tipo' },
          { chave: 'leituras', titulo: 'Leituras', alinhamento: 'right', barra: { max: Math.max(1, ...e.serie.map(x => x.leituras)) } },
          { chave: 'ritmo', titulo: 'Ritmo (/h)', alinhamento: 'right', format: v => fmt(v) },
          { chave: 'percProblema', titulo: '% com problema', alinhamento: 'right', html: v => selo(`${Number(v || 0).toFixed(1).replace('.', ',')}%`, v > 5 ? 'ruim' : v > 2 ? 'alerta' : 'cinza') }
        ],
        linhas: [...e.serie].reverse()
      }) }] : []),
      ...(setores.value.length ? [{ id: 'setores', titulo: 'Setores', descricao: 'Onde lê e em que ritmo.', gerar: () => blocoTabela({
        colunas: [
          { chave: 'setor', titulo: 'Setor' }, { chave: 'leituras', titulo: 'Leituras', alinhamento: 'right' },
          { chave: 'participacao', titulo: 'Participação', alinhamento: 'right', format: v => `${v.toFixed(0)}%` },
          { chave: 'ritmo', titulo: 'Ritmo (/h)', alinhamento: 'right', format: v => fmt(v), barra: { max: maiorRitmoSetor.value } }
        ],
        linhas: setores.value.slice(0, 15)
      }) }] : []),
      ...(parceiros.value.length ? [{ id: 'parceiros', titulo: 'Com quem rende mais', descricao: 'Ritmo das duas pessoas quando leem o mesmo setor.', padrao: false, gerar: () => blocoTabela({
        colunas: [
          { chave: 'nome', titulo: 'Parceiro' }, { chave: 'setoresTexto', titulo: 'Setores' }, { chave: 'juntas', titulo: 'Vezes', alinhamento: 'right' },
          { chave: 'rendimento', titulo: 'Rendimento', alinhamento: 'right', html: v => selo(`${v >= 0 ? '+' : ''}${v.toFixed(0)}%`, v >= 0 ? 'bom' : 'ruim') }
        ],
        linhas: parceiros.value.slice(0, 10).map(p => ({ ...p, nome: rotuloUsuario(p.outro), setoresTexto: p.setores.slice(0, 3).join(', ') }))
      }) }] : []),
      ...(problemas.value.length ? [{ id: 'problemas', titulo: `Leituras com problema (${problemas.value.length})`, descricao: `Estoque zero ou fora do local, mais recentes de ${nome}.`, padrao: false, gerar: () => blocoTabela({
        colunas: [{ chave: 'data', titulo: 'Data', format: v => formatarDataBR(v) }, { chave: 'tipo', titulo: 'Tipo' }, { chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'local', titulo: 'Local' }, { chave: 'motivo', titulo: 'Motivo' }],
        linhas: problemas.value.slice(0, 80)
      }) }] : [])
    ]
  })
}

// Ações (padrão do sistema; também no Ctrl+K).
const acoesCabecalho = computed(() => [
  { id: 'colab-relatorio', rotulo: 'Relatório', detalhe: 'PDF da ficha do colaborador', icone: 'fas fa-file-pdf', nivel: 'secundaria', grupo: GRUPOS.exportar, desativado: !comLeituras.value.length, termos: 'pdf imprimir colaborador', executar: imprimir }
])
</script>

<template>
  <div class="ui-page">
    <button type="button" class="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-blue-700 print:hidden" @click="router.back()">
      <i class="fas fa-arrow-left" aria-hidden="true"></i>Voltar
    </button>

    <UiPageHeader :title="pessoa.nome || usuario" :subtitle="`${pessoa.matricula ? `Matrícula ${pessoa.matricula} · ` : ''}Ficha do colaborador · ${periodo}`" icon="fas fa-id-badge">
      <template #actions>
        <UiAcoes class="print:hidden" :acoes="acoesCabecalho" contexto="Ficha do colaborador" />
      </template>
    </UiPageHeader>

    <div v-if="!comLeituras.length" class="ui-card px-6 py-14 text-center">
      <i class="fas fa-user-slash text-3xl text-slate-300" aria-hidden="true"></i>
      <p class="mt-3 font-semibold text-slate-700">Nenhuma leitura deste colaborador nas auditorias salvas</p>
    </div>

    <template v-else>
      <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <template v-for="k in kpis" :key="k.rotulo">
          <StatCard v-if="k.rotulo === 'Setores'" :title="k.rotulo" :value="k.valor" :description="k.detalhe" icon="fas fa-layer-group" :itens="setores" :colunas="COLUNAS_SETORES" :ordem-inicial="{ chave: 'leituras', direcao: 'desc' }" />
          <StatCard v-else :title="k.rotulo" :value="k.valor" :description="k.detalhe" icon="fas fa-clipboard-check" :tone="k.tom === 'bom' ? 'green' : k.tom === 'ruim' ? 'red' : 'blue'" :critical="k.tom === 'ruim'" :itens="participacoes" :colunas="COLUNAS_PARTICIPACAO" :ordem-inicial="{ chave: ORDEM_KPI[k.rotulo] || 'data', direcao: 'desc' }" :ao-clicar-item="abrirAuditoria" />
        </template>
      </div>

      <div class="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section class="ui-card p-5">
          <h2 class="text-base font-bold text-slate-900">Evolução por auditoria</h2>
          <p class="text-xs text-slate-500">Ritmo (linha) e % de leituras com problema (barras).</p>
          <GraficoEvolucaoUsuario v-if="evolucao" class="mt-3" :usuario="evolucao" />
        </section>

        <section class="ui-card p-5">
          <h2 class="text-base font-bold text-slate-900">Setores</h2>
          <p class="text-xs text-slate-500">Onde lê e em que ritmo (tempo entre leituras seguidas, sem pausas).</p>
          <ul class="mt-4 space-y-3">
            <li v-for="s in setores.slice(0, 10)" :key="s.setor" class="text-sm">
              <div class="flex items-baseline justify-between gap-2">
                <span class="truncate font-semibold text-slate-800">{{ s.setor }}</span>
                <span class="shrink-0 text-xs text-slate-500">{{ s.leituras.toLocaleString('pt-BR') }} leituras · {{ s.participacao.toFixed(0) }}%</span>
              </div>
              <div class="mt-1 flex items-center gap-2">
                <span class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span class="block h-full rounded-full bg-blue-500" :style="{ width: `${((s.ritmo || 0) / maiorRitmoSetor) * 100}%` }"></span></span>
                <span class="w-14 text-right text-xs font-bold text-slate-700">{{ s.ritmo === null ? '—' : `${fmt(s.ritmo)}/h` }}</span>
              </div>
            </li>
          </ul>
        </section>
      </div>

      <section class="space-y-2">
        <h2 class="text-base font-bold text-slate-900">Onde costuma ler</h2>
        <p class="text-xs text-slate-500">Leituras do colaborador por área, somando {{ comLeituras.length }} auditoria(s).</p>
        <MapaLoja :auditoria="mapa" :is-item-lido="() => true" :itens-disponiveis="false" modo-inicial="leituras" :modos="['leituras']" :laterais="false" />
      </section>

      <div class="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section class="ui-card p-5">
          <h2 class="text-base font-bold text-slate-900">Com quem rende mais</h2>
          <p class="text-xs text-slate-500">Auditorias lendo o mesmo setor que outra pessoa; % = ritmo das duas acima ou abaixo do normal de cada uma.</p>
          <p v-if="!parceiros.length" class="mt-4 text-sm text-slate-500">Ainda não há auditorias em setor compartilhado com horário suficiente.</p>
          <ul v-else class="mt-3 divide-y divide-slate-100">
            <li v-for="p in parceiros.slice(0, 8)" :key="p.outro" class="flex items-center gap-3 py-2 text-sm">
              <router-link :to="`/colaborador/${encodeURIComponent(p.outro)}`" class="min-w-0 flex-1 truncate font-semibold text-slate-800 hover:text-blue-700">{{ rotuloUsuario(p.outro) }}</router-link>
              <span class="hidden truncate text-xs text-slate-500 sm:block" :title="p.setores.join(', ')">{{ p.setores.slice(0, 2).join(', ') }}</span>
              <span class="shrink-0 text-xs text-slate-500">{{ p.juntas }}×</span>
              <span class="w-16 shrink-0 text-right font-black" :class="p.rendimento >= 0 ? 'text-emerald-700' : 'text-red-700'">{{ p.rendimento >= 0 ? '+' : '' }}{{ p.rendimento.toFixed(0) }}%</span>
            </li>
          </ul>
        </section>

        <section class="ui-card p-5">
          <h2 class="text-base font-bold text-slate-900">Leituras com problema ({{ problemas.length }})</h2>
          <p class="mb-3 text-xs text-slate-500">Estoque zero ou produto fora do local, das mais recentes.</p>
          <UiListaItens :itens="problemas" :colunas="colunasProblemas" :facetas="[{ chave: 'motivo', titulo: 'Motivo' }, { chave: 'tipo', titulo: 'Tipo' }]" :titulo="`Problemas de ${rotuloUsuario(usuario)}`" :passo="20" />
        </section>
      </div>

      <section v-if="resolveu.length" class="ui-card p-5">
        <h2 class="text-base font-bold text-slate-900">O que resolveu (60 dias)</h2>
        <p class="mb-3 text-xs text-slate-500">Pelos registros: tarefa de validade encerrada, baixa por vencimento, item pendente achado numa auditoria, falta na gôndola lida, estoque negativo corrigido. Tarefas canceladas ficam à parte: cancelar não é resolver.</p>
        <ul class="mb-3 flex flex-wrap gap-2 text-xs">
          <li v-for="r in resumoResolveu" :key="r.rotulo" class="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
            {{ r.rotulo }}: <b class="text-slate-900">{{ r.resolveu }}</b><template v-if="r.cancelou"> · <span class="text-amber-800">{{ r.cancelou }} cancelada{{ r.cancelou === 1 ? '' : 's' }} sem conferir</span></template>
          </li>
        </ul>
        <UiListaItens :itens="resolveu" :colunas="colunasResolveu" :facetas="[{ chave: 'tipoRotulo', titulo: 'Problema' }, { chave: 'situacao', titulo: 'Situação' }]" :titulo="`O que ${rotuloUsuario(usuario)} resolveu`" :passo="20" />
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAcompanhamento } from '../../composables/useAcompanhamento'
import { rotuloUsuario } from '../../utils/colaboradores/usuario'
import { hojeISO, somarDias } from '../../utils/data'
import UiTabela from '../ui/UiTabela.vue'

// Itens que saíram de uma lista do RUB (falta na gôndola, estoque negativo, trânsito) nos últimos 30 dias:
// quando entraram, quando saíram, como e quem resolveu (pelos registros; utils/acompanhamento).
const props = defineProps({
  tipo: { type: String, required: true },
  titulo: { type: String, default: 'Saíram da lista nos últimos 30 dias' }
})
const emit = defineEmits(['abrir'])
const { doTipo } = useAcompanhamento()
const lista = doTipo(props.tipo)
const desde = somarDias(hojeISO(), -29)
const resolvidos = computed(() => lista.value.filter(o => o.estado === 'resolvido' && o.resolvidaEm >= desde).map(o => ({ ...o, quem: o.por ? rotuloUsuario(o.por) : '' })))
const abertos = computed(() => lista.value.filter(o => o.estado === 'aberto'))
const dias = v => `${(Math.round(v * 10) / 10).toLocaleString('pt-BR')} ${v === 1 ? 'dia' : 'dias'}`
const resumo = computed(() => {
  const r = resolvidos.value
  if (!r.length) return ''
  const media = r.reduce((s, o) => s + o.dias, 0) / r.length
  const comQuem = r.filter(o => o.por).length
  const antigo = abertos.value.reduce((m, o) => Math.max(m, o.dias), 0)
  return `${r.length} ${r.length === 1 ? 'saiu' : 'saíram'} da lista, em média ${dias(media)} depois de entrar; ${comQuem ? `${comQuem} com quem resolveu identificado` : 'nenhum com responsável identificado'}.${antigo ? ` O que está na lista há mais tempo: ${dias(antigo)}.` : ''}`
})
const COLUNAS = [
  { chave: 'produto', titulo: 'Produto', tipo: 'texto' },
  { chave: 'codigo', titulo: 'Código', tipo: 'texto' },
  { chave: 'abertaEm', titulo: 'Entrou', tipo: 'data' },
  { chave: 'resolvidaEm', titulo: 'Saiu', tipo: 'data' },
  { chave: 'dias', titulo: 'Dias na lista', tipo: 'numero' },
  { chave: 'como', titulo: 'Como', tipo: 'texto' },
  { chave: 'quem', titulo: 'Por', tipo: 'categoria', rapido: true },
  { chave: 'detalhe', titulo: 'Detalhe', tipo: 'texto', oculta: true }
]
</script>

<template>
  <section v-if="resolvidos.length" class="space-y-2">
    <div>
      <h2 class="font-semibold text-slate-900">{{ titulo }}</h2>
      <p class="max-w-[80ch] text-xs leading-relaxed text-slate-500">{{ resumo }} Quem resolveu vem dos registros: leitura do item numa auditoria ou movimentação do produto no RUB.</p>
    </div>
    <UiTabela :id="`resolvidos-${tipo}`" :titulo="titulo" :itens="resolvidos" :colunas="COLUNAS" :ordem-inicial="{ chave: 'resolvidaEm', direcao: 'desc' }" chave-item="id" clicavel :tamanho-pagina="10" @linha="emit('abrir', $event.codigo)" />
  </section>
</template>

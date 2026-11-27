<script setup>
import { computed, ref, watch } from 'vue'
import { useRubStore } from '../../stores/rubStore'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { enderecoRub, montarFavorito } from '../../rub/protocolo'
import { formatarDataHora } from '../../utils/data'
import { configuracoes } from '../../composables/useConfiguracoes'
import EtapasColeta from './EtapasColeta.vue'

// Passo a passo da atualização pelo RUB na página inicial, para quem não é da área de TI:
// três passos desenhados do dia a dia e, à parte, o que se faz uma vez só em cada computador.
// Recolhe numa linha quando o painel já foi atualizado hoje.
const rub = useRubStore()
const auditorias = useAuditoriasStore()

// Número da loja: do primeiro acesso (Configurações); o RUB preenche se estiver vazio.
const numeroLoja = computed(() => String(configuracoes.loja.numero || rub.info.lojaNumero || ''))
const aoDigitarLoja = (e) => { configuracoes.loja.numero = e.target.value.replace(/\D/g, '').slice(0, 5); e.target.value = configuracoes.loja.numero }
const linkRub = computed(() => enderecoRub(numeroLoja.value))

const favorito = computed(() => { try { return montarFavorito(window.location.origin) } catch { return '' } })

const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const ultima = computed(() => rub.info.ultimaColeta || null)
const atualizadoHoje = computed(() => Boolean(ultima.value) && String(new Date(ultima.value).toLocaleDateString('sv-SE')) === hojeISO())
const ativa = computed(() => ['conectado', 'recebendo'].includes(rub.coleta.estado))
const comErro = computed(() => rub.coleta.estado === 'erro')
// Lista do que foi atualizado: a da atualização em andamento ou a da última.
const etapas = computed(() => (rub.coleta.etapas?.length ? rub.coleta.etapas : rub.historico[0]?.etapas) || [])

const aberto = ref(!atualizadoHoje.value)
watch(comErro, v => { if (v) aberto.value = true })

const status = computed(() => {
  if (ativa.value) return { texto: rub.coleta.texto || 'Atualizando pelo RUB…', classe: 'bg-blue-50 text-blue-700', icone: 'fas fa-rotate fa-spin' }
  if (comErro.value) return { texto: rub.coleta.texto || 'A atualização teve um problema.', classe: 'bg-red-50 text-red-700', icone: 'fas fa-triangle-exclamation' }
  if (atualizadoHoje.value) return { texto: `Atualizado hoje às ${new Date(ultima.value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, classe: 'bg-emerald-50 text-emerald-700', icone: 'fas fa-circle-check' }
  if (ultima.value) return { texto: `Última atualização: ${formatarDataHora(ultima.value)}`, classe: 'bg-amber-50 text-amber-800', icone: 'fas fa-clock' }
  return { texto: 'Ainda não atualizado pelo RUB', classe: 'bg-slate-100 text-slate-600', icone: 'fas fa-plug' }
})

const copiado = ref(false)
const copiarFavorito = async () => {
  try {
    await navigator.clipboard.writeText(favorito.value)
    copiado.value = true
    setTimeout(() => { copiado.value = false }, 2500)
  } catch {
    auditorias.addToast('Não deu para copiar. Arraste o botão até a barra de favoritos.', 'warning')
  }
}
const avisarArrastar = () => auditorias.addToast('Arraste este botão até a barra de favoritos. Depois, use-o com o RUB aberto.', 'info')
</script>

<template>
  <section id="atualizar-com-rub" class="ui-card overflow-hidden" aria-labelledby="titulo-atualizar-rub">
    <div class="flex flex-col gap-3 border-b border-slate-100 px-5 py-3.5 md:flex-row md:items-center md:justify-between">
      <div class="flex items-center gap-3">
        <i class="fas fa-rotate text-blue-600" aria-hidden="true"></i>
        <div>
          <h2 id="titulo-atualizar-rub" class="text-lg font-semibold text-slate-900">Atualizar com o RUB</h2>
          <p class="text-xs text-slate-500">3 passos, cerca de 2 minutos. Depois o painel se atualiza sozinho a cada 30 minutos.</p>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold" :class="status.classe"><i :class="status.icone" aria-hidden="true"></i>{{ status.texto }}</span>
        <a v-if="linkRub" :href="linkRub" target="_blank" rel="noopener" class="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
          Abrir o RUB <i class="fas fa-arrow-up-right-from-square text-[0.625rem]" aria-hidden="true"></i>
        </a>
        <button type="button" class="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" :aria-expanded="aberto" @click="aberto = !aberto">
          {{ aberto ? 'Recolher' : 'Como atualizar' }}<i :class="aberto ? 'fas fa-chevron-up' : 'fas fa-chevron-down'" class="text-[0.625rem]" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <!-- O resultado de cada parte só aparece aberto, atualizando ou com erro: no dia a dia, uma linha só. -->
    <div v-if="etapas.length && (aberto || ativa || comErro)" class="border-b border-slate-100 px-5 py-3">
      <p class="mb-1.5 text-xs font-semibold text-slate-500">{{ ativa ? 'Atualizando agora' : 'Última atualização' }}</p>
      <EtapasColeta class="grid gap-x-6 gap-y-1 space-y-0 sm:grid-cols-2 lg:grid-cols-3" :etapas="etapas" />
    </div>

    <div v-if="aberto" class="space-y-4 p-5">
      <!-- Número da loja, só enquanto o RUB ainda não disse qual é -->
      <label v-if="!numeroLoja" class="flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <span>Número da loja (para o botão “Abrir o RUB”):</span>
        <input :value="numeroLoja" inputmode="numeric" maxlength="5" placeholder="270" class="ui-input w-24" @input="aoDigitarLoja" />
        <span v-if="linkRub" class="text-xs text-slate-500">{{ linkRub }}</span>
      </label>

      <ol class="grid gap-3 md:grid-cols-3">
        <li class="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-4">
          <p class="flex items-center gap-2 font-semibold text-slate-900"><span class="inline-flex size-6 items-center justify-center rounded-full bg-blue-100 text-xs text-blue-800">1</span>Abra o RUB e entre</p>
          <svg viewBox="0 0 180 110" class="w-full" role="img" aria-label="Janela do RUB com usuário e senha">
            <rect x="2" y="2" width="176" height="106" rx="8" class="fill-slate-50 stroke-slate-300" />
            <rect x="2" y="2" width="176" height="20" rx="8" class="fill-slate-200" />
            <circle cx="12" cy="12" r="2.5" class="fill-slate-400" /><circle cx="20" cy="12" r="2.5" class="fill-slate-400" />
            <rect x="32" y="7" width="138" height="10" rx="5" class="fill-white stroke-slate-300" stroke-width="0.5" />
            <text x="38" y="15" class="fill-slate-500" font-size="7">l0{{ numeroLoja || '___' }}-rub01/vue</text>
            <text x="90" y="40" text-anchor="middle" class="fill-slate-800" font-size="10" font-weight="600">RUB</text>
            <rect x="50" y="48" width="80" height="12" rx="3" class="fill-white stroke-slate-300" stroke-width="0.5" /><text x="55" y="57" class="fill-slate-400" font-size="7">Usuário</text>
            <rect x="50" y="64" width="80" height="12" rx="3" class="fill-white stroke-slate-300" stroke-width="0.5" /><text x="55" y="73" class="fill-slate-400" font-size="7">Senha</text>
            <rect x="94" y="82" width="36" height="13" rx="3" class="fill-teal-600" /><text x="112" y="91" text-anchor="middle" class="fill-white" font-size="7">Entrar</text>
          </svg>
          <p class="text-sm text-slate-600">Com o seu usuário e senha de sempre.</p>
        </li>
        <li class="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-4">
          <p class="flex items-center gap-2 font-semibold text-slate-900"><span class="inline-flex size-6 items-center justify-center rounded-full bg-blue-100 text-xs text-blue-800">2</span>Clique no botão</p>
          <svg viewBox="0 0 180 110" class="w-full" role="img" aria-label="Barra de favoritos com o botão Atualizar painel em destaque">
            <rect x="2" y="2" width="176" height="106" rx="8" class="fill-slate-50 stroke-slate-300" />
            <rect x="2" y="2" width="176" height="20" rx="8" class="fill-slate-200" />
            <rect x="32" y="7" width="138" height="10" rx="5" class="fill-white stroke-slate-300" stroke-width="0.5" />
            <rect x="2" y="22" width="176" height="20" class="fill-white" />
            <line x1="2" y1="42" x2="178" y2="42" class="stroke-slate-200" stroke-width="0.5" />
            <rect x="8" y="26" width="26" height="12" rx="3" class="fill-slate-200" />
            <rect x="40" y="25" width="76" height="14" rx="4" class="fill-blue-50 stroke-blue-600" stroke-width="1.2" />
            <text x="78" y="35" text-anchor="middle" class="fill-blue-700" font-size="8" font-weight="600">Atualizar painel</text>
            <rect x="122" y="26" width="26" height="12" rx="3" class="fill-slate-200" />
            <path d="M96 37 L96 58 L101 53 L105 62 L108 60.5 L104 52 L111 52 Z" class="fill-slate-900 stroke-white" stroke-width="1" />
            <rect x="18" y="66" width="144" height="7" rx="3" class="fill-slate-200" />
            <rect x="18" y="79" width="110" height="7" rx="3" class="fill-slate-200" />
            <rect x="18" y="92" width="128" height="7" rx="3" class="fill-slate-200" />
          </svg>
          <p class="text-sm text-slate-600">“Atualizar painel”, na barra de cima, com o RUB aberto.</p>
        </li>
        <li class="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-4">
          <p class="flex items-center gap-2 font-semibold text-slate-900"><span class="inline-flex size-6 items-center justify-center rounded-full bg-blue-100 text-xs text-blue-800">3</span>Pronto</p>
          <svg viewBox="0 0 180 110" class="w-full" role="img" aria-label="Painel preenchido com um sinal de concluído">
            <rect x="2" y="2" width="176" height="106" rx="8" class="fill-slate-50 stroke-slate-300" />
            <rect x="2" y="2" width="176" height="20" rx="8" class="fill-slate-200" />
            <rect x="32" y="7" width="138" height="10" rx="5" class="fill-white stroke-slate-300" stroke-width="0.5" />
            <text x="38" y="15" class="fill-slate-500" font-size="7">painel da loja</text>
            <rect x="12" y="30" width="48" height="30" rx="4" class="fill-white stroke-slate-200" stroke-width="0.5" />
            <rect x="66" y="30" width="48" height="30" rx="4" class="fill-white stroke-slate-200" stroke-width="0.5" />
            <rect x="120" y="30" width="48" height="30" rx="4" class="fill-white stroke-slate-200" stroke-width="0.5" />
            <rect x="18" y="38" width="20" height="8" rx="2" class="fill-blue-600" /><rect x="72" y="38" width="28" height="8" rx="2" class="fill-blue-600" /><rect x="126" y="38" width="16" height="8" rx="2" class="fill-blue-600" />
            <rect x="12" y="68" width="156" height="32" rx="4" class="fill-white stroke-slate-200" stroke-width="0.5" />
            <rect x="20" y="76" width="96" height="6" rx="3" class="fill-slate-200" /><rect x="20" y="87" width="70" height="6" rx="3" class="fill-slate-200" />
            <circle cx="148" cy="84" r="12" class="fill-emerald-600" />
            <path d="M142 84 L146.5 88.5 L154 80" fill="none" class="stroke-white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <p class="text-sm text-slate-600">O painel abre e se preenche sozinho. Deixe as duas abas abertas.</p>
        </li>
      </ol>

      <!-- Uma vez só em cada computador -->
      <div class="rounded-xl border border-dashed border-slate-300 p-4">
        <p class="flex items-center gap-2 text-sm font-semibold text-slate-900"><i class="fas fa-star text-amber-500" aria-hidden="true"></i>Primeira vez neste computador? Faça isto uma vez só</p>
        <div class="mt-3 grid gap-4 md:grid-cols-2 md:items-center">
          <div class="flex items-center gap-3">
            <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800">A</span>
            <div class="text-sm text-slate-700">
              <p>Mostre a barra de favoritos</p>
              <p class="mt-1 flex items-center gap-1 text-slate-500">
                <kbd class="rounded-md border border-b-2 border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-800">Ctrl</kbd>+
                <kbd class="rounded-md border border-b-2 border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-800">Shift</kbd>+
                <kbd class="rounded-md border border-b-2 border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-800">B</kbd>
              </p>
            </div>
          </div>
          <div class="flex items-center gap-3">
            <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800">B</span>
            <div class="text-sm text-slate-700">
              <p>Arraste este botão até a barra</p>
              <div class="mt-1.5 flex flex-wrap items-center gap-2">
                <a
                  v-if="favorito"
                  :href="favorito"
                  class="inline-flex cursor-grab items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm active:cursor-grabbing"
                  title="Arraste até a barra de favoritos"
                  @click.prevent="avisarArrastar"
                ><i class="fas fa-grip-vertical text-[0.625rem]" aria-hidden="true"></i>🔄 Atualizar painel</a>
                <i class="fas fa-arrow-up text-slate-400" aria-hidden="true"></i>
                <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="copiarFavorito">{{ copiado ? 'Copiado' : 'Não deu para arrastar? Copiar' }}</button>
              </div>
            </div>
          </div>
        </div>
        <p class="mt-3 text-xs text-slate-500">Se copiou: clique com o botão direito na barra de favoritos, escolha “Adicionar página”, dê o nome <strong>🔄 Atualizar painel</strong> (o símbolo vira o ícone do botão) e cole no campo do endereço.</p>
      </div>

      <p class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span><i class="fas fa-lock mr-1" aria-hidden="true"></i>O painel só lê o RUB. Nada é alterado lá.</span>
        <RouterLink :to="{ path: '/auditorias/analise', query: { aba: 'rub' } }" class="font-semibold text-blue-700 hover:underline">Conferir auditorias com o RUB <i class="fas fa-arrow-right text-[0.625rem]" aria-hidden="true"></i></RouterLink>
      </p>
    </div>
  </section>
</template>

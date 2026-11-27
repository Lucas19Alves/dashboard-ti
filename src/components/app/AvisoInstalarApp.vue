<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useInstalarApp } from '../../composables/useInstalarApp'
import { useAuditoriasStore } from '../../stores/auditoriasStore'

// No celular, propõe instalar o sistema como aplicativo quando ainda não está instalado.
// Android/Chrome: o navegador avisa que dá para instalar e o botão abre a instalação.
// iPhone/iPad: não há instalação automática, então o aviso explica o caminho pelo Compartilhar.
// "Agora não" esconde por alguns dias neste navegador.
const { podeInstalar, instalado, instalar } = useInstalarApp()
const store = useAuditoriasStore()

const CHAVE = 'dashboard_ti_instalar_app_dispensado'
const DIAS_DISPENSADO = 7
const lerDispensado = () => {
  try { return Number(localStorage.getItem(CHAVE)) || 0 } catch { return 0 }
}
const dispensadoAte = ref(lerDispensado())

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const ehIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const ehCelular = ehIOS || /Android|Mobi/i.test(ua)

// Espera um pouco depois de abrir, para não aparecer junto com o carregamento da página.
const pronto = ref(false)
let espera = null
onMounted(() => { espera = setTimeout(() => { pronto.value = true }, 2500) })
onBeforeUnmount(() => clearTimeout(espera))

const visivel = computed(() => pronto.value && ehCelular && !instalado.value && dispensadoAte.value < Date.now() && (podeInstalar.value || ehIOS))

const dispensar = () => {
  dispensadoAte.value = Date.now() + DIAS_DISPENSADO * 86400000
  try { localStorage.setItem(CHAVE, String(dispensadoAte.value)) } catch {}
}
const instalarAgora = async () => {
  if (await instalar()) store.addToast('Aplicativo instalado. Abra pelo ícone na tela inicial.', 'success')
  else dispensar()
}
</script>

<template>
  <transition
    enter-active-class="transition duration-300 ease-out" enter-from-class="-translate-y-4 opacity-0"
    leave-active-class="transition duration-200 ease-in" leave-to-class="-translate-y-4 opacity-0"
  >
    <aside v-if="visivel" class="fixed inset-x-3 top-3 z-[60] mx-auto max-w-md print:hidden" aria-label="Instalar o aplicativo">
      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/15" role="dialog" aria-labelledby="instalar-app-titulo">
        <div class="flex items-start gap-3">
          <img src="/favicon.png" alt="" class="size-11 shrink-0 rounded-xl">
          <div class="min-w-0 flex-1">
            <p id="instalar-app-titulo" class="text-sm font-bold text-slate-900">Instale o Dashboard Loja</p>
            <p class="mt-0.5 text-xs leading-snug text-slate-600">Abre direto pelo ícone na tela inicial, em tela cheia e funciona mesmo sem internet.</p>
          </div>
          <button type="button" class="-mr-1.5 -mt-1.5 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Fechar" @click="dispensar">
            <i class="fas fa-xmark"></i>
          </button>
        </div>

        <!-- iPhone/iPad: passo a passo pelo Compartilhar -->
        <ol v-if="ehIOS && !podeInstalar" class="mt-3 space-y-1.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
          <li class="flex items-center gap-2"><span class="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-700 text-[0.625rem] font-bold text-white">1</span>Toque em <b class="font-semibold">Compartilhar</b> <i class="fas fa-arrow-up-from-bracket text-blue-600"></i> na barra do navegador</li>
          <li class="flex items-center gap-2"><span class="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-700 text-[0.625rem] font-bold text-white">2</span>Escolha <b class="font-semibold">Adicionar à Tela de Início</b> <i class="far fa-square-plus text-blue-600"></i></li>
        </ol>

        <div class="mt-3 flex justify-end gap-2">
          <button type="button" class="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100" @click="dispensar">Agora não</button>
          <button v-if="podeInstalar" type="button" class="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800" @click="instalarAgora">
            <i class="fas fa-download text-xs"></i>Instalar
          </button>
          <button v-else type="button" class="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800" @click="dispensar">Entendi</button>
        </div>
      </div>
    </aside>
  </transition>
</template>

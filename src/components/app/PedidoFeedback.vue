<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { configuracoes } from '../../composables/useConfiguracoes'
import { ROTULOS_UTILIDADE, corpoDoFeedback, enderecoDoEnvio, podeMostrarFeedback, temResposta } from '../../utils/feedback'

// Pedido de feedback: card pequeno embaixo, no centro, que aparece às vezes (regras em utils/feedback.js)
// e some sozinho se ninguém mexer. Nome, nota de utilidade e comentário, tudo opcional; vai por e-mail.
// Abrir com ?feedback na URL mostra o card na hora (para testar).
const store = useAuditoriasStore()
const route = useRoute()
const endereco = enderecoDoEnvio(import.meta.env.VITE_FEEDBACK_DESTINO)

const CHAVE = 'dashboard_ti_feedback'
const ESPERA_MS = 90000 // tempo de uso antes de aparecer
const SOME_MS = 20000 // sem interação, some depois disso
const lerEstado = () => {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || {} } catch { return {} }
}
const salvarEstado = (mudanca) => {
  const estado = { ...lerEstado(), ...mudanca }
  try { localStorage.setItem(CHAVE, JSON.stringify(estado)) } catch {}
}

const visivel = ref(false)
const aberto = ref(false) // mostra nome e comentário
const mexeu = ref(false) // depois de qualquer interação não some mais sozinho
const pausado = ref(false)
const enviando = ref(false)
const nome = ref('')
const utilidade = ref(null)
const comentario = ref('')
const podeEnviar = computed(() => !enviando.value && temResposta({ nome: nome.value, utilidade: utilidade.value, comentario: comentario.value }))

// Contagem para sumir sozinho (pausa com o mouse em cima ou o foco dentro do card).
const restante = ref(SOME_MS)
let espera = null
let relogio = null
const pararRelogio = () => { clearInterval(relogio); relogio = null }
const iniciarRelogio = () => {
  pararRelogio()
  relogio = setInterval(() => {
    if (mexeu.value || pausado.value) return
    restante.value -= 250
    if (restante.value <= 0) fechar()
  }, 250)
}

const mostrar = () => {
  visivel.value = true
  restante.value = SOME_MS
  salvarEstado({ ultimaVez: Date.now() })
  iniciarRelogio()
}

onMounted(() => {
  if (!endereco) return
  if (!lerEstado().primeiroUso) salvarEstado({ primeiroUso: Date.now() })
  const forcar = 'feedback' in (route.query || {}) || new URLSearchParams(location.search).has('feedback')
  espera = setTimeout(() => {
    if (forcar || podeMostrarFeedback({ estado: lerEstado() })) mostrar()
  }, forcar ? 1500 : ESPERA_MS)
})
onBeforeUnmount(() => { clearTimeout(espera); pararRelogio() })

function fechar() {
  visivel.value = false
  pararRelogio()
}

const escolher = (n) => {
  utilidade.value = utilidade.value === n ? null : n
  mexeu.value = true
  aberto.value = true
}

const enviar = async () => {
  if (!podeEnviar.value) return
  enviando.value = true
  try {
    const resposta = await fetch(endereco, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(corpoDoFeedback({ nome: nome.value, utilidade: utilidade.value, comentario: comentario.value, pagina: route.path, loja: configuracoes.loja?.numero ? String(configuracoes.loja.numero) : '' }))
    })
    const dados = await resposta.json().catch(() => ({}))
    if (!resposta.ok || String(dados.success) === 'false') throw new Error(dados.message || `HTTP ${resposta.status}`)
    salvarEstado({ respondidoEm: Date.now() })
    store.addToast('Obrigado pelo feedback!', 'success')
    fechar()
  } catch {
    store.addToast('Não foi possível enviar o feedback agora. Tente de novo mais tarde.', 'error')
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <transition
    enter-active-class="transition duration-300 ease-out" enter-from-class="translate-y-4 opacity-0"
    leave-active-class="transition duration-200 ease-in" leave-to-class="translate-y-4 opacity-0"
  >
    <aside
      v-if="visivel"
      class="fixed inset-x-3 bottom-3 z-[55] mx-auto max-w-sm print:hidden sm:bottom-5"
      aria-label="Feedback sobre o sistema"
      @mouseenter="pausado = true" @mouseleave="pausado = false" @focusin="pausado = true" @focusout="pausado = false"
    >
      <form class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/15" @submit.prevent="enviar">
        <div class="px-4 pb-3 pt-3">
          <div class="flex items-center gap-2">
            <p id="feedback-titulo" class="flex-1 text-sm font-semibold text-slate-800">O sistema está sendo útil para você?</p>
            <button type="button" class="-mr-1.5 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Fechar" @click="fechar">
              <i class="fas fa-xmark"></i>
            </button>
          </div>

          <div class="mt-2 flex items-center gap-1.5" role="radiogroup" aria-labelledby="feedback-titulo">
            <button
              v-for="n in 5" :key="n" type="button" role="radio" :aria-checked="utilidade === n" :title="ROTULOS_UTILIDADE[n]"
              class="h-9 flex-1 rounded-lg border text-sm font-semibold transition"
              :class="utilidade === n ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-200 text-slate-600 hover:border-blue-300 hover:bg-blue-50'"
              @click="escolher(n)"
            >
              {{ n }}
            </button>
          </div>
          <div class="mt-1 flex justify-between text-[0.6875rem] text-slate-400">
            <span>Nada útil</span><span>Muito útil</span>
          </div>

          <div v-if="aberto" class="mt-3 space-y-2">
            <input v-model="nome" type="text" maxlength="80" placeholder="Seu nome (opcional)" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none" @input="mexeu = true">
            <textarea v-model="comentario" rows="3" maxlength="1500" placeholder="Comentário (opcional)" class="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none" @input="mexeu = true"></textarea>
            <div class="flex justify-end gap-2">
              <button type="button" class="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100" @click="fechar">Agora não</button>
              <button type="submit" :disabled="!podeEnviar" class="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                <i class="fas text-xs" :class="enviando ? 'fa-spinner fa-spin' : 'fa-paper-plane'"></i>Enviar
              </button>
            </div>
          </div>
          <button v-else type="button" class="mt-2 text-xs font-semibold text-blue-700 hover:underline" @click="aberto = true; mexeu = true">
            Deixar um comentário
          </button>
        </div>
        <div v-if="!mexeu" class="h-0.5 bg-slate-100" aria-hidden="true">
          <div class="h-full bg-blue-600/60 transition-[width] duration-200 ease-linear" :style="{ width: `${(restante / SOME_MS) * 100}%` }"></div>
        </div>
      </form>
    </aside>
  </transition>
</template>

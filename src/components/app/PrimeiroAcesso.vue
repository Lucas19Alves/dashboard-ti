<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { configuracoes } from '../../composables/useConfiguracoes'
import { useAparencia } from '../../composables/useAparencia'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { useVencimentosStore } from '../../stores/vencimentosStore'
import { useNaoVinculadosStore } from '../../stores/naoVinculadosStore'
import { useEstoqueTotalStore } from '../../stores/estoqueTotalStore'
import { useRubStore } from '../../stores/rubStore'
import { importarBackupJson } from '../../utils/backup/backup'
import { enderecoRub, montarFavorito } from '../../rub/protocolo'
import { escolherPasta, estadoPasta, permitirPasta } from '../../utils/backup/backupPasta'

// Primeiro acesso: loja, tema, backup e atualização pelo RUB, em quatro páginas que não dá para fechar.
// Só aparece num navegador sem nenhum dado e ainda não configurado; quem já tem dados não vê.
const auditorias = useAuditoriasStore()
const vencimentos = useVencimentosStore()
const naoVinculados = useNaoVinculadosStore()
const estoque = useEstoqueTotalStore()
const rub = useRubStore()
const { estado: aparencia } = useAparencia()

const temDados = computed(() => Boolean(auditorias.auditorias?.length || vencimentos.itens?.length || naoVinculados.itens?.length || estoque.itens?.length || rub.temDados))
const visivel = ref(!configuracoes.loja.configurado && !temDados.value)

const PASSOS = [
  { id: 'loja', titulo: 'Sua loja', icone: 'fas fa-store' },
  { id: 'tema', titulo: 'Aparência', icone: 'fas fa-circle-half-stroke' },
  { id: 'backup', titulo: 'Backup automático', icone: 'fas fa-floppy-disk' },
  { id: 'rub', titulo: 'Atualização pelo RUB', icone: 'fas fa-rotate' }
]
const PASSO_BACKUP = 2
const passo = ref(0)
const painel = ref(null)
watch(passo, async () => { await nextTick(); painel.value?.querySelector('[data-foco]')?.focus() })

// ---------- 1. Loja ----------
const numero = ref(String(configuracoes.loja.numero || ''))
const numeroValido = computed(() => /^\d{1,5}$/.test(numero.value))
const aoDigitar = (e) => { numero.value = e.target.value.replace(/\D/g, '').slice(0, 5); e.target.value = numero.value }
const linkRub = computed(() => enderecoRub(numero.value))

const entrada = ref(null)
const importando = ref(false)
const importarBackup = async (e) => {
  const arquivo = e.target.files?.[0]
  if (!arquivo) return
  importando.value = true
  try {
    await importarBackupJson(arquivo)
    await Promise.all([auditorias.carregarAuditoriasPersistidas(), vencimentos.carregarVencimentosPersistidos(), naoVinculados.carregar(), estoque.carregar()])
    if (!numero.value && configuracoes.loja.numero) numero.value = String(configuracoes.loja.numero)
    auditorias.addToast('Backup importado. Agora termine a configuração.', 'success')
  } catch (err) {
    auditorias.addToast('Erro ao importar o backup: ' + (err?.message || 'desconhecido'), 'error')
  } finally {
    importando.value = false
    e.target.value = ''
  }
}

// ---------- 2. Tema ----------
const tema = ref(aparencia.tema === 'claro' || aparencia.tema === 'escuro' ? aparencia.tema : '')
const escolherTema = (valor) => { tema.value = valor; aparencia.tema = valor }

// ---------- 3. Backup ----------
// Os dados ficam só neste navegador: sem backup, limpar o navegador ou trocar de computador apaga tudo.
// Avança com a pasta escolhida e liberada, ou quando o navegador não permite pasta ou o computador
// bloqueia (aí vale o Exportar); o modal não fecha, então não pode prender ninguém.
const backupManual = ref(false)
const backupPronto = computed(() => !estadoPasta.suportado || backupManual.value || (estadoPasta.configurada && estadoPasta.permissao === 'granted'))

// ---------- 4. RUB ----------
const favorito = computed(() => { try { return montarFavorito(window.location.origin) } catch { return '' } })
const botaoNaBarra = ref(false)
const copiado = ref(false)
const copiar = async () => {
  try { await navigator.clipboard.writeText(favorito.value); copiado.value = true; setTimeout(() => { copiado.value = false }, 2500) } catch { auditorias.addToast('Não deu para copiar. Arraste o botão até a barra de favoritos.', 'warning') }
}
const avisarArrastar = () => auditorias.addToast('Arraste este botão até a barra de favoritos (não precisa clicar nele aqui).', 'info')

// ---------- Navegação ----------
const podeAvancar = computed(() => (passo.value === 0 ? numeroValido.value : passo.value === 1 ? Boolean(tema.value) : passo.value === PASSO_BACKUP ? backupPronto.value : botaoNaBarra.value))
const avancar = () => {
  if (!podeAvancar.value) return
  if (passo.value === 0) configuracoes.loja.numero = numero.value
  if (passo.value < PASSOS.length - 1) { passo.value++; return }
  configuracoes.loja.configurado = true
  visivel.value = false
  auditorias.addToast('Tudo pronto. Abra o RUB, entre e clique em “Atualizar painel” na barra de favoritos.', 'success')
}
const voltar = () => { if (passo.value > 0) passo.value-- }
</script>

<template>
  <Teleport to="body">
    <div v-if="visivel" class="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="primeiro-acesso-titulo">
      <section ref="painel" class="ui-pop-in flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <!-- Passos -->
        <header class="border-b border-slate-100 px-6 pb-4 pt-5">
          <p class="text-xs font-semibold uppercase tracking-wide text-blue-700">Primeiro acesso · passo {{ passo + 1 }} de {{ PASSOS.length }}</p>
          <h2 id="primeiro-acesso-titulo" class="mt-1 text-xl font-semibold text-slate-900">{{ PASSOS[passo].titulo }}</h2>
          <ol class="mt-4 grid grid-cols-4 gap-2" aria-label="Passos">
            <li v-for="(p, i) in PASSOS" :key="p.id" class="flex items-center gap-2 text-xs" :class="i <= passo ? 'text-blue-800' : 'text-slate-400'">
              <span class="h-1.5 flex-1 rounded-full" :class="i < passo ? 'bg-blue-600' : i === passo ? 'bg-blue-400' : 'bg-slate-200'" aria-hidden="true"></span>
              <span class="sr-only">{{ p.titulo }}{{ i < passo ? ' (feito)' : i === passo ? ' (atual)' : '' }}</span>
            </li>
          </ol>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <!-- 1. Loja -->
          <div v-if="passo === 0" class="space-y-5">
            <p class="text-sm text-slate-600">Boas-vindas ao painel da loja. Para começar, informe o número da sua loja. Ele é usado para abrir o RUB certo e para conferir que os dados que chegam são da sua loja.</p>
            <label class="block">
              <span class="mb-1.5 block text-sm font-semibold text-slate-800">Número da loja</span>
              <input data-foco :value="numero" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="Ex.: 270" class="ui-input w-40 text-lg font-semibold tracking-wide" @input="aoDigitar" @keydown.enter="avancar">
            </label>
            <p v-if="linkRub" class="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600"><i class="fas fa-link text-slate-400" aria-hidden="true"></i>RUB da loja: <strong class="text-slate-900">{{ linkRub }}</strong></p>
            <div class="rounded-xl border border-slate-200 p-4 text-sm">
              <p class="font-semibold text-slate-800">Já usa o painel em outro computador?</p>
              <p class="mt-0.5 text-slate-600">Importe o backup para trazer auditorias, validades e planos.</p>
              <button type="button" class="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" :disabled="importando" @click="entrada?.click()">
                <i :class="importando ? 'fas fa-spinner fa-spin' : 'fas fa-file-import'" aria-hidden="true"></i>Importar backup
              </button>
              <input ref="entrada" type="file" accept=".json,.gz,.json.gz,application/json,application/gzip" class="hidden" @change="importarBackup">
            </div>
          </div>

          <!-- 2. Tema -->
          <div v-else-if="passo === 1" class="space-y-4">
            <p class="text-sm text-slate-600">Escolha como o painel aparece. Dá para trocar depois em Configurações.</p>
            <div class="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Tema">
              <button
                v-for="opcao in [{ v: 'claro', r: 'Claro', d: 'Fundo branco, bom para lugares iluminados.' }, { v: 'escuro', r: 'Escuro', d: 'Fundo escuro, cansa menos a vista.' }]"
                :key="opcao.v"
                type="button"
                role="radio"
                :aria-checked="tema === opcao.v"
                :data-foco="opcao.v === 'claro' ? '' : undefined"
                class="rounded-xl border-2 p-3 text-left transition"
                :class="tema === opcao.v ? 'border-blue-600 ring-2 ring-blue-200' : 'border-slate-200 hover:border-slate-300'"
                @click="escolherTema(opcao.v)"
              >
                <svg viewBox="0 0 200 110" class="w-full rounded-lg" aria-hidden="true">
                  <rect width="200" height="110" rx="8" :fill="opcao.v === 'claro' ? '#f4f6fa' : '#0b1325'" />
                  <rect width="200" height="18" rx="8" :fill="opcao.v === 'claro' ? '#1d4ed8' : '#0f1d3d'" />
                  <rect x="10" y="28" width="56" height="34" rx="5" :fill="opcao.v === 'claro' ? '#ffffff' : '#16213a'" />
                  <rect x="72" y="28" width="56" height="34" rx="5" :fill="opcao.v === 'claro' ? '#ffffff' : '#16213a'" />
                  <rect x="134" y="28" width="56" height="34" rx="5" :fill="opcao.v === 'claro' ? '#ffffff' : '#16213a'" />
                  <rect x="18" y="38" width="24" height="7" rx="2" fill="#3b82f6" /><rect x="80" y="38" width="32" height="7" rx="2" fill="#3b82f6" /><rect x="142" y="38" width="20" height="7" rx="2" fill="#3b82f6" />
                  <rect x="10" y="70" width="180" height="30" rx="5" :fill="opcao.v === 'claro' ? '#ffffff' : '#16213a'" />
                  <rect x="18" y="78" width="110" height="5" rx="2" :fill="opcao.v === 'claro' ? '#e2e7ef' : '#2a3654'" /><rect x="18" y="88" width="80" height="5" rx="2" :fill="opcao.v === 'claro' ? '#e2e7ef' : '#2a3654'" />
                </svg>
                <span class="mt-2 flex items-center justify-between">
                  <span class="font-semibold text-slate-900">{{ opcao.r }}</span>
                  <i v-if="tema === opcao.v" class="fas fa-circle-check text-blue-600" aria-hidden="true"></i>
                </span>
                <span class="block text-xs text-slate-500">{{ opcao.d }}</span>
              </button>
            </div>
          </div>

          <!-- 3. Backup -->
          <div v-else-if="passo === PASSO_BACKUP" class="space-y-4">
            <div class="flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <i class="fas fa-triangle-exclamation mt-0.5 shrink-0" aria-hidden="true"></i>
              <p>Os dados do painel ficam <strong>só neste navegador</strong>. Se o histórico do navegador for limpo ou o computador for trocado, tudo se perde. O backup automático guarda uma cópia numa pasta sua.</p>
            </div>

            <template v-if="estadoPasta.suportado">
              <ol class="space-y-3">
                <li class="flex gap-3 rounded-xl border border-slate-200 p-3">
                  <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800">1</span>
                  <div class="text-sm text-slate-700">
                    <p class="font-semibold text-slate-900">Escolha uma pasta segura</p>
                    <p class="mt-0.5">Use uma pasta do <strong>OneDrive</strong> ou da <strong>rede da loja</strong>, que não some se o computador der problema. Evite “Downloads” e a Área de Trabalho.</p>
                    <button v-if="!estadoPasta.configurada" type="button" class="mt-2 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700" @click="escolherPasta"><i class="fas fa-folder-plus" aria-hidden="true"></i>Escolher pasta</button>
                    <p v-else class="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <span class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800"><i class="fas fa-folder-open" aria-hidden="true"></i>{{ estadoPasta.nome }}</span>
                      <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="escolherPasta">Trocar pasta</button>
                    </p>
                  </div>
                </li>
                <li class="flex gap-3 rounded-xl border border-slate-200 p-3">
                  <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800">2</span>
                  <div class="text-sm text-slate-700">
                    <p class="font-semibold text-slate-900">Permita o acesso</p>
                    <p class="mt-0.5">O navegador pergunta se o site pode editar os arquivos da pasta: clique em <strong>Editar arquivos</strong> (ou <strong>Permitir</strong>).</p>
                    <button v-if="estadoPasta.configurada && estadoPasta.permissao !== 'granted'" type="button" class="mt-2 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700" @click="permitirPasta"><i class="fas fa-unlock" aria-hidden="true"></i>Permitir acesso</button>
                  </div>
                </li>
                <li class="flex gap-3 rounded-xl border border-slate-200 p-3">
                  <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800">3</span>
                  <div class="text-sm text-slate-700">
                    <p class="font-semibold text-slate-900">Depois, é sozinho</p>
                    <p class="mt-0.5">O painel grava o arquivo <strong>dashboard-loja-backup.json.gz</strong> a cada mudança grande e uma vez por dia, sempre substituindo o anterior. Quando o navegador for reaberto, pode aparecer o aviso para <strong>permitir o acesso</strong> de novo: é só clicar.</p>
                    <p class="mt-1 text-xs text-slate-500">Para recuperar num outro computador: no primeiro passo, “Importar backup” e escolha esse arquivo.</p>
                  </div>
                </li>
              </ol>
              <p v-if="estadoPasta.configurada && estadoPasta.permissao === 'granted'" class="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800"><i class="fas fa-circle-check" aria-hidden="true"></i>Backup automático ativo. A primeira cópia já foi gravada.</p>
              <p v-if="estadoPasta.erro" class="text-sm text-red-700">{{ estadoPasta.erro }}</p>
              <label v-if="!(estadoPasta.configurada && estadoPasta.permissao === 'granted')" class="flex items-start gap-2 text-xs text-slate-500">
                <input v-model="backupManual" type="checkbox" class="mt-0.5 size-3.5 accent-blue-600">
                <span>Não consigo escolher uma pasta neste computador. Vou fazer o backup à mão pelo botão <strong>Exportar</strong>, em Configurações › Backup e dados.</span>
              </label>
            </template>

            <div v-else class="rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
              <p class="font-semibold text-slate-900">Este navegador não grava backup em pasta</p>
              <p class="mt-0.5">O backup automático funciona no <strong>Chrome</strong> ou no <strong>Edge</strong> do computador. Aqui, faça o backup à mão: em Configurações (engrenagem) › Backup e dados, clique em <strong>Exportar</strong> e guarde o arquivo no OneDrive ou na rede da loja.</p>
            </div>
          </div>

          <!-- 4. RUB -->
          <div v-else class="space-y-4">
            <p class="text-sm text-slate-600">O painel se preenche sozinho com os dados do RUB. Para isso, coloque um botão na barra de favoritos do navegador. Faça uma vez só neste computador.</p>
            <ol class="space-y-3">
              <li class="flex gap-3 rounded-xl border border-slate-200 p-3">
                <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800">1</span>
                <div class="text-sm text-slate-700">
                  <p class="font-semibold text-slate-900">Mostre a barra de favoritos</p>
                  <p class="mt-1 flex flex-wrap items-center gap-1">Aperte
                    <kbd class="rounded-md border border-b-2 border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-800">Ctrl</kbd>+
                    <kbd class="rounded-md border border-b-2 border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-800">Shift</kbd>+
                    <kbd class="rounded-md border border-b-2 border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-800">B</kbd>
                    até aparecer a barra logo abaixo do endereço.</p>
                </div>
              </li>
              <li class="flex gap-3 rounded-xl border border-slate-200 p-3">
                <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800">2</span>
                <div class="text-sm text-slate-700">
                  <p class="font-semibold text-slate-900">Arraste este botão até a barra</p>
                  <div class="mt-2 flex flex-wrap items-center gap-3">
                    <a v-if="favorito" data-foco :href="favorito" class="inline-flex cursor-grab items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm active:cursor-grabbing" title="Arraste até a barra de favoritos" @click.prevent="avisarArrastar"><i class="fas fa-grip-vertical text-xs" aria-hidden="true"></i>🔄 Atualizar painel</a>
                    <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="copiar">{{ copiado ? 'Copiado' : 'Não deu para arrastar? Copiar' }}</button>
                  </div>
                  <p class="mt-2 text-xs text-slate-500">Se copiou: clique com o botão direito na barra de favoritos, escolha “Adicionar página”, dê o nome <strong>🔄 Atualizar painel</strong> (o símbolo vira o ícone do botão) e cole no campo do endereço.</p>
                </div>
              </li>
              <li class="flex gap-3 rounded-xl border border-slate-200 p-3">
                <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800">3</span>
                <div class="text-sm text-slate-700">
                  <p class="font-semibold text-slate-900">Todo dia</p>
                  <p class="mt-0.5">Abra o RUB, entre e clique em <strong>Atualizar painel</strong>. O painel abre e se atualiza sozinho a cada 30 minutos.</p>
                  <a v-if="linkRub" :href="linkRub" target="_blank" rel="noopener" class="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline">Abrir o RUB agora <i class="fas fa-arrow-up-right-from-square text-[0.625rem]" aria-hidden="true"></i></a>
                </div>
              </li>
            </ol>
            <label class="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-900">
              <input v-model="botaoNaBarra" type="checkbox" class="mt-0.5 size-4 accent-blue-600">
              <span>Coloquei o botão <strong>Atualizar painel</strong> na barra de favoritos.</span>
            </label>
            <p class="text-xs text-slate-500"><i class="fas fa-lock mr-1" aria-hidden="true"></i>O painel só lê o RUB. Nada é alterado lá, e os dados ficam neste computador.</p>
          </div>
        </div>

        <footer class="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3">
          <button v-if="passo > 0" type="button" class="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100" @click="voltar"><i class="fas fa-arrow-left mr-1.5 text-xs" aria-hidden="true"></i>Voltar</button>
          <span v-else></span>
          <button type="button" class="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50" :disabled="!podeAvancar" @click="avancar">
            {{ passo === PASSOS.length - 1 ? 'Concluir' : 'Próximo' }}<i :class="passo === PASSOS.length - 1 ? 'fas fa-check' : 'fas fa-arrow-right'" class="text-xs" aria-hidden="true"></i>
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

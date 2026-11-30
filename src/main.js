import { createApp } from 'vue'
import { createPinia } from 'pinia'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-sans/700.css'
import './style.css'
import App from './App.vue'
import { iniciarBackupAutomatico } from './utils/backup/backupPasta'
import router from './router/index.js'
import '@fortawesome/fontawesome-free/css/all.css'
import { useAuditoriasStore } from './stores/auditoriasStore'
import { useVencimentosStore } from './stores/vencimentosStore'
import { useNaoVinculadosStore } from './stores/naoVinculadosStore'
import { useEstoqueTotalStore } from './stores/estoqueTotalStore'
import { useRubStore } from './stores/rubStore'
import { useAcompanhamentoStore } from './stores/acompanhamentoStore'
import { protegerMigracao } from './db/protecaoMigracao'

// Uma aba aberta antes do deploy pode pedir um chunk cujo nome ja nao existe.
window.addEventListener('vite:preloadError', event => {
  const chave = 'dashboard-loja-ultima-recarga-chunk'
  const ultimaRecarga = Number(sessionStorage.getItem(chave) || 0)
  if (Date.now() - ultimaRecarga < 30_000) return

  event.preventDefault()
  sessionStorage.setItem(chave, String(Date.now()))
  window.location.reload()
})

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

const auditoriasStore = useAuditoriasStore(pinia)
const vencimentosStore = useVencimentosStore(pinia)

// Antes de abrir o banco: se esta versão do sistema muda o banco, guarda uma cópia de segurança dele como está.
const protecao = protegerMigracao().catch(e => console.error('Erro na cópia de segurança antes da atualização do banco', e))

// Dados fictícios só no ambiente local: abra com ?demo (apaga os dados deste navegador).
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has('demo')
  ? protecao.then(() => import('./dev/demo.js')).then(m => m.carregarDemo(pinia)).then(() => history.replaceState(null, '', location.pathname)).catch(e => console.error('Erro ao gerar dados de demonstração', e))
  : protecao

demo.then(() => Promise.all([
  auditoriasStore.carregarAuditoriasPersistidas(),
  vencimentosStore.carregarVencimentosPersistidos(),
  useNaoVinculadosStore(pinia).carregar().catch(e => console.error('Erro ao carregar não vinculados', e)),
  useEstoqueTotalStore(pinia).carregar().catch(e => console.error('Erro ao carregar o estoque total', e)),
  useRubStore(pinia).carregar().catch(e => console.error('Erro ao carregar os dados do RUB', e)),
  useAcompanhamentoStore(pinia).carregar().catch(e => console.error('Erro ao carregar o acompanhamento', e))
])).finally(() => {
  app.mount('#app')
  iniciarBackupAutomatico()
  // Aberto pelo botão de atalho "Atualizar painel" (aba do RUB): passa a receber os dados do RUB.
  // Só no `npm run dev`: com ?rubteste o painel também aceita estar num quadro dentro da página do RUB
  // (para testar o fluxo inteiro num navegador que abre janelas novas na mesma aba).
  const embutidoTeste = import.meta.env.DEV && window.parent !== window && new URLSearchParams(location.search).has('rubteste')
  if (window.opener || embutidoTeste) import('./rub/receptor.js').then(m => m.iniciarReceptorRub({ pinia, router, janela: embutidoTeste ? window.parent : null })).catch(e => console.error('Erro ao iniciar a atualização pelo RUB', e))
})

// Outra aba do painel recebeu dados do RUB: recarrega o que está na memória desta aba.
if (typeof BroadcastChannel !== 'undefined') {
  new BroadcastChannel('painel-dados').onmessage = ({ data }) => {
    if (data?.tipo !== 'rub-atualizado') return
    Promise.all([
      auditoriasStore.carregarAuditoriasPersistidas(),
      vencimentosStore.carregarVencimentosPersistidos(),
      useNaoVinculadosStore(pinia).carregar(),
      useEstoqueTotalStore(pinia).carregar(),
      useRubStore(pinia).carregar(),
      useAcompanhamentoStore(pinia).carregar()
    ]).catch(e => console.error('Erro ao recarregar os dados atualizados pelo RUB', e))
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`/sw.js?v=${__VERSAO_BUILD__}`).catch(error => {
      console.warn('Não foi possível ativar o modo offline.', error)
    })
  })
}

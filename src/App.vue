<script setup>
import Navbar from './components/app/Navbar.vue'
import CarregandoItens from './components/app/CarregandoItens.vue'
import Toast from './components/app/Toast.vue'
import CommandPalette from './components/app/CommandPalette.vue'
import AvisoBackup from './components/app/AvisoBackup.vue'
import PrimeiroAcesso from './components/app/PrimeiroAcesso.vue'
import ModalConferenciaPlanilha from './components/auditoria/ModalConferenciaPlanilha.vue'
import ModalRelatorio from './components/app/ModalRelatorio.vue'
import ModalTutorial from './components/app/ModalTutorial.vue'
import AvisoInstalarApp from './components/app/AvisoInstalarApp.vue'
import PedidoFeedback from './components/app/PedidoFeedback.vue'
import RubAndamento from './components/rub/RubAndamento.vue'
// A tela abre com o resumo das auditorias; os itens chegam logo depois, em segundo plano (CarregandoItens).

</script>

<template>
  <div class="min-h-screen text-slate-800">
    <a href="#conteudo" class="sr-only z-[80] rounded-lg bg-white px-4 py-2 font-semibold text-blue-700 shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
      Pular para o conteúdo
    </a>
    <Navbar />
    <CarregandoItens />
    <CommandPalette />
    <AvisoBackup />
    <PrimeiroAcesso />
    <ModalConferenciaPlanilha />
    <ModalRelatorio />
    <ModalTutorial />
    <AvisoInstalarApp />
    <PedidoFeedback />
    <RubAndamento />
    <Toast />
    <main id="conteudo">
      <router-view v-slot="{ Component, route }">
        <transition name="pagina" mode="out-in">
          <component :is="Component" :key="route.path" />
        </transition>
      </router-view>
    </main>
  </div>
</template>

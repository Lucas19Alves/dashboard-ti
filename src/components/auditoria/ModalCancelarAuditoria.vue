<script setup>
import { computed, ref } from 'vue'
import UiModal from '../ui/UiModal.vue'
import UiButton from '../ui/UiButton.vue'
import { useAuditoriasStore } from '../../stores/auditoriasStore'
import { formatarDataBR } from '../../utils/busca'

// Cancelar uma auditoria: ela fica no histórico, marcada como cancelada, e sai de todos os
// resultados (meta, médias, evolução, análises e estoque). Dá para desfazer.
const props = defineProps({ auditoria: { type: Object, required: true } })
const emit = defineEmits(['close', 'cancelada'])
const store = useAuditoriasStore()

// Só estes três motivos (definição da loja); um deles é obrigatório.
const MOTIVOS = ['Problema sistêmico', 'Alinhado com liderança', 'Falta de equipe']
const escolhido = ref('')
const salvando = ref(false)
const motivo = computed(() => escolhido.value)
const titulo = computed(() => `${props.auditoria.tipo} de ${formatarDataBR(String(props.auditoria.data).slice(0, 10))}`)

const confirmar = async () => {
  if (!motivo.value || salvando.value) return
  salvando.value = true
  try {
    await store.cancelarAuditoria(props.auditoria.id, motivo.value)
    emit('cancelada')
    emit('close')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <UiModal title="Cancelar auditoria" :subtitle="titulo" width="max-w-md" @close="emit('close')">
    <div class="space-y-4">
      <div class="flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        <i class="fas fa-ban mt-0.5 shrink-0" aria-hidden="true"></i>
        <p>A auditoria continua no histórico, mas <strong>deixa de contar</strong> na meta, nas médias, na evolução e nas análises. Dá para desfazer depois.</p>
      </div>
      <fieldset>
        <legend class="mb-2 text-sm font-semibold text-slate-800">Motivo do cancelamento</legend>
        <div class="grid gap-2" role="radiogroup" aria-label="Motivo do cancelamento">
          <button
            v-for="m in MOTIVOS"
            :key="m"
            type="button"
            role="radio"
            class="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition"
            :class="escolhido === m ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'"
            :aria-checked="escolhido === m"
            @click="escolhido = m"
          ><i :class="escolhido === m ? 'fas fa-circle-dot text-blue-600' : 'far fa-circle text-slate-400'" aria-hidden="true"></i>{{ m }}</button>
        </div>
      </fieldset>
      <p v-if="!motivo" class="text-xs text-slate-500">Escolha o motivo para confirmar.</p>
    </div>
    <template #footer>
      <UiButton variant="secondary" size="sm" @click="emit('close')">Voltar</UiButton>
      <UiButton variant="danger" size="sm" :disabled="!motivo || salvando" @click="confirmar"><i class="fas fa-ban"></i>Cancelar auditoria</UiButton>
    </template>
  </UiModal>
</template>

import { computed } from 'vue'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useAcompanhamentoStore } from '../stores/acompanhamentoStore'
import { useInteligencia } from './useInteligencia'
import { baixasSemValidade } from '../utils/acompanhamento/acompanhamento'

// Quem resolveu cada problema, para as telas que mostram a sua parte (Vencimentos, Estoque, ficha do
// colaborador). `ocorrencias` vem da inteligência (utils/acompanhamento); `semValidade`: baixas por
// vencimento sem lote vencido no histórico das validades.
export const useAcompanhamento = () => {
  const store = useAcompanhamentoStore()
  const vencimentos = useVencimentosStore()
  const { ocorrencias, ciclos, nomeProduto } = useInteligencia()
  const semValidade = computed(() => baixasSemValidade({ baixas: store.baixas, ciclos: ciclos.value, inicio: vencimentos.fotos[0]?.data || '' }).map(b => ({ ...b, produto: nomeProduto.get(b.codigo) })))
  const doTipo = tipo => computed(() => ocorrencias.value.filter(o => o.tipo === tipo))
  const temRegistrosRub = computed(() => store.tarefas.length > 0 || store.baixas.length > 0 || store.registro.length > 0)
  return { ocorrencias, semValidade, doTipo, temRegistrosRub }
}

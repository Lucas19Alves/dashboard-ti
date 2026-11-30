import { computed } from 'vue'
import { useAcompanhamentoStore } from '../stores/acompanhamentoStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useAnaliseEstoque } from './useAnaliseEstoque'
import { useInteligencia } from './useInteligencia'
import { useProdutos } from './useProdutos'
import { baixasSemValidade, ocorrenciasResolvidas } from '../utils/acompanhamento/acompanhamento'
import { hojeISO, somarDias } from '../utils/data'

// Acompanhamento (tela e Início): cada problema com quando, como e por quem foi resolvido, tirado dos
// registros (utils/acompanhamento). `semValidade`: baixas por vencimento sem lote vencido no histórico.
export const useAcompanhamento = ({ dias = 60 } = {}) => {
  const store = useAcompanhamentoStore()
  const vencimentos = useVencimentosStore()
  const { indice, total } = useAnaliseEstoque()
  const { ciclos } = useInteligencia()
  const produtos = useProdutos()
  const nomes = { get: c => total.value?.get(c)?.produto || indice.value.itens.get(c)?.produto || produtos.produto(c)?.produto || '' }
  const lista = computed(() => ocorrenciasResolvidas({
    ciclos: ciclos.value, indice: indice.value, tarefas: store.tarefas, baixas: store.baixas, registro: store.registro, nomes, desde: somarDias(hojeISO(), -dias)
  }))
  const semValidade = computed(() => baixasSemValidade({ baixas: store.baixas, ciclos: ciclos.value, inicio: vencimentos.fotos[0]?.data || '' }).map(b => ({ ...b, produto: nomes.get(b.codigo) })))
  const temRegistrosRub = computed(() => store.tarefas.length > 0 || store.baixas.length > 0 || store.registro.length > 0)
  return { lista, semValidade, temRegistrosRub }
}

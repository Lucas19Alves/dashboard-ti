import { computed } from 'vue'
import { useRubStore } from '../stores/rubStore'
import { useAnaliseEstoque } from './useAnaliseEstoque'
import { custosDosProdutos } from '../utils/estoque/historicoEstoque'

// Custo unitário de cada produto para os valores estimados (estoque parado, saídas sem venda...).
// Vale o custo do cadastro do RUB (lista "custos" e as listas de produto que trazem CUSTO); sem RUB,
// a estimativa pelas auditorias. `textoOrigem` explica de onde veio, para as notas das telas.
const LISTAS_COM_CUSTO = ['custos', 'rupturaExposicao', 'estoqueNegativo', 'semVenda']

export const useCustos = () => {
  const rub = useRubStore()
  const { indice } = useAnaliseEstoque()
  const resultado = computed(() => custosDosProdutos({ indice: indice.value, listasRub: LISTAS_COM_CUSTO.map(n => rub.lista(n)) }))
  return {
    custos: computed(() => resultado.value.custos),
    origem: computed(() => resultado.value.origem),
    textoOrigem: computed(() => (resultado.value.origem === 'rub' ? 'custo do cadastro do RUB' : 'custo estimado pelas auditorias'))
  }
}

import { computed, effectScope, onScopeDispose, ref } from 'vue'
import { useEstoqueTotalStore } from '../stores/estoqueTotalStore'
import { useRubStore } from '../stores/rubStore'
import { foraDaVendaPorProduto, produtoRub } from '../rub/extras'
import { hojeISO } from '../utils/data'
import { unificarProdutos } from '../utils/estoque/produtos'

// Base única de produtos do painel (uma instância para o app inteiro). Junta o estoque total e as
// listas de produtos do RUB e fica, campo a campo, com o dado mais recente (ver utils/estoque/produtos.js).
// O saldo fora da venda (trânsito, troca, reserva...) entra como campos extras de cada produto:
// transito, entradaTransito, foraDaVenda, locaisForaDaVenda, entradaLoja, saidaLoja.
// - todos: todos os códigos conhecidos (para consultar qualquer produto);
// - doEstoque: só os códigos do estoque total (a base das listas do Estoque).
const LISTAS_DE_PRODUTO = ['rupturaExposicao', 'estoqueNegativo', 'semVenda']

let compartilhado = null
export const useProdutos = () => {
  if (!compartilhado) compartilhado = effectScope(true).run(criar)
  return compartilhado
}

const criar = () => {
  const estoqueTotal = useEstoqueTotalStore()
  const rub = useRubStore()
  // "Hoje" muda à meia-noite: os dias sem venda acompanham sem recarregar a página.
  const hoje = ref(hojeISO())
  const relogio = setInterval(() => { if (hojeISO() !== hoje.value) hoje.value = hojeISO() }, 10 * 60 * 1000)
  onScopeDispose(() => clearInterval(relogio))

  const foraDaVenda = computed(() => foraDaVendaPorProduto(rub.lista('foraDaVenda')))
  const fontes = computed(() => [
    { nome: 'estoqueTotal', em: estoqueTotal.info?.importadoEm || '', itens: estoqueTotal.itens },
    ...LISTAS_DE_PRODUTO.filter(n => rub.listas[n]).map(n => ({ nome: n, em: rub.listas[n].em || '', itens: rub.lista(n).map(produtoRub) })),
    ...(rub.listas.foraDaVenda ? [{ nome: 'foraDaVenda', em: rub.listas.foraDaVenda.em || '', itens: [...foraDaVenda.value.values()].map(({ locais, unidade, ...r }) => ({ ...r, locaisForaDaVenda: locais })) }] : [])
  ])
  const todos = computed(() => unificarProdutos(fontes.value, { hoje: hoje.value }))
  const doEstoque = computed(() => {
    if (!estoqueTotal.itens.length) return null
    const m = new Map()
    for (const i of estoqueTotal.itens) { const p = todos.value.get(i.codigo); if (p) m.set(i.codigo, p) }
    return m
  })
  const produto = codigo => todos.value.get(String(codigo ?? '').trim()) || null
  // Linha de uma lista (ex.: produto do RUB) completada com a base: mesmo código, dados mais recentes.
  const completar = linha => ({ ...linha, ...(produto(linha.codigo) || {}) })
  return { hoje, todos, doEstoque, produto, completar, foraDaVenda }
}

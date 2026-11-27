// Quantidade de cada validade. A planilha de validades do RUB traz, em cada linha, o estoque inteiro do
// produto; o detalhe de lotes do RUB diz quanto há de cada validade. Com os lotes conhecidos, cada linha
// passa a ter a quantidade daquela validade em `_estoque` (o estoque inteiro fica em `_estoqueProduto`).
// lotes: Map código → [{ validade (AAAA-MM-DD), quantidade, unidade }]
export const aplicarLotes = (itens, lotes) => {
  if (!lotes?.size) return itens
  return (itens || []).map((item) => {
    const doProduto = lotes.get(String(item._codigo ?? '').trim())
    if (!doProduto || !item._validadeISO) return item
    const daData = doProduto.filter(l => l.validade === item._validadeISO)
    if (!daData.length) return { ...item, _qtdLoteConhecida: false }
    return {
      ...item,
      _estoqueProduto: item._estoque,
      _estoque: daData.reduce((s, l) => s + (Number(l.quantidade) || 0), 0),
      _unidadeLote: daData[0].unidade || '',
      _qtdLoteConhecida: true
    }
  })
}

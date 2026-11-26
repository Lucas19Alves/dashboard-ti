const codigoDoItem = item => (item?.['Código'] ?? item?.Codigo ?? '').toString().trim()
const localDoItem = item => (item?.['Local'] ?? '').toString().trim().toUpperCase()

// Mantém um registro por chave em O(n). Itens sem código são preservados.
// `deveSubstituir(existente, atual)` decide se o atual ocupa a posição do existente.
const deduplicar = (itens, deveSubstituir, chaveDoItem) => {
  const resultado = []
  const indicePorChave = new Map()
  for (const item of itens || []) {
    const codigo = codigoDoItem(item)
    if (!codigo) {
      resultado.push(item)
      continue
    }
    const chave = chaveDoItem(item, codigo)
    const indice = indicePorChave.get(chave)
    if (indice === undefined) {
      indicePorChave.set(chave, resultado.length)
      resultado.push(item)
    } else if (deveSubstituir(resultado[indice], item)) {
      resultado[indice] = item
    }
  }
  return resultado
}

export const deduplicarPorCodigo = (itens, deveSubstituir) => deduplicar(itens, deveSubstituir, (_, codigo) => codigo)

// Como o RUB: um registro por produto em cada local. O mesmo produto em dois locais conta duas vezes
// (o RUB tem uma auditoria por local); só junta linha repetida do mesmo produto no mesmo local.
export const deduplicarPorCodigoELocal = (itens, deveSubstituir) => deduplicar(itens, deveSubstituir, (item, codigo) => `${codigo}|${localDoItem(item)}`)

// Quantos produtos distintos há na lista (para "produtos pendentes" à parte do total por local).
export const produtosDistintos = itens => new Set((itens || []).map(codigoDoItem).filter(Boolean)).size

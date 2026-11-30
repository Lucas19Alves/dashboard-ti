import { diasEntre, somarDias } from '../data'

// Histórico das validades: uma foto por dia da lista de validades (com a quantidade de cada lote quando
// o RUB trouxe os lotes). Juntando as fotos, cada lote (código + data de validade) vira um "ciclo":
// quando apareceu, com quanto, e como terminou:
// - ativo: ainda na lista e não venceu;
// - saiuAntes: sumiu da lista antes de vencer (vendeu, ou foi baixado/trocado antes);
// - venceu: chegou à data de validade ainda com quantidade; `sobra` é o que havia no dia.
// Vencido que continua na lista depois da data = retirada pendente.
//
// A quantidade é a do lote no RUB quando conhecida (`loteConhecido`); senão, o estoque inteiro do
// produto, que superestima a sobra (o ciclo fica marcado como `estimado`).

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0)

// Foto compacta do dia: { id (= data), data, salvaEm, total, itens: [{ c, v, q, e, k, u, s, st, f, p }] }
// c código · v validade · q quantidade do lote (ou do produto) · e estoque do produto · k lote conhecido (1/0)
// u unidade · s situação · st setor · f fornecedor · p produto. Uma linha por código + validade.
export const fotoDasValidades = (itens, data, salvaEm = new Date().toISOString()) => {
  const porLote = new Map()
  for (const i of itens || []) {
    const c = String(i?._codigo ?? '').trim()
    const v = i?._validadeISO
    if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(v || '')) continue
    const chave = `${c}|${v}`
    const q = num(i._estoque)
    const e = num(i._estoqueProduto ?? i._estoque)
    const atual = porLote.get(chave)
    // A planilha repete a linha por local: vale o maior número (é o mesmo lote).
    if (atual) { atual.q = Math.max(atual.q, q); atual.e = Math.max(atual.e, e); continue }
    porLote.set(chave, { c, v, q, e, k: i._qtdLoteConhecida ? 1 : 0, u: i._unidadeLote || '', s: String(i._situacao || ''), st: i._setor || '', f: i._fornecedor || '', p: i._produto || '' })
  }
  const lista = [...porLote.values()]
  return { id: data, data, salvaEm, total: lista.length, itens: lista }
}

const ordenar = fotos => [...(fotos || [])].filter(f => f?.data && Array.isArray(f.itens)).sort((a, b) => a.data.localeCompare(b.data))

// Ciclo de cada lote nas fotos. `custos`: Map código → custo unitário (para o valor da sobra).
export const ciclosDosLotes = (fotos, { custos = new Map() } = {}) => {
  const ordem = ordenar(fotos)
  if (!ordem.length) return []
  const datas = ordem.map(f => f.data)
  const primeiraFoto = datas[0]
  const ultimaFoto = datas.at(-1)
  const lotes = new Map()
  for (const foto of ordem) {
    for (const i of foto.itens) {
      const chave = `${i.c}|${i.v}`
      let r = lotes.get(chave)
      if (!r) {
        r = { chave, codigo: i.c, validade: i.v, produto: i.p, setor: i.st, fornecedor: i.f, unidade: i.u || '', primeira: foto.data, ultima: foto.data, qtdInicial: num(i.q), qtdMax: 0, qtdNaValidade: null, qtdUltima: 0, loteConhecido: false, serie: [] }
        lotes.set(chave, r)
      }
      const q = num(i.q)
      r.ultima = foto.data
      r.qtdUltima = q
      r.qtdMax = Math.max(r.qtdMax, q)
      if (i.k) r.loteConhecido = true
      if (i.p) r.produto = i.p
      if (i.u) r.unidade = i.u
      if (r.qtdNaValidade === null && foto.data >= r.validade) r.qtdNaValidade = q
      r.serie.push({ data: foto.data, q })
    }
  }
  const ciclos = []
  for (const r of lotes.values()) {
    const presente = r.ultima === ultimaFoto
    const proxima = datas.find(d => d > r.ultima) || null // primeira foto em que já não estava
    let destino
    if (r.validade > ultimaFoto) destino = presente ? 'ativo' : 'saiuAntes'
    else if (r.qtdNaValidade !== null && r.qtdNaValidade > 0) destino = 'venceu'
    else destino = 'saiuAntes'
    const sobra = destino === 'venceu' ? r.qtdNaValidade : 0
    // Sumiu entre uma foto antes da validade e outra depois dela, com dias sem foto no meio: não dá
    // para saber se acabou antes ou se venceu e foi retirado.
    const incerto = destino === 'saiuAntes' && proxima !== null && proxima > r.validade && diasEntre(r.ultima, r.validade) > 1
    const custo = custos.get(r.codigo) || 0
    ciclos.push({
      ...r,
      destino,
      presente,
      saiuEm: presente ? null : proxima,
      sobra,
      valorSobra: custo * sobra,
      custoConhecido: custos.has(r.codigo),
      aproveitado: destino === 'ativo' ? null : Math.max(0, r.qtdMax - sobra),
      retiradaPendente: destino === 'venceu' && presente && ultimaFoto > r.validade,
      diasVencido: destino === 'venceu' && presente ? diasEntre(r.validade, ultimaFoto) : 0,
      desdeOInicio: r.primeira === primeiraFoto, // já estava na primeira foto: começo do lote desconhecido
      estimado: !r.loteConhecido,
      incerto
    })
  }
  return ciclos.sort((a, b) => a.validade.localeCompare(b.validade) || a.codigo.localeCompare(b.codigo))
}

// Segunda-feira da semana da data (AAAA-MM-DD).
export const inicioDaSemana = (iso) => {
  const dia = new Date(`${iso}T00:00:00Z`).getUTCDay() // 0 = domingo
  return somarDias(iso, -((dia + 6) % 7))
}

const agrupar = (ciclos, campo) => {
  const mapa = new Map()
  for (const c of ciclos) {
    const k = c[campo] || 'Não informado'
    const g = mapa.get(k) || { nome: k, lotes: 0, venceram: 0, sairamAntes: 0, valorPerdido: 0, produtos: new Set() }
    g.lotes++
    if (c.destino === 'venceu') { g.venceram++; g.valorPerdido += c.valorSobra; g.produtos.add(c.codigo) } else g.sairamAntes++
    mapa.set(k, g)
  }
  return [...mapa.values()]
    .map(g => ({ ...g, produtos: g.produtos.size, taxaVencidos: g.lotes ? g.venceram / g.lotes : 0 }))
    .sort((a, b) => b.valorPerdido - a.valorPerdido || b.venceram - a.venceram)
}

// Resumo dos lotes que já terminaram (venceram ou saíram antes): aproveitamento, perda, por setor,
// fornecedor e semana, produtos que vencem de novo e retiradas pendentes.
export const resumoDasValidades = (ciclos) => {
  const fechados = (ciclos || []).filter(c => c.destino !== 'ativo' && !c.incerto)
  const venceram = fechados.filter(c => c.destino === 'venceu')
  const porProduto = new Map()
  for (const c of venceram) {
    const p = porProduto.get(c.codigo) || { codigo: c.codigo, produto: c.produto, setor: c.setor, fornecedor: c.fornecedor, vezes: 0, sobra: 0, valorPerdido: 0, unidade: c.unidade, ultima: '' }
    p.vezes++
    p.sobra += c.sobra
    p.valorPerdido += c.valorSobra
    if (c.validade > p.ultima) p.ultima = c.validade
    porProduto.set(c.codigo, p)
  }
  const semanas = new Map()
  for (const c of venceram) {
    const s = inicioDaSemana(c.validade)
    const g = semanas.get(s) || { semana: s, lotes: 0, valor: 0 }
    g.lotes++
    g.valor += c.valorSobra
    semanas.set(s, g)
  }
  return {
    fechados: fechados.length,
    venceram: venceram.length,
    sairamAntes: fechados.length - venceram.length,
    taxaAproveitamento: fechados.length ? (fechados.length - venceram.length) / fechados.length : null,
    valorPerdido: venceram.reduce((s, c) => s + c.valorSobra, 0),
    semCusto: venceram.filter(c => !c.custoConhecido).length,
    incertos: (ciclos || []).filter(c => c.incerto).length,
    porSetor: agrupar(fechados, 'setor'),
    porFornecedor: agrupar(fechados, 'fornecedor'),
    recorrentes: [...porProduto.values()].filter(p => p.vezes >= 2).sort((a, b) => b.vezes - a.vezes || b.valorPerdido - a.valorPerdido),
    porSemana: [...semanas.values()].sort((a, b) => a.semana.localeCompare(b.semana)),
    retiradasPendentes: (ciclos || []).filter(c => c.retiradaPendente).sort((a, b) => b.diasVencido - a.diasVencido)
  }
}

// Ordem de saída: entre duas fotos seguidas, o lote que vence depois baixou e um lote que vence antes
// (ainda na validade, com quantidade) ficou parado. Só com a quantidade dos lotes conhecida.
export const foraDaOrdem = (fotos) => {
  const ordem = ordenar(fotos)
  const porProduto = new Map()
  for (let k = 1; k < ordem.length; k++) {
    const a = ordem[k - 1]
    const b = ordem[k]
    const antes = new Map()
    for (const i of a.itens) if (i.k) antes.set(`${i.c}|${i.v}`, i)
    const lotes = new Map() // código → [{ v, qa, qb }]
    for (const i of b.itens) {
      const x = antes.get(`${i.c}|${i.v}`)
      if (!i.k || !x) continue
      const l = lotes.get(i.c) || []
      l.push({ v: i.v, qa: num(x.q), qb: num(i.q), p: i.p, st: i.st })
      lotes.set(i.c, l)
    }
    for (const [codigo, l] of lotes) {
      if (l.length < 2) continue
      l.sort((x, y) => x.v.localeCompare(y.v))
      const caiu = l.filter(x => x.qb < x.qa)
      // Lote da validade de hoje já conta como vencido (regra do RUB): não precisa sair antes.
      const parado = l.filter(x => x.qb === x.qa && x.qa > 0 && x.v > b.data)
      const errado = caiu.some(n => parado.some(o => o.v < n.v))
      if (!errado) continue
      const r = porProduto.get(codigo) || { codigo, produto: l[0].p, setor: l[0].st, vezes: 0, ultima: '' }
      r.vezes++
      r.ultima = b.data
      porProduto.set(codigo, r)
    }
  }
  return [...porProduto.values()].sort((a, b) => b.vezes - a.vezes || b.ultima.localeCompare(a.ultima))
}

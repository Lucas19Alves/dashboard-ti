import { codigoDoItem, codigoLocal, numeroBR, setorDoItem } from '../auditoria/itemAuditoria'
import { formatarData } from '../data'
import { semCodigo } from './estoqueTotal'

// Tratamento dos itens que chegam na loja sem local vinculado no sistema.
// Cruza a planilha "não vinculados" com o histórico das auditorias para sugerir o local certo
// e aponta itens que podem estar vinculados no local errado.

const texto = v => String(v ?? '').trim()
const dataDe = a => String(a?.data || '').slice(0, 10)
const emOrdem = lista => [...(lista || [])].filter(Boolean).sort((a, b) => dataDe(a).localeCompare(dataDe(b)) || (a.id || 0) - (b.id || 0))
const localValido = l => l && !/^n[aã]o especificado$/i.test(l)
const isoDe = v => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10)
  const m = texto(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : texto(v).slice(0, 10)
}
// Classe pelo nome: as auditorias trazem "INSTANTANEO" e a planilha do ERP "35.6.4.2 - INSTANTANEO".
const classeCodigo = v => semCodigo(v).toUpperCase()

// Linha da planilha do ERP → item de tratamento.
export const normalizarLinha = row => ({
  codigo: texto(row['Código'] ?? row.Codigo),
  produto: texto(row.Nome || row.Produto) || 'Produto não informado',
  estoque: numeroBR(row.Estoque ?? row['Estoque atual']),
  diasSemVenda: row['Dias sem venda'] === '' || row['Dias sem venda'] == null ? null : numeroBR(row['Dias sem venda']),
  ultimaVenda: isoDe(row['Última venda']),
  ultimaCompra: isoDe(row['Última Compra'] ?? row['Última compra']),
  classe: texto(row['Classe de Produto']),
  setor: texto(row['Classe de Produto Raiz'] || row.Setor) || 'Não especificado',
  fornecedor: texto(row.Fornecedor),
  ranking: row['Ranking de Vendas'] === '' || row['Ranking de Vendas'] == null ? null : numeroBR(row['Ranking de Vendas'])
})

// classe → local → códigos distintos (um item lido em 10 auditorias conta uma vez só).
const contarNaClasse = (porClasse, classe, local, codigo) => {
  const locais = porClasse.get(classe) || new Map()
  const codigos = locais.get(local) || new Set()
  codigos.add(codigo)
  locais.set(local, codigos)
  porClasse.set(classe, locais)
}

// Uma passada pelo histórico: onde cada código já esteve vinculado, onde foi achado sem pertencer
// e quais locais cada classe de produto costuma ocupar.
export const indexarHistorico = (auditorias) => {
  const porCodigo = new Map()
  const porClasse = new Map()
  const lista = emOrdem(auditorias)
  for (const auditoria of lista) {
    const data = dataDe(auditoria)
    for (const item of Array.isArray(auditoria?.dados) ? auditoria.dados : []) {
      const codigo = codigoDoItem(item)
      const local = codigoLocal(item?.Local)
      if (!codigo || !localValido(local)) continue
      const reg = porCodigo.get(codigo) || { vinculado: new Map(), achado: new Map(), produto: '', setor: '' }
      reg.produto = texto(item.Produto) || reg.produto
      reg.setor = setorDoItem(item)
      // Lido não pertence: o item estava fisicamente nesse local, mas o sistema o tem em outro.
      const alvo = item._lidoNaoPertence ? reg.achado : reg.vinculado
      const atual = alvo.get(local) || { vezes: 0, ultima: '', ultimaLida: '' }
      atual.vezes++
      atual.ultima = data
      if (item._temPresenca) atual.ultimaLida = data
      alvo.set(local, atual)
      porCodigo.set(codigo, reg)
      const classe = classeCodigo(item['Classe de Produto'])
      if (classe && !item._lidoNaoPertence) contarNaClasse(porClasse, classe, local, codigo)
    }
  }
  return { porCodigo, porClasse, auditorias: lista.length, ultimaData: lista.length ? dataDe(lista.at(-1)) : '' }
}

// Classe → locais pelos vínculos do RUB: todos os produtos vinculados hoje, não só os que passaram
// pelas auditorias. A lista de vínculos não traz a classe; ela vem do estoque total (código → classe).
// Só locais de pega (área de venda).
export const classesPorVinculo = (vinculos, classePorCodigo) => {
  const porClasse = new Map()
  for (const l of vinculos || []) {
    if (String(l?.PEGA ?? '1') !== '1') continue
    const classe = classeCodigo(classePorCodigo?.get(texto(l?.CODIGO)))
    const local = codigoLocal(texto(l?.LOCAL))
    if (!classe || !localValido(local)) continue
    contarNaClasse(porClasse, classe, local, texto(l?.CODIGO))
  }
  return porClasse
}

// Sugestão pela classe só com maioria clara: um palpite fraco manda o repositor ao lugar errado
// (ex.: polpa congelada sugerida numa gôndola porque 12% da classe estava lá).
export const CLASSE_MIN_PRODUTOS = 3
export const CLASSE_MIN_PARTE = 50

const maisRecente = mapa => [...mapa.entries()].sort((a, b) => b[1].ultima.localeCompare(a[1].ultima) || b[1].vezes - a[1].vezes)[0]

// Sugestão de local, da evidência mais forte para a mais fraca.
export const sugerirLocal = (item, indice) => {
  const reg = indice.porCodigo.get(item.codigo)
  if (reg?.achado.size) {
    const [local, { vezes, ultima }] = maisRecente(reg.achado)
    return { local, confianca: 'alta', motivo: `Lido em ${local} ${vezes === 1 ? 'na auditoria' : `${vezes} vezes, a última`} de ${formatarData(ultima)}` }
  }
  if (reg?.vinculado.size) {
    const [local, { ultima }] = maisRecente(reg.vinculado)
    return { local, confianca: 'alta', motivo: `Estava vinculado em ${local} até ${formatarData(ultima)}` }
  }
  // Classe: os vínculos do RUB (mapa atual da loja) quando têm a classe; senão o histórico das auditorias.
  const classe = classeCodigo(item.classe)
  const doRub = indice.porClasseRub?.get(classe)
  const locais = doRub?.size ? doRub : indice.porClasse.get(classe)
  if (locais?.size) {
    const total = new Set([...locais.values()].flatMap(s => [...s])).size
    const [local, codigos] = [...locais.entries()].sort((a, b) => b[1].size - a[1].size)[0]
    const parte = Math.round((codigos.size / total) * 100)
    if (total >= CLASSE_MIN_PRODUTOS && parte >= CLASSE_MIN_PARTE) {
      const motivo = `${parte}% dos ${total} produtos da mesma classe ${doRub?.size ? 'estão vinculados' : 'ficam'} em ${local}`
      return { local, confianca: parte >= 70 ? 'media' : 'baixa', motivo }
    }
  }
  return { local: '', confianca: 'nenhuma', motivo: '' }
}

// Prioridade: estoque parado sem local some da auditoria; com venda recente é o que mais importa.
export const prioridade = item => {
  if (item.estoque <= 0) return 'baixa'
  if (item.diasSemVenda !== null && item.diasSemVenda <= 7) return 'alta'
  return 'media'
}

// `vinculos` (lista do RUB) e `estoque` (itens do estoque total) são opcionais: com eles a sugestão
// pela classe usa o mapa inteiro da loja, e a classe/setor que faltar na planilha vem do estoque total.
export const tratarPlanilha = (linhas, auditorias, { vinculos = [], estoque = [] } = {}) => {
  const indice = indexarHistorico(auditorias)
  const produtos = new Map((estoque || []).filter(e => e?.codigo).map(e => [e.codigo, e]))
  indice.porClasseRub = classesPorVinculo(vinculos, new Map([...produtos].map(([c, e]) => [c, e.classe])))
  const vistos = new Set()
  const itens = []
  for (const row of linhas || []) {
    const item = normalizarLinha(row)
    if (!item.codigo || vistos.has(item.codigo)) continue
    const doEstoque = produtos.get(item.codigo)
    if (!item.classe && doEstoque?.classe) item.classe = doEstoque.classe
    if (item.setor === 'Não especificado' && doEstoque?.setor && doEstoque.setor !== 'Não especificado') item.setor = doEstoque.setor
    vistos.add(item.codigo)
    itens.push({ ...item, sugestao: sugerirLocal(item, indice), prioridade: prioridade(item) })
  }
  return itens
}

// Junta a importação do dia com o que já estava salvo:
// quem continua na lista segue pendente; quem saiu foi vinculado no sistema; quem voltou reabre.
export const mesclarImportacao = (anteriores, novos, hoje) => {
  const antigos = new Map((anteriores || []).map(r => [r.codigo, r]))
  const resultado = novos.map(item => {
    const antigo = antigos.get(item.codigo)
    antigos.delete(item.codigo)
    const reaberto = antigo?.status === 'resolvido'
    return {
      ...item,
      status: 'pendente',
      primeiroVisto: reaberto ? hoje : antigo?.primeiroVisto || hoje,
      ultimoVisto: hoje,
      vezes: (antigo?.vezes || 0) + 1,
      resolvidoEm: ''
    }
  })
  for (const antigo of antigos.values()) {
    resultado.push(antigo.status === 'resolvido' ? antigo : { ...antigo, status: 'resolvido', resolvidoEm: hoje })
  }
  return resultado
}

// Atualização contínua (RUB, várias vezes por dia): a mesma lista do dia não conta de novo em `vezes`.
export const mesclarImportacaoDoDia = (anteriores, novos, hoje) => {
  const vistosHoje = new Map((anteriores || []).filter(r => r.ultimoVisto === hoje && r.status !== 'resolvido').map(r => [r.codigo, r]))
  return mesclarImportacao(anteriores, novos, hoje).map(r => (r.status === 'pendente' && vistosHoje.has(r.codigo) ? { ...r, vezes: vistosHoje.get(r.codigo).vezes } : r))
}

// Vínculos suspeitos nas auditorias (independem da planilha): item vinculado num local,
// mas lido em outro ("lido não pertence") em 2+ auditorias.
// Fica de fora quando: o local da leitura também é um local vinculado do item; não se sabe onde está
// vinculado (nunca apareceu como item do local); ou depois da última leitura fora do lugar ele foi lido
// no local vinculado (vínculo já corrigido).
export const vinculosSuspeitos = (auditorias, { minVezes = 2, historico = null } = {}) => {
  const indice = historico || indexarHistorico(auditorias)
  const linhas = []
  for (const [codigo, reg] of indice.porCodigo) {
    if (!reg.vinculado.size) continue
    const lidoNoVinculado = [...reg.vinculado.values()].reduce((m, v) => (v.ultimaLida > m ? v.ultimaLida : m), '')
    for (const [local, { vezes, ultima }] of reg.achado) {
      if (vezes < minVezes || reg.vinculado.has(local) || lidoNoVinculado > ultima) continue
      const vinculadoEm = maisRecente(reg.vinculado)[0]
      linhas.push({ codigo, produto: reg.produto, setor: reg.setor, local, vinculadoEm, vezes, ultima, motivo: `Lido em ${local} em ${vezes} auditorias, mas vinculado em ${vinculadoEm}` })
    }
  }
  return linhas.sort((a, b) => b.ultima.localeCompare(a.ultima) || b.vezes - a.vezes)
}

// Itens da planilha que aparecem nas auditorias (para mostrar o histórico de cada um).
export const historicoDoCodigo = (codigo, auditorias) => {
  const eventos = []
  for (const auditoria of emOrdem(auditorias)) {
    for (const item of auditoria?.dados || []) {
      if (codigoDoItem(item) !== codigo) continue
      eventos.push({ data: dataDe(auditoria), tipo: auditoria.tipo, local: codigoLocal(item.Local), naoPertence: Boolean(item._lidoNaoPertence), lido: Boolean(item._temPresenca || item._lidoNaoPertence) })
    }
  }
  return eventos.reverse()
}

import { CONFIG_COLETA } from './protocolo'
import { VERSAO_CONTAGEM } from '../utils/auditoria/processamentoAuditoria'

// O RUB tem uma auditoria por local (ex.: "Auditoria de Presença: FLV - FLV"); o painel tem uma
// por dia e tipo, com todos os locais juntos. Aqui as auditorias do RUB viram grupos (programa + dia)
// e o painel decide o que pedir ao coletor em cada ciclo.

const dia = v => String(v || '').slice(0, 10)
// "2798 (95,46%)" → 2798; "3871327.291681" → 3871327.291681; vazio → 0
export const numeroRub = (v) => {
  const m = String(v ?? '').match(/-?\d+(?:[.,]\d+)?/)
  return m ? Number(m[0].replace(',', '.')) : 0
}
const dataBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Resumo curto e estável de um texto (detecta mudança nas auditorias de um dia entre um ciclo e outro).
export const resumoTexto = (texto) => {
  let h = 5381
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

// Programa do RUB → tipo do painel. Presença e Ruptura moram no mesmo programa do RUB.
export const tipoDaAuditoriaRub = (programa, auditoria) => {
  if (programa === 'etiqueta') return 'Etiqueta'
  return /ruptura/i.test(`${auditoria?.DESCRICAO || ''} ${auditoria?.CODIGO || ''}`) ? 'Ruptura' : 'Presença'
}

// "Auditoria de Presença: FLV - FLV" → "FLV - FLV"
export const localDaAuditoriaRub = (auditoria) => {
  const codigo = String(auditoria?.CODIGO || '')
  const i = codigo.indexOf(':')
  return (i >= 0 ? codigo.slice(i + 1) : codigo).trim()
}

export const auditoriaRubEncerrada = a => /^encerrad/i.test(String(a?.SITUACAO || '').trim())

// Pendentes e base do índice oficial do RUB, por auditoria.
// Presença/Ruptura: "Índice Quantitativo" (sem presença com estoque) sobre "Com Estoque".
// Etiqueta: "Não Lidas" sobre "Com Estoque ou Lida".
export const indiceDaAuditoriaRub = (programa, a) => (programa === 'etiqueta'
  ? { pendentes: numeroRub(a?.T9_QTD), base: numeroRub(a?.ESTOQUE_OU_LIDO) }
  : { pendentes: numeroRub(a?.QTD), base: numeroRub(a?.QTD_ITENS_VALIDOS) })

const PROGRAMAS = ['presenca', 'etiqueta']

// resumo.auditorias = { presenca: [linhas do RUB], etiqueta: [...] } → grupos por programa e dia
export const agruparAuditoriasRub = (resumo) => {
  const grupos = new Map()
  for (const programa of PROGRAMAS) {
    for (const a of resumo?.auditorias?.[programa] || []) {
      const d = dia(a?.DATA_HORA_INI)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue
      const chave = `${programa}|${d}`
      const g = grupos.get(chave) || { chave, programa, dia: d, tipos: {}, auditorias: [] }
      const tipo = tipoDaAuditoriaRub(programa, a)
      g.tipos[tipo] = (g.tipos[tipo] || 0) + 1
      g.auditorias.push(a)
      grupos.set(chave, g)
    }
  }
  return [...grupos.values()].map((g) => {
    const tipo = Object.entries(g.tipos).sort((x, y) => y[1] - x[1])[0][0]
    const locais = g.auditorias.map(a => ({
      id: String(a.ID_AUDITORIA ?? ''),
      idLocal: a.ID_LOCAL != null ? String(a.ID_LOCAL) : null,
      local: localDaAuditoriaRub(a),
      tipo: tipoDaAuditoriaRub(g.programa, a),
      situacao: String(a.SITUACAO || ''),
      encerrada: auditoriaRubEncerrada(a),
      inicio: a.DATA_HORA_INI || null,
      ultimaLeitura: a.DATA_HORA || null,
      fim: a.DATA_HORA_FIM || null,
      itens: numeroRub(a.QTD_TOTAL),
      ...indiceDaAuditoriaRub(g.programa, a),
      indiceMonetario: a.INDICE_MONETARIO || null,
      custoRuptura: g.programa === 'presenca' ? numeroRub(a.CUSTO) : 0,
      valorEstoque: g.programa === 'presenca' ? numeroRub(a.VALOR_ESTOQUE) : 0
    })).sort((x, y) => x.local.localeCompare(y.local))
    const pendentes = locais.reduce((s, l) => s + l.pendentes, 0)
    const base = locais.reduce((s, l) => s + l.base, 0)
    const ultimaLeitura = locais.map(l => l.ultimaLeitura).filter(Boolean).sort().at(-1) || null
    // Com a versão da regra de contagem: quando ela muda, os dias já trazidos são buscados de novo.
    const assinatura = `c${VERSAO_CONTAGEM}.${resumoTexto(JSON.stringify(locais.map(l => [l.id, l.situacao, l.ultimaLeitura, l.pendentes, l.base, l.itens]).sort()))}`
    return {
      chave: g.chave,
      programa: g.programa,
      dia: g.dia,
      tipo,
      misto: Object.keys(g.tipos).length > 1,
      tipos: g.tipos,
      locais,
      pendentes,
      base,
      percentual: base > 0 ? Number(((pendentes / base) * 100).toFixed(2)) : 0,
      encerrada: locais.every(l => l.encerrada),
      ultimaLeitura,
      assinatura
    }
  }).sort((a, b) => b.dia.localeCompare(a.dia) || a.programa.localeCompare(b.programa))
}

// Listas em JSON pedidas em todo ciclo e as que só mudam no dia a dia (cadastros).
export const LISTAS_CICLO = ['rupturaExposicao', 'estoqueNegativo', 'semVenda', 'reincidencias', 'movimentacoes', 'tarefas', 'dispositivos']
export const LISTAS_CADASTRO = ['locais', 'usuarios', 'vinculos']
export const ROTULOS_LISTA = {
  rupturaExposicao: 'Falta na gôndola com estoque no depósito',
  estoqueNegativo: 'Produtos com estoque negativo',
  semVenda: 'Itens sem venda',
  reincidencias: 'Reincidências da Presença',
  movimentacoes: 'Movimentações internas (perdas)',
  tarefas: 'Tarefas dos últimos dias',
  dispositivos: 'Coletores',
  locais: 'Locais da loja',
  usuarios: 'Usuários ativos',
  vinculos: 'Produtos vinculados a cada local',
  foraDaVenda: 'Trânsito e estoque fora da venda, por produto',
  validadeLotes: 'Quantidade de cada validade (lotes)',
  papaFila: 'Papa-Fila (cestas)'
}
export const HORAS_ESTOQUE = 2
export const HORAS_CADASTROS = 12
// Lê o saldo por local de cada produto com estoque fora da venda (~800 produtos, ~1 min).
export const HORAS_FORA_DA_VENDA = 6
// Cestas do Papa-Fila: a lista inteira em ~4 s; a cada 2 h acompanha os dias de pico.
export const HORAS_PAPA_FILA = 2

// Ainda vale o dado buscado em `quando`? Vence depois de `horas` ou na virada do dia.
export const precisaAtualizar = (quando, horas, agora = new Date()) => {
  if (!quando) return true
  const t = new Date(quando)
  if (Number.isNaN(t.getTime())) return true
  return agora - t >= horas * 3600 * 1000 || isoLocal(t) !== isoLocal(agora)
}

// O que pedir neste ciclo. estado = { assinaturas: {chave: assinatura}, ultimas: {estoque, cadastros} }
// codigosValidade: produtos da lista de validades guardada; o coletor lê os lotes de cada um.
export const planejarPedido = ({ grupos = [], estado = {}, agora = new Date(), codigosValidade = [] } = {}) => {
  const assinaturas = estado.assinaturas || {}
  const ultimas = estado.ultimas || {}
  // Mais antigo primeiro: a ruptura usa os locais da presença anterior.
  const auditorias = grupos
    .filter(g => assinaturas[g.chave] !== g.assinatura)
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.programa.localeCompare(b.programa))
    .map(g => ({ chave: `itens|${g.chave}`, tipo: 'itens', programa: g.programa, dia: g.dia, grupo: g.chave, rotulo: `Itens da auditoria de ${g.tipo} de ${dataBR(g.dia)}` }))
  const itens = [...auditorias]
  if (precisaAtualizar(ultimas.estoque, HORAS_ESTOQUE, agora)) itens.push({ chave: 'estoque', tipo: 'estoque', rotulo: 'Estoque total da loja' })
  itens.push({ chave: 'naoVinculados', tipo: 'naoVinculados', rotulo: 'Itens não vinculados' })
  itens.push({ chave: 'validades', tipo: 'validades', rotulo: 'Validades em risco (vencidas e a vencer)' })
  if (codigosValidade.length) itens.push({ chave: 'lista|validadeLotes', tipo: 'lista', lista: 'validadeLotes', rotulo: ROTULOS_LISTA.validadeLotes, codigos: codigosValidade.slice(0, 3000) })
  for (const lista of LISTAS_CICLO) itens.push({ chave: `lista|${lista}`, tipo: 'lista', lista, rotulo: ROTULOS_LISTA[lista] })
  if (precisaAtualizar(ultimas.papaFila, HORAS_PAPA_FILA, agora)) itens.push({ chave: 'lista|papaFila', tipo: 'lista', lista: 'papaFila', rotulo: ROTULOS_LISTA.papaFila })
  if (precisaAtualizar(ultimas.foraDaVenda, HORAS_FORA_DA_VENDA, agora)) itens.push({ chave: 'lista|foraDaVenda', tipo: 'lista', lista: 'foraDaVenda', rotulo: ROTULOS_LISTA.foraDaVenda })
  if (precisaAtualizar(ultimas.cadastros, HORAS_CADASTROS, agora)) {
    for (const lista of LISTAS_CADASTRO) itens.push({ chave: `lista|${lista}`, tipo: 'lista', lista, rotulo: ROTULOS_LISTA[lista] })
  }
  return { itens }
}

export const configColeta = () => ({ ...CONFIG_COLETA })

// ---------- Etapas mostradas durante a atualização ----------
// Agrupa os itens do pedido no que a pessoa entende (Auditorias, Validades, Estoque...).
export const CATEGORIAS_COLETA = [
  { id: 'auditorias', rotulo: 'Auditorias', de: i => i.tipo === 'itens' },
  { id: 'validades', rotulo: 'Validades', de: i => i.tipo === 'validades' || i.lista === 'validadeLotes' },
  { id: 'estoque', rotulo: 'Estoque total', de: i => i.tipo === 'estoque' },
  { id: 'naoVinculados', rotulo: 'Não vinculados', de: i => i.tipo === 'naoVinculados' },
  { id: 'alertas', rotulo: 'Alertas de estoque', de: i => ['rupturaExposicao', 'estoqueNegativo', 'semVenda', 'reincidencias'].includes(i.lista) },
  { id: 'perdas', rotulo: 'Perdas', de: i => i.lista === 'movimentacoes' },
  { id: 'foraDaVenda', rotulo: 'Trânsito e fora da venda', de: i => i.lista === 'foraDaVenda' },
  { id: 'coletores', rotulo: 'Coletores', de: i => i.lista === 'dispositivos' },
  { id: 'papaFila', rotulo: 'Papa-Fila', de: i => i.lista === 'papaFila' },
  { id: 'tarefas', rotulo: 'Tarefas', de: i => i.lista === 'tarefas' },
  { id: 'cadastros', rotulo: 'Locais, vínculos e usuários', de: i => ['locais', 'usuarios', 'vinculos'].includes(i.lista) }
]
const FINAIS = ['concluido', 'semAcesso', 'falhou']
export const statusDaEtapa = (lista) => {
  if (!lista.length) return 'pendente'
  if (lista.every(s => s === 'concluido')) return 'concluido'
  if (lista.every(s => FINAIS.includes(s))) return lista.includes('falhou') ? 'falhou' : 'semAcesso'
  if (lista.some(s => s !== 'pendente')) return 'andamento'
  return 'pendente'
}
// itens: os do pedido; status: { chave: pendente|andamento|concluido|semAcesso|falhou };
// semAcesso: partes do resumo que o usuário do RUB não abre (ex.: 'Auditorias de Etiqueta').
export const etapasDaColeta = ({ itens = [], status = {}, semAcesso = [] } = {}) => {
  const etapas = []
  for (const c of CATEGORIAS_COLETA) {
    const doGrupo = itens.filter(c.de)
    if (!doGrupo.length) {
      if (c.id === 'auditorias' && !semAcesso.some(s => /auditoria/i.test(s))) etapas.push({ id: c.id, rotulo: c.rotulo, status: 'concluido', detalhe: 'nada mudou' })
      continue
    }
    const lista = doGrupo.map(i => status[i.chave] || 'pendente')
    const feitos = lista.filter(s => s === 'concluido').length
    const st = statusDaEtapa(lista)
    let detalhe = ''
    if (c.id === 'auditorias') detalhe = `${feitos} de ${doGrupo.length} ${doGrupo.length === 1 ? 'dia' : 'dias'}`
    if (st === 'semAcesso') detalhe = 'seu usuário do RUB não tem acesso'
    etapas.push({ id: c.id, rotulo: c.rotulo, status: st, detalhe })
  }
  for (const parte of semAcesso) etapas.push({ id: `sem-acesso|${parte}`, rotulo: parte, status: 'semAcesso', detalhe: 'seu usuário do RUB não tem acesso' })
  return etapas
}

// ---------- Avisos de falha já resolvidos ----------
// Um aviso "Não deu para buscar: <lista>" fica velho quando essa lista foi trazida com sucesso depois
// dele (mesmo que ela não rode em todo ciclo, como a de trânsito a cada 6 h). Devolve as chaves desses
// avisos. listas: { nome: { linhas, em } } guardadas pelo painel.
export const avisosResolvidos = (avisos = [], listas = {}) => {
  const listaDoRotulo = new Map(Object.entries(ROTULOS_LISTA).map(([nome, rotulo]) => [rotulo, nome]))
  return avisos.filter((a) => {
    if (a.tipo !== 'falha') return false
    const rotulo = String(a.titulo || '').replace(/^(Não deu para buscar|Erro ao aplicar):\s*/, '')
    const nome = listaDoRotulo.get(rotulo)
    const em = nome && listas[nome]?.em
    return Boolean(em && a.em && em > a.em)
  }).map(a => a.chave)
}

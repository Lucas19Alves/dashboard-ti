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

// Itens que o Relatório de Itens do dia deve trazer: o total das auditorias abertas e encerradas do dia
// (o relatório não traz as que estão iniciando). O coletor confere com isso a soma das partes por classe.
export const itensEsperadosDoDia = grupo => (grupo?.locais || [])
  .filter(l => /^(aberta|encerrad)/i.test(String(l.situacao || '').trim()))
  .reduce((s, l) => s + (Number(l.itens) || 0), 0)

// Listas em JSON: as de alerta vêm em todo ciclo; as que mudam pouco ao longo do dia, a cada
// HORAS_LISTAS_LENTAS; os cadastros, a cada HORAS_CADASTROS.
export const LISTAS_CICLO = ['rupturaExposicao', 'estoqueNegativo', 'reincidencias', 'tarefasAlteradas']
export const LISTAS_LENTAS = ['movimentacoes', 'tarefas', 'dispositivos', 'semVenda']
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
  papaFila: 'Papa-Fila (cestas)',
  custos: 'Custo dos produtos',
  tarefasAlteradas: 'Tarefas de validade (quem encerrou)',
  itensMovimentacoes: 'Produtos das movimentações internas'
}
export const HORAS_ESTOQUE = 2
export const HORAS_LISTAS_LENTAS = 2
// Lotes de validade de todos os produtos da lista; entre uma leitura e outra, só os produtos novos.
export const HORAS_LOTES = 6
export const MAX_CODIGOS_LOTES = 3000
export const HORAS_CADASTROS = 12
// Lê o saldo por local de cada produto com estoque fora da venda (~800 produtos, ~1 min).
export const HORAS_FORA_DA_VENDA = 6
// Cestas do Papa-Fila: a lista inteira em ~4 s; a cada 2 h acompanha os dias de pico.
export const HORAS_PAPA_FILA = 2
// Custo do cadastro de todos os produtos com estoque (~8 s); muda pouco.
export const HORAS_CUSTOS = 12

// Ainda vale o dado buscado em `quando`? Vence depois de `horas` ou na virada do dia.
export const precisaAtualizar = (quando, horas, agora = new Date()) => {
  if (!quando) return true
  const t = new Date(quando)
  if (Number.isNaN(t.getTime())) return true
  return agora - t >= horas * 3600 * 1000 || isoLocal(t) !== isoLocal(agora)
}

// O que pedir neste ciclo, na ordem de importância (o coletor busca 3 partes ao mesmo tempo, nessa
// ordem; os dias de auditoria vão numa fila só): auditorias, validades e alertas primeiro; as listas
// pesadas (lotes, trânsito, vínculos) por último.
// estado = { assinaturas: {chave: assinatura}, ultimas: {estoque, cadastros, <lista>: quando} }
// codigosValidade: produtos da lista de validades guardada; o coletor lê os lotes de cada um.
// codigosComLotes: produtos que já têm os lotes guardados (entre as leituras completas, só os outros).
// movimentacoesConhecidas: requisições já guardadas e finalizadas (o coletor só lê os produtos das outras).
// abertasNoPainel: chaves (programa|dia) de auditorias que ainda estão abertas no painel.
export const planejarPedido = ({ grupos = [], estado = {}, agora = new Date(), codigosValidade = [], codigosComLotes = [], movimentacoesConhecidas = [], abertasNoPainel = [] } = {}) => {
  const abertasPainel = new Set(abertasNoPainel)
  const assinaturas = estado.assinaturas || {}
  const ultimas = estado.ultimas || {}
  // Mais antigo primeiro: a ruptura usa os locais da presença anterior.
  const auditorias = grupos
    // Auditoria aberta (no RUB ou ainda aberta no painel): busca em toda atualização (as leituras avançam sem
    // que os números da lista de auditorias mudem). A assinatura só poupa os dias encerrados nos dois lados.
    .filter(g => !g.encerrada || abertasPainel.has(g.chave) || assinaturas[g.chave] !== g.assinatura)
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.programa.localeCompare(b.programa))
    .map(g => ({ chave: `itens|${g.chave}`, tipo: 'itens', programa: g.programa, dia: g.dia, grupo: g.chave, esperado: itensEsperadosDoDia(g), rotulo: `Itens da auditoria de ${g.tipo} de ${dataBR(g.dia)}` }))
  const itens = [...auditorias]
  const lista = nome => ({ chave: `lista|${nome}`, tipo: 'lista', lista: nome, rotulo: ROTULOS_LISTA[nome] })
  itens.push({ chave: 'validades', tipo: 'validades', rotulo: 'Validades em risco (vencidas e a vencer)' })
  for (const nome of LISTAS_CICLO) itens.push(lista(nome))
  if (precisaAtualizar(ultimas.estoque, HORAS_ESTOQUE, agora)) itens.push({ chave: 'estoque', tipo: 'estoque', rotulo: 'Estoque total da loja' })
  itens.push({ chave: 'naoVinculados', tipo: 'naoVinculados', rotulo: 'Itens não vinculados' })
  for (const nome of LISTAS_LENTAS) if (precisaAtualizar(ultimas[nome], HORAS_LISTAS_LENTAS, agora)) itens.push(lista(nome))
  if (precisaAtualizar(ultimas.itensMovimentacoes, HORAS_LISTAS_LENTAS, agora)) itens.push({ ...lista('itensMovimentacoes'), conhecidas: movimentacoesConhecidas })
  if (precisaAtualizar(ultimas.papaFila, HORAS_PAPA_FILA, agora)) itens.push(lista('papaFila'))
  const lotes = pedidoDeLotes({ codigosValidade, codigosComLotes, ultima: ultimas.validadeLotes, agora })
  if (lotes) itens.push({ ...lista('validadeLotes'), ...lotes })
  if (precisaAtualizar(ultimas.foraDaVenda, HORAS_FORA_DA_VENDA, agora)) itens.push(lista('foraDaVenda'))
  if (precisaAtualizar(ultimas.custos, HORAS_CUSTOS, agora)) itens.push(lista('custos'))
  if (precisaAtualizar(ultimas.cadastros, HORAS_CADASTROS, agora)) {
    for (const nome of LISTAS_CADASTRO) itens.push(lista(nome))
  }
  return { itens }
}

// Lotes: todos os produtos a cada HORAS_LOTES (ou na virada do dia); entre uma leitura e outra, só os
// que ainda não têm lote guardado (parcial: o painel junta com o que já tem). null: nada a pedir.
export const pedidoDeLotes = ({ codigosValidade = [], codigosComLotes = [], ultima = null, agora = new Date() } = {}) => {
  if (!codigosValidade.length) return null
  if (precisaAtualizar(ultima, HORAS_LOTES, agora)) return { codigos: codigosValidade.slice(0, MAX_CODIGOS_LOTES), parcial: false }
  const ja = new Set(codigosComLotes.map(String))
  const novos = codigosValidade.filter(c => !ja.has(String(c))).slice(0, MAX_CODIGOS_LOTES)
  return novos.length ? { codigos: novos, parcial: true, rotulo: `${ROTULOS_LISTA.validadeLotes}: ${novos.length} ${novos.length === 1 ? 'produto novo' : 'produtos novos'}` } : null
}

export const configColeta = () => ({ ...CONFIG_COLETA })

// ---------- Etapas mostradas durante a atualização ----------
// Agrupa os itens do pedido no que a pessoa entende (Auditorias, Validades, Estoque...).
export const CATEGORIAS_COLETA = [
  { id: 'auditorias', rotulo: 'Auditorias', de: i => i.tipo === 'itens' },
  { id: 'validades', rotulo: 'Validades', de: i => i.tipo === 'validades' || i.lista === 'validadeLotes' },
  { id: 'estoque', rotulo: 'Estoque total', de: i => i.tipo === 'estoque' || i.lista === 'custos' },
  { id: 'naoVinculados', rotulo: 'Não vinculados', de: i => i.tipo === 'naoVinculados' },
  { id: 'alertas', rotulo: 'Alertas de estoque', de: i => ['rupturaExposicao', 'estoqueNegativo', 'semVenda', 'reincidencias'].includes(i.lista) },
  { id: 'perdas', rotulo: 'Perdas', de: i => ['movimentacoes', 'itensMovimentacoes'].includes(i.lista) },
  { id: 'foraDaVenda', rotulo: 'Trânsito e fora da venda', de: i => i.lista === 'foraDaVenda' },
  { id: 'coletores', rotulo: 'Coletores', de: i => i.lista === 'dispositivos' },
  { id: 'papaFila', rotulo: 'Papa-Fila', de: i => i.lista === 'papaFila' },
  { id: 'tarefas', rotulo: 'Tarefas', de: i => ['tarefas', 'tarefasAlteradas'].includes(i.lista) },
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

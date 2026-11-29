import { codigoDoItem, itemPendente, localDoItem, produtoDoItem, setorDoItem, usuarioDoItem } from './itemAuditoria'
import { isItemLido } from './itemLido'
import { analisarSinaisAuditoria, momentoLeitura } from './sinaisAuditoria'
import { tempoAtivoMs } from './historicoAuditorias'
import { chaveUsuario } from '../colaboradores/usuario'

// Aba "Atenção" da auditoria: colaboradores com padrões de leitura que pedem conferência.
// Junta os sinais de comportamento das leituras (sinaisAuditoria.js) e duas checagens que comparam
// o colaborador com a equipe usando outras auditorias e o RUB:
// - encontra itens que a equipe não encontra (pendentes auditoria após auditoria);
// - leituras que a auditoria seguinte não confirma (o item lido estava pendente na seguinte).
// Nada aqui prova irregularidade: cada ponto mostra o que foi visto, os números e o que conferir.
//
// Ponto: { id, nivel (4 crítico … 1 baixo), usuario, titulo, resumo, acao, criterio,
//          evidencias: [{ rotulo, valor }], sinal (registros, comparações) }

export const NIVEIS = [
  { nivel: 4, chave: 'critico', rotulo: 'Crítico', descricao: 'Conferir hoje: padrão muito fora do comum para uma pessoa só.' },
  { nivel: 3, chave: 'alto', rotulo: 'Alto', descricao: 'Conferir nesta semana: fora do comum e com volume relevante.' },
  { nivel: 2, chave: 'medio', rotulo: 'Médio', descricao: 'Acompanhar: fora do padrão, mas com volume pequeno ou explicação provável.' },
  { nivel: 1, chave: 'baixo', rotulo: 'Baixo', descricao: 'Para contexto: vale olhar se repetir.' }
]
export const rotuloNivel = n => NIVEIS.find(x => x.nivel === n)?.rotulo || '—'

const dia = v => String(v || '').slice(0, 10)
const limitar = n => Math.max(1, Math.min(4, n))
const pct = v => `${(v * 100).toFixed(1).replace('.', ',')}%`
export { chaveUsuario }

// Sinais de comportamento que dizem respeito a uma pessoa (os de planilha e de estoque ficam de fora).
export const TIPOS_DE_COLABORADOR = new Set(['locais', 'ritmo', 'retomada', 'historico', 'excecoes', 'concentracao', 'raros', 'naoConfirmadas', 'foraDoPadrao'])

// Nível de cada sinal, pela força do que foi visto (não só pelo tipo).
export const nivelDoSinal = (s) => {
  switch (s.tipo) {
    case 'retomada': return 3
    case 'locais': return s.titulo?.startsWith('Cinco') ? (s.quantidade >= 15 ? 4 : 3) : 2
    case 'ritmo': return s.quantidade >= 80 ? 4 : s.quantidade >= 55 ? 3 : 2
    case 'historico': return 3
    case 'excecoes': return s.quantidade >= 80 ? 3 : 2
    case 'concentracao': return 2
    case 'raros':
    case 'naoConfirmadas': return s.razao >= 6 ? 4 : s.razao >= 3 ? 3 : 2
    // Fora do próprio padrão: mais de uma medida fora já é alto; muito fora, crítico.
    case 'foraDoPadrao': return s.desvios?.length >= 2 ? (s.razao >= 3 ? 4 : 3) : s.razao >= 3 ? 3 : 2
    default: return 2
  }
}
const ACAO = {
  retomada: 'Confirmar com o colaborador e a liderança como foi a retomada e recontar por amostragem os itens lidos.',
  locais: 'Ver se o percurso é possível na loja e recontar por amostragem os locais do intervalo.',
  ritmo: 'Ver se as leituras foram feitas uma a uma, no produto (e não por lista ou foto da etiqueta).',
  historico: 'Comparar com o que o colaborador costuma fazer e recontar por amostragem.',
  excecoes: 'Ver se o colaborador está lendo produtos de outros locais ou sem estoque e orientar.',
  concentracao: 'Confirmar quem estava na loja nas horas finais e se a divisão do trabalho mudou.',
  raros: 'Ir até o local com o colaborador e conferir alguns desses itens: se não estiverem lá, a leitura não foi feita no produto.',
  naoConfirmadas: 'Recontar por amostragem os itens lidos por este colaborador e ver se estão no local.',
  foraDoPadrao: 'Conversar com o colaborador sobre o que mudou nesta auditoria e recontar por amostragem os itens lidos.'
}

// ---------- Checagens que comparam o colaborador com a equipe ----------
const pendentesDe = a => new Set((Array.isArray(a?.dados) ? a.dados : []).filter(itemPendente).map(codigoDoItem))
const linha = item => ({ codigo: codigoDoItem(item), produto: produtoDoItem(item), classe: setorDoItem(item), local: localDoItem(item), usuario: usuarioDoItem(item) })
const porUsuario = (lista) => {
  const m = new Map()
  for (const item of lista) {
    const u = usuarioDoItem(item)
    if (!u) continue
    if (!m.has(u)) m.set(u, [])
    m.get(u).push(item)
  }
  return m
}
// Para cada colaborador: quantos dos `alvo` estão entre as leituras dele, contra a taxa da equipe.
const compararComEquipe = ({ lidos, alvo, minimo, razaoMinima, taxaMinima }) => {
  const taxaEquipe = lidos.length ? lidos.filter(alvo).length / lidos.length : 0
  const resultado = []
  for (const [usuario, lista] of porUsuario(lidos)) {
    const marcados = lista.filter(alvo)
    const taxa = marcados.length / lista.length
    const razao = taxaEquipe > 0 ? taxa / taxaEquipe : (marcados.length ? Infinity : 0)
    if (marcados.length >= minimo && taxa >= taxaMinima && razao >= razaoMinima) resultado.push({ usuario, lista, marcados, taxa, taxaEquipe, razao })
  }
  return resultado
}

// auditoria: a atual; anteriores: do mesmo tipo, antes dela (em ordem); seguinte: a próxima do mesmo tipo.
// reincidenciasRub: Map código → vezes pendente na Presença (RUB, 6 meses).
export const sinaisDeColaboradores = ({ auditoria, anteriores = [], seguinte = null, reincidenciasRub = null } = {}) => {
  const lidos = (Array.isArray(auditoria?.dados) ? auditoria.dados : []).filter(i => isItemLido(i) && usuarioDoItem(i) && codigoDoItem(i))
  if (lidos.length < 30) return []
  const sinais = []

  // Itens que ficam pendentes auditoria após auditoria: reincidentes graves no RUB ou pendentes nas
  // duas auditorias anteriores do mesmo tipo.
  const ultimas = anteriores.slice(-2)
  const [p1, p2] = ultimas.length === 2 ? ultimas.map(pendentesDe) : [null, null]
  const persistente = (item) => {
    const c = codigoDoItem(item)
    return (reincidenciasRub?.get(c) || 0) >= 9 || Boolean(p1 && p2 && p1.has(c) && p2.has(c))
  }
  if (reincidenciasRub?.size || p1) {
    for (const r of compararComEquipe({ lidos, alvo: persistente, minimo: 8, razaoMinima: 2.5, taxaMinima: 0.04 })) {
      sinais.push({
        tipo: 'raros', usuario: r.usuario, titulo: 'Encontra itens que a equipe não encontra',
        resumo: `${r.marcados.length} das ${r.lista.length} leituras (${pct(r.taxa)}) são de itens que ficam pendentes auditoria após auditoria; na equipe, ${pct(r.taxaEquipe)} das leituras. Esse colaborador "acha" ${r.razao === Infinity ? 'itens que ninguém mais acha' : `${r.razao.toFixed(1).replace('.', ',')} vezes mais que a equipe`}.`,
        criterio: 'Itens reincidentes no RUB (pendentes em 9+ auditorias em 6 meses) ou pendentes nas duas auditorias anteriores; pelo menos 8 leituras, 4% das leituras do colaborador e 2,5 vezes a taxa da equipe.',
        quantidade: r.marcados.length, razao: r.razao,
        taxas: { colaborador: r.taxa, equipe: r.taxaEquipe },
        registros: r.marcados.map(linha)
      })
    }
  }

  // Lido agora, pendente (com estoque, não achado) na auditoria seguinte do mesmo tipo.
  if (seguinte) {
    const pendSeguinte = pendentesDe(seguinte)
    if (pendSeguinte.size) {
      for (const r of compararComEquipe({ lidos, alvo: i => pendSeguinte.has(codigoDoItem(i)), minimo: 10, razaoMinima: 2.5, taxaMinima: 0.08 })) {
        sinais.push({
          tipo: 'naoConfirmadas', usuario: r.usuario, titulo: 'Leituras que a auditoria seguinte não confirma',
          resumo: `${r.marcados.length} dos ${r.lista.length} itens que esse colaborador leu (${pct(r.taxa)}) estavam pendentes, com estoque, na auditoria seguinte (${dia(seguinte.data).split('-').reverse().join('/')}); na equipe, ${pct(r.taxaEquipe)}.`,
          criterio: 'Pelo menos 10 itens, 8% das leituras do colaborador e 2,5 vezes a taxa da equipe.',
          quantidade: r.marcados.length, razao: r.razao,
          taxas: { colaborador: r.taxa, equipe: r.taxaEquipe },
          registros: r.marcados.map(linha)
        })
      }
    }
  }
  return sinais
}

// ---------- Medidas de cada colaborador numa auditoria (base do "próprio padrão") ----------
const ehExcecao = item => Boolean(item?._lidoNaoPertence) || /lido sem estoque|lido n[aã]o pertence/i.test(String(item?._situacao || item?.['Situação'] || ''))
// Map chave → { usuario, leituras, ritmo (leituras por hora ativa; null com menos de 10 min), taxaExcecoes, taxaRaros }
export const medidasDosColaboradores = ({ auditoria, anteriores = [], reincidenciasRub = null } = {}) => {
  const ultimas = anteriores.slice(-2)
  const [p1, p2] = ultimas.length === 2 ? ultimas.map(pendentesDe) : [null, null]
  const temBase = Boolean(reincidenciasRub?.size || p1)
  const persistente = c => (reincidenciasRub?.get(c) || 0) >= 9 || Boolean(p1 && p2 && p1.has(c) && p2.has(c))
  const mapa = new Map()
  for (const item of Array.isArray(auditoria?.dados) ? auditoria.dados : []) {
    const usuario = usuarioDoItem(item)
    if (!usuario || !isItemLido(item)) continue
    const k = chaveUsuario(usuario)
    const m = mapa.get(k) || { usuario, leituras: 0, excecoes: 0, raros: 0, instantes: [] }
    m.leituras++
    if (ehExcecao(item)) m.excecoes++
    if (temBase && persistente(codigoDoItem(item))) m.raros++
    const momento = momentoLeitura(item)
    if (momento) m.instantes.push(momento.instante)
    mapa.set(k, m)
  }
  for (const m of mapa.values()) {
    const ativo = tempoAtivoMs(m.instantes)
    m.ritmo = ativo >= 10 * 60000 ? m.leituras / (ativo / 3600000) : null
    m.taxaExcecoes = m.leituras ? m.excecoes / m.leituras : 0
    m.taxaRaros = temBase && m.leituras ? m.raros / m.leituras : null
    delete m.instantes
  }
  return mapa
}
export const mediana = (valores) => {
  const v = valores.filter(x => x !== null && x !== undefined && Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const meio = Math.floor(v.length / 2)
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2
}
// Compara o colaborador com o próprio histórico (mediana das auditorias anteriores do mesmo tipo,
// pelo menos 3). medidasAtuais: de medidasDosColaboradores; historicoMedidas: [Map chave → medidas].
export const foraDoProprioPadrao = (medidasAtuais, historicoMedidas = []) => {
  const sinais = []
  for (const [k, atual] of medidasAtuais) {
    const passadas = historicoMedidas.map(h => h?.get(k)).filter(Boolean)
    if (passadas.length < 3 || atual.leituras < 30) continue
    const base = { ritmo: mediana(passadas.map(p => p.ritmo)), taxaExcecoes: mediana(passadas.map(p => p.taxaExcecoes)), taxaRaros: mediana(passadas.map(p => p.taxaRaros)) }
    const desvios = []
    if (atual.ritmo && base.ritmo && atual.ritmo >= base.ritmo * 2 && atual.ritmo - base.ritmo >= 40) desvios.push({ medida: 'Ritmo (leituras por hora)', atual: Math.round(atual.ritmo), normal: Math.round(base.ritmo), razao: atual.ritmo / base.ritmo, formato: 'numero' })
    if (base.taxaExcecoes !== null && atual.taxaExcecoes >= Math.max(base.taxaExcecoes * 2, base.taxaExcecoes + 0.1)) desvios.push({ medida: 'Leituras com exceção', atual: atual.taxaExcecoes, normal: base.taxaExcecoes, razao: base.taxaExcecoes ? atual.taxaExcecoes / base.taxaExcecoes : 3, formato: 'pct' })
    if (atual.taxaRaros !== null && base.taxaRaros !== null && atual.taxaRaros >= 0.05 && atual.taxaRaros >= Math.max(base.taxaRaros * 3, base.taxaRaros + 0.04)) desvios.push({ medida: 'Itens que a equipe não encontra', atual: atual.taxaRaros, normal: base.taxaRaros, razao: base.taxaRaros ? atual.taxaRaros / base.taxaRaros : 3, formato: 'pct' })
    if (!desvios.length) continue
    const razao = Math.max(...desvios.map(d => d.razao))
    const texto = d => (d.formato === 'pct' ? `${pct(d.atual)} (o normal dele é ${pct(d.normal)})` : `${d.atual} (o normal dele é ${d.normal})`)
    sinais.push({
      tipo: 'foraDoPadrao', usuario: atual.usuario, titulo: 'Fora do próprio padrão',
      resumo: `Nesta auditoria: ${desvios.map(d => `${d.medida.toLowerCase()} ${texto(d)}`).join('; ')}. Comparado com as ${passadas.length} auditorias anteriores deste tipo.`,
      criterio: 'Mediana das auditorias anteriores do mesmo tipo (mín. 3): ritmo 2× e +40/h; exceções 2× e +10 p.p.; itens que a equipe não encontra 3× e +4 p.p.',
      quantidade: atual.leituras, razao, desvios, registros: []
    })
  }
  return sinais
}

// recorrencia: Map usuário (chave) → { vezes, de, tipos: Map tipo → vezes } nas auditorias anteriores.
export const pontosDeAtencao = ({ sinais = [], recorrencia = null } = {}) => sinais
  .filter(s => s.usuario && TIPOS_DE_COLABORADOR.has(s.tipo))
  .map((s, k) => {
    const rec = recorrencia?.get(chaveUsuario(s.usuario)) || null
    // O mesmo padrão em 2+ auditorias anteriores pesa mais que ter aparecido por qualquer motivo.
    const mesmoPadrao = rec?.tipos?.get(s.tipo) || 0
    const recorrente = mesmoPadrao >= 2 || Boolean(rec && rec.vezes >= 3)
    return {
      id: `${s.tipo}-${k}`,
      nivel: limitar(nivelDoSinal(s) + (recorrente ? 1 : 0)),
      tipo: s.tipo,
      mesmoPadrao,
      usuario: s.usuario,
      titulo: s.titulo,
      resumo: s.resumo,
      acao: ACAO[s.tipo] || 'Conferir os registros.',
      criterio: s.criterio,
      evidencias: [
        { rotulo: s.taxas ? 'Itens' : 'Leituras', valor: s.quantidade },
        ...(s.taxas ? [{ rotulo: 'Do colaborador', valor: pct(s.taxas.colaborador) }, { rotulo: 'Da equipe', valor: pct(s.taxas.equipe) }] : []),
        ...(s.periodo ? [{ rotulo: 'Intervalo', valor: s.periodo }] : []),
        ...(mesmoPadrao ? [{ rotulo: 'Mesmo padrão antes', valor: `em ${mesmoPadrao} de ${rec.de} auditorias` }] : rec ? [{ rotulo: 'Em auditorias anteriores', valor: `sinalizado em ${rec.vezes} de ${rec.de}` }] : [])
      ],
      sinal: s
    }
  })
  .sort((a, b) => b.nivel - a.nivel || b.sinal.quantidade - a.sinal.quantidade)

export const contarPorNivel = pontos => Object.fromEntries(NIVEIS.map(n => [n.nivel, pontos.filter(p => p.nivel === n.nivel).length]))

// Colaboradores com algum ponto: o nível mais alto, quantos pontos e a recorrência.
export const colaboradoresAConferir = (pontos, recorrencia = null) => {
  const m = new Map()
  for (const p of pontos) {
    const k = chaveUsuario(p.usuario)
    const r = m.get(k) || { usuario: p.usuario, nivel: 0, pontos: 0, titulos: [], recorrencia: recorrencia?.get(k) || null }
    r.nivel = Math.max(r.nivel, p.nivel)
    r.pontos++
    r.titulos.push(p.titulo)
    m.set(k, r)
  }
  return [...m.values()].sort((a, b) => b.nivel - a.nivel || b.pontos - a.pontos)
}

// ---------- Histórico ----------
// Para cada auditoria do mesmo tipo (com itens carregados): pontos por nível e quem foi sinalizado.
// Calculado uma vez por auditoria e vizinhas (cache).
const cacheHistorico = new Map()
export const resumoDeAtencao = (auditoria, { anteriores = [], seguinte = null } = {}) => {
  const chave = `${auditoria.id}|${auditoria.dados?.length || 0}|${anteriores.slice(-2).map(a => a.id).join(',')}|${seguinte?.id || ''}`
  if (cacheHistorico.has(chave)) return cacheHistorico.get(chave)
  const { sinais } = analisarSinaisAuditoria(auditoria.dados, auditoria.data, { tipoAuditoria: auditoria.tipo, historico: [] })
  const pontos = pontosDeAtencao({ sinais: [...sinais, ...sinaisDeColaboradores({ auditoria, anteriores, seguinte })] })
  const tiposPorUsuario = new Map()
  for (const p of pontos) {
    const k = chaveUsuario(p.usuario)
    tiposPorUsuario.set(k, [...(tiposPorUsuario.get(k) || []), p.tipo])
  }
  const r = {
    id: auditoria.id,
    data: dia(auditoria.data),
    porNivel: contarPorNivel(pontos),
    usuarios: [...new Set(pontos.map(p => p.usuario))],
    tiposPorUsuario,
    medidas: medidasDosColaboradores({ auditoria, anteriores })
  }
  cacheHistorico.set(chave, r)
  return r
}
// Ordem das auditorias do mesmo tipo com os itens carregados (base para vizinhas e histórico).
export const auditoriasDoTipo = (auditorias, tipo) => (auditorias || [])
  .filter(a => a?.tipo === tipo && Array.isArray(a.dados) && a.dados.length)
  .sort((a, b) => dia(a.data).localeCompare(dia(b.data)) || (a.id || 0) - (b.id || 0))
// As `quantas` mais recentes do tipo até a atual (inclusive).
export const historicoDeAtencao = (auditorias, atual, { quantas = 12 } = {}) => {
  const todas = auditoriasDoTipo(auditorias, atual?.tipo)
  const ate = todas.findIndex(a => a.id === atual?.id)
  const fim = ate >= 0 ? ate + 1 : todas.filter(a => dia(a.data) <= dia(atual?.data)).length
  // Até 24 auditorias antes da janela servem de base para o "próprio padrão" de cada colaborador.
  const inicioBase = Math.max(0, fim - quantas - 24)
  const bases = []
  for (let k = inicioBase; k < fim; k++) bases.push(resumoDeAtencao(todas[k], { anteriores: todas.slice(0, k), seguinte: todas[k + 1] || null }))
  return bases.slice(-quantas).map((r) => {
    const k = bases.indexOf(r)
    const fora = pontosDeAtencao({ sinais: foraDoProprioPadrao(r.medidas, bases.slice(0, k).map(b => b.medidas)) })
    if (!fora.length) return r
    const porNivel = { ...r.porNivel }
    const tiposPorUsuario = new Map(r.tiposPorUsuario)
    for (const p of fora) {
      porNivel[p.nivel] = (porNivel[p.nivel] || 0) + 1
      const c = chaveUsuario(p.usuario)
      tiposPorUsuario.set(c, [...(tiposPorUsuario.get(c) || []), p.tipo])
    }
    return { ...r, porNivel, tiposPorUsuario, usuarios: [...new Set([...r.usuarios, ...fora.map(p => p.usuario)])] }
  })
}

// Quem aparece sinalizado em várias auditorias (sem contar a atual).
export const recorrenciaDeUsuarios = (historico, atualId) => {
  const anteriores = historico.filter(h => h.id !== atualId)
  const mapa = new Map()
  for (const h of anteriores) {
    for (const u of h.usuarios) {
      const k = chaveUsuario(u)
      const r = mapa.get(k) || { usuario: u, vezes: 0, de: anteriores.length, ultima: '', tipos: new Map() }
      r.vezes++
      if (h.data > r.ultima) r.ultima = h.data
      for (const t of new Set(h.tiposPorUsuario?.get(k) || [])) r.tipos.set(t, (r.tipos.get(t) || 0) + 1)
      mapa.set(k, r)
    }
  }
  return mapa
}

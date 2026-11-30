import { diasEntre, hojeISO, somarDias } from '../data'
import { rotuloUsuario, separarUsuario } from '../colaboradores/usuario'

// Acompanhamento: o sistema descobre sozinho, pelos registros, se cada problema foi resolvido, quando,
// como e por quem. Nada é marcado à mão. As fontes:
// - tarefas de validade do RUB (quem encerrou ou cancelou e quando);
// - produtos das movimentações internas (baixas: motivo, quantidade, custo, quem fez);
// - auditorias (quem leu o item na gôndola);
// - histórico das validades (quando o lote vencido saiu da lista);
// - registro das listas do RUB (quando o item entrou e saiu da falta na gôndola, do estoque negativo e
//   do trânsito).

const texto = v => String(v ?? '').trim()
const dia = v => texto(v).slice(0, 10)
const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const s = texto(v)
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) ? n : 0
}
// "1234567 (ANA SOUZA)" → "ANA SOUZA"
const pessoa = v => texto(v).replace(/^\d+\s*\((.*)\)$/, '$1').replace(/^null$/i, '')
// A mesma pessoa vem com matrícula nas auditorias ("5485398 (NOME)") e só com o nome nas tarefas e baixas do RUB:
// agrupa pelo nome.
export const chavePessoa = (v) => {
  const { nome, matricula, original } = separarUsuario(v)
  return (nome || original || matricula).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}
const dataBR = iso => String(iso || '').split('-').reverse().join('/')

// ---------- Baixas (produtos das movimentações internas) ----------
export const baixaRub = (l) => {
  const motivo = texto(l?.MOTIVO).replace(/^\d+:\s*/, '') || 'Sem motivo'
  const situacao = texto(l?.SITUACAO_MOV)
  const tipo = texto(l?.TIPO_MOV)
  return {
    requisicao: texto(l?.ID_REQUISICAO_AVARIA),
    tipo,
    codigo: texto(l?.CODIGO).replace(/^null$/i, ''),
    motivo,
    vencimento: /venc|validade/i.test(motivo),
    // "Recuperação" e estorno devolvem ao estoque; as outras tiram.
    entrada: /^recupera/i.test(motivo) || /estorno/i.test(tipo),
    quantidade: num(l?.QTD),
    custo: num(l?.CUSTO),
    data: dia(l?.DATA_INICIO),
    usuario: pessoa(l?.USERNAME),
    situacao,
    cancelada: /cancel/i.test(situacao),
    finalizada: /finaliz|encerr|conclu|cancel/i.test(situacao)
  }
}

// Junta as baixas novas com as guardadas: a requisição lida de novo substitui a anterior; fica `manterDias`.
export const juntarBaixas = (novas = [], anteriores = [], { manterDias = 120, hoje = hojeISO() } = {}) => {
  const lidas = new Set(novas.map(l => texto(l?.ID_REQUISICAO_AVARIA)))
  const limite = somarDias(hoje, -manterDias)
  return [...novas, ...anteriores.filter(l => !lidas.has(texto(l?.ID_REQUISICAO_AVARIA)))].filter(l => dia(l?.DATA_INICIO) >= limite)
}
// Requisições já guardadas e finalizadas: o coletor não precisa ler os produtos delas de novo.
export const requisicoesFinalizadas = linhas => [...new Set((linhas || []).map(baixaRub).filter(b => b.finalizada).map(b => b.requisicao))]

const porProduto = (lista) => {
  const mapa = new Map()
  for (const x of lista) if (x.codigo) (mapa.get(x.codigo) || mapa.set(x.codigo, []).get(x.codigo)).push(x)
  for (const l of mapa.values()) l.sort((a, b) => a.data.localeCompare(b.data))
  return mapa
}
export const baixasPorProduto = linhas => porProduto((linhas || []).map(baixaRub).filter(b => !b.cancelada))

// ---------- Tarefas de validade ----------
export const tarefaRub = (t) => {
  const situacao = texto(t?.TAREFA_SITUACAO)
  return {
    id: texto(t?.ID_TAREFA),
    codigo: texto(t?.PRODUTO_CODIGO).replace(/^null$/i, ''),
    produto: texto(t?.PRODUTO_NOME),
    situacao,
    encerrada: /encerrad/i.test(situacao),
    cancelada: /cancelad/i.test(situacao),
    peloSistema: /sistema/i.test(situacao),
    usuario: pessoa(t?.USUARIO_ATRIBUICAO),
    criada: dia(t?.DATA_CRIACAO),
    data: dia(t?.ULTIMA_ALTERACAO) || dia(t?.DATA_CRIACAO),
    hora: texto(t?.ULTIMA_ALTERACAO).slice(11, 16)
  }
}
export const juntarTarefas = (novas = [], anteriores = [], { manterDias = 120, hoje = hojeISO() } = {}) => {
  const lidas = new Set(novas.map(t => texto(t?.ID_TAREFA)))
  const limite = somarDias(hoje, -manterDias)
  return [...novas, ...anteriores.filter(t => !lidas.has(texto(t?.ID_TAREFA)))].filter(t => (dia(t?.ULTIMA_ALTERACAO) || dia(t?.DATA_CRIACAO)) >= limite)
}
export const tarefasPorProduto = linhas => porProduto((linhas || []).map(tarefaRub))

// ---------- Registro das listas do RUB ----------
// Quem está na lista agora (Map código → { produto, detalhe }) abre ou mantém uma ocorrência; quem saiu fecha
// a dela (fechadaEm = quando se notou). Na primeira leitura de um tipo, as ocorrências ficam marcadas como
// `antesDoRegistro` (já estavam lá; não se sabe desde quando).
export const atualizarOcorrencias = (registro = [], tipo, atuais = new Map(), agora = new Date().toISOString(), { manterDias = 180 } = {}) => {
  const primeira = !registro.some(o => o.tipo === tipo)
  const limite = somarDias(agora.slice(0, 10), -manterDias)
  const saida = registro.filter(o => o.tipo !== tipo || !o.fechadaEm || o.fechadaEm.slice(0, 10) >= limite)
  const vistas = new Set()
  for (let k = 0; k < saida.length; k++) {
    const o = saida[k]
    if (o.tipo !== tipo || o.fechadaEm) continue
    const atual = atuais.get(o.codigo)
    if (atual) { saida[k] = { ...o, vistaEm: agora, detalhe: atual.detalhe ?? o.detalhe, produto: atual.produto || o.produto }; vistas.add(o.codigo) } else saida[k] = { ...o, fechadaEm: agora }
  }
  for (const [codigo, d] of atuais) {
    if (vistas.has(codigo)) continue
    saida.push({ id: `${tipo}|${codigo}|${agora}`, tipo, codigo, produto: d?.produto || '', detalhe: d?.detalhe ?? null, abertaEm: agora, vistaEm: agora, fechadaEm: null, antesDoRegistro: primeira })
  }
  return saida
}

// ---------- Quem resolveu cada problema ----------
export const TIPOS_ACOMPANHAMENTO = {
  vencido: { rotulo: 'Lote vencido na lista', icone: 'fas fa-calendar-xmark' },
  tarefaValidade: { rotulo: 'Tarefa de validade', icone: 'fas fa-list-check' },
  naoAchado: { rotulo: 'Não achado na gôndola', icone: 'fas fa-magnifying-glass' },
  faltaGondola: { rotulo: 'Falta na gôndola com estoque', icone: 'fas fa-box-open' },
  negativo: { rotulo: 'Estoque negativo', icone: 'fas fa-minus' },
  transito: { rotulo: 'Parado no trânsito', icone: 'fas fa-truck' }
}

const entre = (lista, de, ate, filtro = () => true) => (lista || []).find(x => x.data >= de && x.data <= ate && filtro(x)) || null
const qtdTexto = (q, u = '') => `${q.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${u ? ` ${u.toLowerCase()}` : ''}`

// Lista única de ocorrências: { id, tipo, codigo, produto, setor, abertaEm, estado, resolvido, resolvidaEm,
// canceladaEm, dias, como, por, fonte, detalhe, alerta }. estado: resolvido | aberto | cancelado (tarefa
// cancelada não é problema resolvido: ninguém conferiu). `desde`: só as abertas a partir dessa data (e as ainda abertas).
export const ocorrenciasResolvidas = ({ ciclos = [], indice = null, tarefas = [], baixas = [], registro = [], nomes = new Map(), hoje = hojeISO(), desde = somarDias(hojeISO(), -60) } = {}) => {
  const porBaixa = baixasPorProduto(baixas)
  const porTarefa = tarefasPorProduto(tarefas)
  const saida = []
  const add = (o) => {
    const fim = (o.resolvido ? o.resolvidaEm : o.canceladaEm) || hoje
    const estado = o.resolvido ? 'resolvido' : o.canceladaEm ? 'cancelado' : 'aberto'
    saida.push({ por: '', como: '', fonte: '', detalhe: '', alerta: '', setor: '', canceladaEm: null, resolvidaEm: null, ...o, estado, produto: o.produto || nomes.get(o.codigo) || '', dias: Math.max(0, diasEntre(o.abertaEm, fim) ?? 0) })
  }
  const leituras = (codigo) => {
    const r = indice?.itens?.get(codigo)
    return (r?.historico || []).filter(h => h.situacao === 'lido' || h.situacao === 'lidoSemEstoque').map(h => ({ ...h, data: String(h.data).slice(0, 10) }))
  }

  // Lote vencido: resolvido quando sai da lista de validades. Quem: baixa por vencimento do produto ou
  // tarefa de validade encerrada perto da data; sem nenhuma das duas, "saiu sem baixa registrada".
  for (const c of ciclos) {
    if (c.destino !== 'venceu' || (c.validade < desde && !c.presente)) continue
    const base = { id: `vencido|${c.chave}`, tipo: 'vencido', codigo: c.codigo, produto: c.produto, setor: c.setor, abertaEm: c.validade, detalhe: `Lote de ${dataBR(c.validade)} com ${qtdTexto(c.sobra, c.unidade)} no dia da validade.` }
    if (c.presente) { add({ ...base, resolvido: false, como: 'Ainda na lista de validades', alerta: 'retirada' }); continue }
    const ate = c.saiuEm || hoje
    const de = somarDias(c.validade, -3)
    const b = entre(porBaixa.get(c.codigo), de, ate, x => x.vencimento && !x.entrada)
    const t = entre(porTarefa.get(c.codigo), de, ate, x => x.encerrada)
    if (b) add({ ...base, resolvido: true, resolvidaEm: c.saiuEm, como: `Baixa por vencimento (${qtdTexto(b.quantidade)})`, por: b.usuario, fonte: 'baixa' })
    else if (t) add({ ...base, resolvido: true, resolvidaEm: c.saiuEm, como: 'Tarefa de validade encerrada, sem baixa por vencimento', por: t.usuario, fonte: 'tarefa', alerta: 'semBaixa' })
    else add({ ...base, resolvido: true, resolvidaEm: c.saiuEm, como: 'Saiu da lista sem baixa registrada', fonte: 'validades', alerta: 'semBaixa' })
  }

  // Tarefas de validade: encerrada (conferida) por quem e quando. Cancelada não conta como resolvida.
  for (const lista of porTarefa.values()) {
    for (const t of lista) {
      if (t.criada < desde && (t.encerrada || t.cancelada)) continue
      const base = { id: `tarefa|${t.id}`, tipo: 'tarefaValidade', codigo: t.codigo, produto: t.produto, abertaEm: t.criada, fonte: 'tarefa' }
      if (t.encerrada) add({ ...base, resolvido: true, resolvidaEm: t.data, como: `Validade conferida (tarefa encerrada${t.hora ? ` às ${t.hora}` : ''})`, por: t.usuario })
      else if (t.cancelada) add({ ...base, resolvido: false, canceladaEm: t.data, como: t.peloSistema ? 'Cancelada pelo sistema, sem conferir' : `Cancelada${t.usuario ? ` por ${rotuloUsuario(t.usuario)}` : ''}, sem conferir`, por: t.peloSistema ? '' : t.usuario, alerta: 'cancelada' })
      else add({ ...base, resolvido: false, como: t.usuario ? `Aberta, com ${rotuloUsuario(t.usuario)}` : 'Aberta, sem responsável' })
    }
  }

  // Não achado na gôndola (Presença/Ruptura): resolvido na primeira auditoria seguinte que o lê; quem leu.
  for (const r of indice?.itens?.values() || []) {
    let aberta = null
    const fechar = (o) => { if (aberta.abertaEm >= desde || !o.resolvido) add(o); aberta = null }
    for (const h of r.historico || []) {
      const data = String(h.data).slice(0, 10)
      if (h.situacao === 'pendente') { if (!aberta) aberta = { abertaEm: data, tipoAud: h.tipo, local: h.local }; continue }
      if (!aberta) continue
      const base = { id: `naoAchado|${r.codigo}|${aberta.abertaEm}`, tipo: 'naoAchado', codigo: r.codigo, produto: r.produto, setor: r.setor, abertaEm: aberta.abertaEm, detalhe: `Pendente na ${aberta.tipoAud} de ${dataBR(aberta.abertaEm)}${aberta.local ? `, local ${aberta.local}` : ''}.`, fonte: 'auditoria' }
      if (h.situacao === 'lido' || h.situacao === 'lidoSemEstoque') fechar({ ...base, resolvido: true, resolvidaEm: data, como: `Achado na ${h.tipo} de ${dataBR(data)}${h.localLido ? ` em ${h.localLido}` : ''}`, por: h.usuario || '' })
      else fechar({ ...base, resolvido: true, resolvidaEm: data, como: 'Ficou sem estoque', fonte: 'auditoria' })
    }
    if (aberta) add({ id: `naoAchado|${r.codigo}|${aberta.abertaEm}`, tipo: 'naoAchado', codigo: r.codigo, produto: r.produto, setor: r.setor, abertaEm: aberta.abertaEm, resolvido: false, como: 'Segue não achado', detalhe: `Pendente desde a ${aberta.tipoAud} de ${dataBR(aberta.abertaEm)}${aberta.local ? `, local ${aberta.local}` : ''}.`, fonte: 'auditoria' })
  }

  // Listas do RUB: entrou e saiu. Quem: leitura em auditoria (falta na gôndola) ou movimentação (negativo).
  for (const o of registro) {
    if (!TIPOS_ACOMPANHAMENTO[o.tipo]) continue
    const abertaEm = o.abertaEm.slice(0, 10)
    const resolvidaEm = o.fechadaEm ? o.fechadaEm.slice(0, 10) : null
    if (resolvidaEm && abertaEm < desde) continue
    const base = { id: o.id, tipo: o.tipo, codigo: o.codigo, produto: o.produto, abertaEm, resolvido: Boolean(resolvidaEm), resolvidaEm, fonte: 'lista', detalhe: o.antesDoRegistro ? `Já estava na lista na primeira leitura (${dataBR(abertaEm)}).` : '' }
    if (!resolvidaEm) { add({ ...base, como: 'Ainda na lista do RUB' }); continue }
    if (o.tipo === 'faltaGondola') {
      const l = leituras(o.codigo).find(h => h.data >= abertaEm && h.data <= resolvidaEm)
      add(l ? { ...base, como: `Lido na gôndola na ${l.tipo} de ${dataBR(l.data)}`, por: l.usuario || '', fonte: 'auditoria' } : { ...base, como: 'Saiu da lista (reposto na gôndola ou estoque acabou)' })
    } else if (o.tipo === 'negativo') {
      const b = entre(porBaixa.get(o.codigo), somarDias(abertaEm, -1), resolvidaEm)
      add(b ? { ...base, como: `Movimentação: ${b.motivo.toLowerCase()}`, por: b.usuario, fonte: 'baixa' } : { ...base, como: 'Estoque corrigido (entrada, inventário ou ajuste)' })
    } else add({ ...base, como: 'Liberado do trânsito para a loja' })
  }
  const ORDEM = { aberto: 0, cancelado: 1, resolvido: 2 }
  return saida.sort((a, b) => ORDEM[a.estado] - ORDEM[b.estado] || String(b.resolvidaEm || b.canceladaEm || b.abertaEm).localeCompare(String(a.resolvidaEm || a.canceladaEm || a.abertaEm)))
}

// Resumo: resolvidos nos últimos `dias`, em aberto, tempo até resolver, com responsável conhecido e por pessoa.
export const resumoAcompanhamento = (lista = [], { hoje = hojeISO(), dias = 7 } = {}) => {
  const desde = somarDias(hoje, -(dias - 1))
  const resolvidos = lista.filter(o => o.resolvido && o.resolvidaEm >= desde)
  const abertos = lista.filter(o => o.estado === 'aberto')
  const canceladas = lista.filter(o => o.estado === 'cancelado' && o.canceladaEm >= desde)
  const media = l => (l.length ? l.reduce((s, o) => s + o.dias, 0) / l.length : null)
  const porTipo = Object.keys(TIPOS_ACOMPANHAMENTO).map(tipo => {
    const r = resolvidos.filter(o => o.tipo === tipo)
    const a = abertos.filter(o => o.tipo === tipo)
    return { tipo, rotulo: TIPOS_ACOMPANHAMENTO[tipo].rotulo, resolvidos: r.length, abertos: a.length, canceladas: canceladas.filter(o => o.tipo === tipo).length, mediaDias: media(r), comResponsavel: r.filter(o => o.por).length, maisAntigo: a.reduce((m, o) => Math.max(m, o.dias), 0) }
  }).filter(t => t.resolvidos || t.abertos || t.canceladas)
  const pessoas = new Map()
  for (const o of resolvidos) {
    if (!o.por) continue
    const k = chavePessoa(o.por)
    const p = pessoas.get(k) || { pessoa: o.por, total: 0, porTipo: {}, somaDias: 0 }
    if (/^\d/.test(o.por)) p.pessoa = o.por // com matrícula, quando houver
    p.total++
    p.somaDias += o.dias
    p.porTipo[o.tipo] = (p.porTipo[o.tipo] || 0) + 1
    pessoas.set(k, p)
  }
  return {
    resolvidos: resolvidos.length,
    abertos: abertos.length,
    canceladas: canceladas.length,
    mediaDias: media(resolvidos),
    comResponsavel: resolvidos.length ? resolvidos.filter(o => o.por).length / resolvidos.length : null,
    semBaixa: lista.filter(o => o.alerta === 'semBaixa' && o.resolvidaEm >= desde).length,
    porTipo,
    porPessoa: [...pessoas.values()].map(p => ({ ...p, mediaDias: p.somaDias / p.total })).sort((a, b) => b.total - a.total)
  }
}

// Resumo por pessoa de uma lista de ocorrências (ex.: só as tarefas de validade): resolvidos, canceladas e
// tempo médio até resolver. Mesma pessoa com e sem matrícula conta uma vez.
export const porPessoa = (lista = []) => {
  const pessoas = new Map()
  for (const o of lista) {
    if (!o.por || o.estado === 'aberto') continue
    const k = chavePessoa(o.por)
    const p = pessoas.get(k) || { pessoa: o.por, resolvidos: 0, canceladas: 0, somaDias: 0 }
    if (/^\d/.test(o.por)) p.pessoa = o.por
    if (o.estado === 'resolvido') { p.resolvidos++; p.somaDias += o.dias } else p.canceladas++
    pessoas.set(k, p)
  }
  return [...pessoas.values()].map(({ somaDias, ...p }) => ({ ...p, mediaDias: p.resolvidos ? somaDias / p.resolvidos : null })).sort((a, b) => b.resolvidos - a.resolvidos || b.canceladas - a.canceladas)
}
// Ocorrências de uma pessoa (ficha do colaborador): o que ela resolveu e as tarefas que cancelou.
export const ocorrenciasDaPessoa = (lista = [], usuario = '') => {
  const k = chavePessoa(usuario)
  return k ? lista.filter(o => o.por && o.estado !== 'aberto' && chavePessoa(o.por) === k) : []
}

// Baixa por vencimento de um produto sem lote vencido no histórico das validades perto da data: a validade
// não estava cadastrada (ou foi cadastrada com outra data). Só a partir do início do histórico.
export const baixasSemValidade = ({ baixas = [], ciclos = [], inicio = '' } = {}) => {
  if (!inicio) return []
  const lotes = new Map()
  for (const c of ciclos) (lotes.get(c.codigo) || lotes.set(c.codigo, []).get(c.codigo)).push(c)
  return (baixas || []).map(baixaRub).filter(b => b.codigo && b.vencimento && !b.cancelada && b.data >= somarDias(inicio, 3))
    .filter(b => !(lotes.get(b.codigo) || []).some(c => c.validade >= somarDias(b.data, -10) && c.validade <= somarDias(b.data, 3)))
    .sort((a, b) => b.data.localeCompare(a.data))
}

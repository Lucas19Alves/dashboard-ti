// Inteligência do painel: linha do tempo de cada item, diagnóstico de onde ele travou, perdas sem
// explicação, previsões e anomalias. Tudo são contas simples e explicáveis sobre os dados da própria
// loja (auditorias, fotos diárias do estoque, validades, não vinculados e listas do RUB). Cada resultado
// traz a evidência ("com base em …") e as previsões são conferidas depois (taxa de acerto).
// Nada sai do navegador.

import { diasEntre, hojeISO, somarDias } from '../data'
import { numero, reais } from '../formato'
import { rotuloUsuario } from '../colaboradores/usuario'

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0)
const ordenarFotos = fotos => [...(fotos || [])].filter(f => f?.data && Array.isArray(f.itens)).sort((a, b) => a.data.localeCompare(b.data))

// ---------- Movimento entre duas fotos do mesmo item ----------
// a e b: { e (estoque), d (dias sem venda), u (última compra) } em datas com `dias` de intervalo.
// - comprou: a última compra mudou (entrada de mercadoria);
// - vendeu: os dias sem venda não cresceram junto com o intervalo (houve venda no meio);
// - queda sem venda: o estoque caiu, sem compra e sem venda no intervalo (perda, troca, ajuste ou furto).
export const movimentoEntreFotos = (a, b, dias) => {
  const antes = num(a?.e)
  const depois = num(b?.e)
  const delta = depois - antes
  const comprou = (b?.u || '') !== (a?.u || '') && Boolean(b?.u)
  const dA = a?.d
  const dB = b?.d
  const temDias = dA !== null && dA !== undefined && dB !== null && dB !== undefined
  const semVenda = temDias && num(dB) > 0 && num(dB) >= num(dA) + dias
  const vendeu = temDias ? !semVenda : delta < 0
  return { antes, depois, delta, comprou, vendeu, semVenda, quedaSemVenda: !comprou && semVenda && delta < 0 ? -delta : 0 }
}

// Histórico de um código nas fotos: [{ data, e, d, u }] em ordem.
export const historicoNasFotos = (fotos, codigo) => {
  const linhas = []
  for (const f of ordenarFotos(fotos)) {
    const i = f.itens.find(x => x.c === codigo)
    if (i) linhas.push({ data: f.data, e: i.e, d: i.d, u: i.u })
  }
  return linhas
}

// ---------- Linha do tempo do item ----------
// Eventos em ordem decrescente de data: { data, tipo, grupo, titulo, detalhe, tom, futuro?, antes?, depois? }.
// tom: bom | ruim | alerta | neutro. grupo (para filtrar): estoque | auditoria | validade | outros.
// - Dias seguidos de venda viram um evento só ("Vendeu ~X entre … e …"), para os outros aparecerem.
// - Queda sem venda maior que FATOR_ATIPICO × o estoque de costume do item: "fora do normal", conferir.
// - ciclos: lotes de validade do item no histórico das validades (utils/estoque/historicoValidades.js);
//   sem histórico, as validades da lista atual. custo: custo unitário (valor das quedas e das sobras).
const dataBR = iso => String(iso || '').split('-').reverse().join('/')
const diasTexto = n => `${n} ${n === 1 ? 'dia' : 'dias'}`
// baixas: baixas do item no RUB (utils/acompanhamento, baixaRub); historicoTarefas: tarefas de validade do
// item com quem encerrou (tarefaRub). Sem o histórico, as tarefas abertas da lista (`tarefas`).
// ocorrencias: entrada e saída do item nas listas do RUB (falta na gôndola, estoque negativo, trânsito), com
// como e por quem saiu (utils/acompanhamento).
export const linhaDoTempo = ({ fotosItem = [], auditorias = [], validades = [], ciclos = [], naoVinculado = null, tarefas = [], historicoTarefas = [], baixas = [], ocorrencias = [], produto = null, custo = 0, hoje = hojeISO() } = {}) => {
  const ev = []
  const un = produto?.unidade ? ` ${String(produto.unidade).toLowerCase()}` : ''
  const qtd = v => `${numero(v, 3)}${un}`
  const valor = q => (custo > 0 && q > 0 ? ` ≈ ${reais(custo * q)}.` : '')
  // Entradas por local (RUB): o recebimento entra no trânsito e depois passa para a loja.
  for (const l of produto?.locaisForaDaVenda || []) {
    if (!l.ultimaEntrada) continue
    const transito = /^TS\b|tr[aâ]nsito/i.test(l.local)
    const resto = l.quantidade > 0 ? ` Hoje há ${numero(l.quantidade, 3)}${l.unidade ? ` ${l.unidade.toLowerCase()}` : ''} lá.` : ' Já saiu de lá.'
    if (/^LJ\b/i.test(l.local)) ev.push({ data: l.ultimaEntrada, tipo: 'entrada', grupo: 'estoque', titulo: 'Entrada na loja', detalhe: 'Última vez que entrou estoque disponível para venda.', tom: 'bom' })
    else ev.push({ data: l.ultimaEntrada, tipo: 'transito', grupo: 'estoque', titulo: transito ? 'Recebido (entrou no trânsito)' : `Entrou em ${l.local.replace(/^[A-Z]{2} - /, '')}`, detalhe: (transito ? 'Mercadoria recebida, ainda não liberada para a loja.' : 'Estoque guardado fora da venda.') + resto, tom: l.quantidade > 0 ? 'alerta' : 'neutro' })
  }
  const normal = Math.max(1, mediana(fotosItem.map(x => num(x.e))))
  for (let k = 1; k < fotosItem.length; k++) {
    const a = fotosItem[k - 1]
    const b = fotosItem[k]
    const dias = Math.max(1, diasEntre(a.data, b.data))
    const m = movimentoEntreFotos(a, b, dias)
    const base = { data: b.data, grupo: 'estoque', antes: m.antes, depois: m.depois }
    if (m.comprou) ev.push({ ...base, tipo: 'entrada', titulo: 'Entrada de mercadoria', detalhe: `${b.u ? `Compra de ${dataBR(b.u)}. ` : ''}${m.delta >= 0 ? `O estoque subiu ${qtd(m.delta)}.` : `Mesmo com a compra, o estoque caiu ${qtd(-m.delta)} (vendas ou saídas maiores que a entrada).`}`, tom: 'bom' })
    else if (m.quedaSemVenda > 0 && m.quedaSemVenda > FATOR_ATIPICO * normal) ev.push({ ...base, tipo: 'queda', titulo: 'Queda fora do normal', detalhe: `Caiu ${qtd(m.quedaSemVenda)} sem venda, mais de ${FATOR_ATIPICO}× o estoque de costume do item (${qtd(normal)}): pode ser estoque lançado errado e corrigido. Confira no RUB; fica fora das perdas.`, tom: 'alerta' })
    else if (m.quedaSemVenda > 0) ev.push({ ...base, tipo: 'queda', titulo: 'Saiu sem venda', detalhe: `Caiu ${qtd(m.quedaSemVenda)} sem venda nem compra no período: perda, troca, ajuste ou furto.${valor(m.quedaSemVenda)}`, tom: 'ruim', quantidade: m.quedaSemVenda })
    else if (m.vendeu && m.delta < 0) ev.push({ ...base, tipo: 'venda', titulo: 'Vendeu', quantidade: -m.delta, dias, desde: a.data, tom: 'neutro' })
    else if (m.delta > 0 && !m.comprou) ev.push({ ...base, tipo: 'ajuste', titulo: 'Estoque subiu sem compra', detalhe: `Subiu ${qtd(m.delta)}: devolução, transferência ou ajuste.`, tom: 'alerta' })
  }
  const SIT = { lido: ['Lido na gôndola', 'bom'], pendente: ['Não achado na gôndola (com estoque)', 'ruim'], lidoSemEstoque: ['Na gôndola, mas o sistema diz zero', 'alerta'], semEstoque: ['Sem estoque na auditoria', 'neutro'] }
  for (const h of auditorias) {
    const [titulo, tom] = SIT[h.situacao] || [h.situacao, 'neutro']
    ev.push({ data: h.data, tipo: 'auditoria', grupo: 'auditoria', titulo: `${h.tipo}: ${titulo}`, detalhe: `${h.local ? `Local ${h.local}` : 'Sem local'}${h.localLido ? `, achado em ${h.localLido}` : ''}${h.estoque !== undefined && h.estoque !== null ? `, estoque ${numero(h.estoque, 3)}` : ''}.`, tom, auditoriaId: h.auditoriaId })
  }
  if (ciclos.length) {
    // Histórico das validades: de onde veio e como terminou cada lote.
    for (const c of ciclos) {
      const u = c.unidade ? ` ${c.unidade.toLowerCase()}` : un
      const q = v => `${numero(v, 3)}${u}`
      const lote = `Lote de ${dataBR(c.validade)}`
      const aprox = c.estimado ? ' (estoque do produto: o RUB não trouxe a quantidade do lote)' : ''
      if (!c.desdeOInicio) ev.push({ data: c.primeira, tipo: 'validade', grupo: 'validade', titulo: `${lote} entrou na lista de validades`, detalhe: `${q(c.qtdInicial)}${aprox}.`, tom: 'neutro' })
      if (c.destino === 'ativo') ev.push({ data: c.validade, tipo: 'validade', grupo: 'validade', titulo: `${lote} vence`, detalhe: `Hoje há ${q(c.qtdUltima)} desse lote${aprox}.`, tom: 'alerta', futuro: c.validade > hoje })
      else if (c.destino === 'venceu') {
        const atraso = c.saiuEm ? diasEntre(c.validade, c.saiuEm) : 0
        const depois = c.retiradaPendente ? ` Ainda na lista ${diasTexto(c.diasVencido)} depois: retirada pendente.` : c.saiuEm ? ` Saiu da lista em ${dataBR(c.saiuEm)}${atraso > 1 ? `, ${diasTexto(atraso)} depois de vencer (retirada atrasada)` : ''}.` : ''
        ev.push({ data: c.validade, tipo: 'validade', grupo: 'validade', titulo: `${lote} venceu com ${q(c.sobra)} sobrando`, detalhe: `Chegou à validade com ${q(c.sobra)} de ${q(c.qtdMax)}${aprox}.${c.valorSobra ? ` Perda de ≈ ${reais(c.valorSobra)}.` : ''}${depois}`, tom: 'ruim' })
      } else if (c.incerto) ev.push({ data: c.saiuEm, tipo: 'validade', grupo: 'validade', titulo: `${lote} saiu da lista`, detalhe: 'Não houve foto das validades perto da data: não dá para saber se acabou antes ou se venceu e foi retirado.', tom: 'neutro' })
      else if (c.saiuEm) ev.push({ data: c.saiuEm, tipo: 'validade', grupo: 'validade', titulo: `${lote} acabou antes de vencer`, detalhe: `Saiu da lista ${diasTexto(Math.max(0, diasEntre(c.saiuEm, c.validade)))} antes da validade.`, tom: 'bom' })
    }
  } else {
    for (const v of validades) {
      if (!v._validadeISO) continue
      const futuro = v._validadeISO > hoje
      ev.push({ data: v._validadeISO, tipo: 'validade', grupo: 'validade', titulo: futuro ? 'Vence' : 'Venceu', detalhe: `${numero(v._estoque, 3)} un. com essa validade${v._local ? ` em ${v._local}` : ''}.`, tom: futuro ? 'alerta' : 'ruim', futuro })
    }
  }
  if (naoVinculado) {
    if (naoVinculado.primeiroVisto) ev.push({ data: naoVinculado.primeiroVisto, tipo: 'local', grupo: 'outros', titulo: 'Sem local no sistema', detalhe: naoVinculado.sugestao?.local ? `Local sugerido: ${naoVinculado.sugestao.local}.` : 'Sem sugestão de local.', tom: 'alerta' })
    if (naoVinculado.status === 'resolvido' && naoVinculado.resolvidoEm) ev.push({ data: naoVinculado.resolvidoEm, tipo: 'local', grupo: 'outros', titulo: 'Vinculado a um local', detalhe: 'Saiu da lista de não vinculados.', tom: 'bom' })
  }
  if (historicoTarefas.length) {
    for (const tarefa of historicoTarefas) {
      const t = { ...tarefa, usuario: tarefa.usuario ? rotuloUsuario(tarefa.usuario) : '' }
      const criada = `Pedida em ${dataBR(t.criada)}`
      if (t.encerrada) ev.push({ data: t.data, tipo: 'tarefa', grupo: 'validade', titulo: `Validade conferida${t.usuario ? ` por ${t.usuario}` : ''}`, detalhe: `${criada}, tarefa encerrada${t.hora ? ` às ${t.hora}` : ''}.`, tom: 'bom' })
      else if (t.cancelada) ev.push({ data: t.data, tipo: 'tarefa', grupo: 'validade', titulo: t.peloSistema ? 'Tarefa de validade cancelada pelo sistema' : `Tarefa de validade cancelada${t.usuario ? ` por ${t.usuario}` : ''}`, detalhe: `${criada}.`, tom: 'neutro' })
      else ev.push({ data: t.criada, tipo: 'tarefa', grupo: 'validade', titulo: 'Tarefa de validade aberta', detalhe: t.usuario ? `Com ${t.usuario}.` : 'Ainda sem responsável.', tom: 'alerta' })
    }
  } else {
    for (const t of tarefas) ev.push({ data: String(t.criada || '').slice(0, 10), tipo: 'tarefa', grupo: 'outros', titulo: `Tarefa de ${String(t.tipo || 'validade').toLowerCase()} aberta`, detalhe: `${t.situacao || 'Aberta'}${t.usuario && t.usuario !== '—' ? `, com ${t.usuario}` : ''}.`, tom: 'alerta' })
  }
  const LISTA = { faltaGondola: 'falta na gôndola (estoque só no depósito)', negativo: 'estoque negativo', transito: 'trânsito (recebido, ainda não liberado)' }
  for (const o of ocorrencias) {
    if (!LISTA[o.tipo]) continue
    ev.push({ data: o.abertaEm, tipo: 'lista', grupo: 'estoque', titulo: `Entrou na lista do RUB: ${LISTA[o.tipo]}`, detalhe: o.detalhe || 'Visto na atualização pelo RUB.', tom: 'alerta' })
    if (o.estado === 'resolvido') ev.push({ data: o.resolvidaEm, tipo: 'lista', grupo: 'estoque', titulo: `Saiu da lista: ${LISTA[o.tipo].replace(/ \(.*\)$/, '')}`, detalhe: `${o.como}${o.por ? ` (por ${rotuloUsuario(o.por)})` : ''}, ${o.dias === 1 ? '1 dia' : `${o.dias} dias`} depois.`, tom: 'bom' })
  }
  // Baixas registradas no RUB (movimentações internas): motivo, quanto, quem e o custo.
  for (const baixa of baixas) {
    if (baixa.cancelada || !baixa.data) continue
    const b = { ...baixa, usuario: baixa.usuario ? rotuloUsuario(baixa.usuario) : '' }
    ev.push({ data: b.data, tipo: 'baixa', grupo: 'estoque', titulo: b.entrada ? `Recuperação registrada (${b.motivo.toLowerCase()})` : `Baixa: ${b.motivo.toLowerCase()}`, detalhe: `${qtd(b.quantidade)}${b.usuario ? ` por ${b.usuario}` : ''}, requisição ${b.requisicao}${b.custo ? `, custo de ${reais(b.custo)}` : ''}.`, tom: b.entrada ? 'neutro' : 'ruim' })
  }
  const ordem = ev.filter(e => e.data).sort((a, b) => b.data.localeCompare(a.data) || (a.futuro ? -1 : 1))
  // Vendas seguidas viram uma linha só: junta enquanto não houver outro movimento de estoque (entrada,
  // queda, ajuste) no meio; auditorias e validades no período não separam.
  const saida = []
  let venda = null
  for (const e of ordem) {
    if (e.tipo === 'venda' && venda) {
      venda.quantidade += e.quantidade
      venda.desde = e.desde
      venda.antes = e.antes
      venda.vezes = (venda.vezes || 1) + 1
      continue
    }
    if (e.tipo === 'venda') { venda = { ...e }; saida.push(venda); continue }
    if (e.grupo === 'estoque') venda = null
    saida.push(e)
  }
  for (const e of saida) {
    if (e.tipo !== 'venda') continue
    e.dias = Math.max(1, diasEntre(e.desde, e.data))
    const porDia = e.quantidade / e.dias
    e.detalhe = e.vezes > 1
      ? `Cerca de ${qtd(e.quantidade)} de ${dataBR(e.desde).slice(0, 5)} a ${dataBR(e.data).slice(0, 5)} (${diasTexto(e.dias)}, ≈ ${numero(porDia, 1)} por dia).`
      : `Cerca de ${qtd(e.quantidade)} em ${diasTexto(e.dias)}.`
  }
  return saida
}

// ---------- Venda diária e cobertura de um item ----------
// Pela queda do estoque entre fotos seguidas em que houve venda e não houve compra.
export const vendaDiaria = (fotosItem) => {
  let vendido = 0
  let dias = 0
  for (let k = 1; k < fotosItem.length; k++) {
    const a = fotosItem[k - 1]
    const b = fotosItem[k]
    const intervalo = diasEntre(a.data, b.data)
    if (intervalo <= 0) continue
    const m = movimentoEntreFotos(a, b, intervalo)
    if (m.comprou || m.quedaSemVenda) continue
    dias += intervalo
    if (m.delta < 0) vendido += -m.delta
  }
  return { venda: dias ? vendido / dias : null, dias }
}

// ---------- Diagnóstico: onde o item travou ----------
// Regras explicáveis; cada uma devolve { regra, titulo, detalhe, acao, gravidade (1-3) }.
// ctx: { t (estoque total do item), r (índice das auditorias), fotosItem, validades, naoVinculado,
//        faltaGondola (Set de códigos), negativo (Set), hoje }
export const diagnosticoDoItem = (ctx) => {
  const { t = null, r = null, fotosItem = [], validades = [], naoVinculado = null, faltaGondola = new Set(), negativo = new Set(), hoje = hojeISO() } = ctx || {}
  const codigo = t?.codigo || r?.codigo || naoVinculado?.codigo
  const transito = num(t?.transito)
  const estoque = t ? num(t.estoque) : num(r?.estoque)
  const diasSemVenda = t?.diasSemVenda ?? r?.diasSemVenda ?? null
  const ultimaCompra = t?.ultimaCompra || r?.ultimaCompra || ''
  const lista = []
  const add = (regra, titulo, detalhe, acao, gravidade) => lista.push({ regra, titulo, detalhe, acao, gravidade })
  const { venda } = vendaDiaria(fotosItem)
  const diasDesdeCompra = ultimaCompra && /^\d{4}-\d{2}-\d{2}/.test(ultimaCompra) ? diasEntre(ultimaCompra.slice(0, 10), hoje) : null

  if (transito > 0) {
    const dias = t.entradaTransito ? Math.max(0, diasEntre(t.entradaTransito, hoje)) : null
    const quanto = `${numero(transito, 3)}${t.unidade ? ` ${String(t.unidade).toLowerCase()}` : ''}`
    if (dias === null || dias >= 1) add('parado-no-transito', 'Recebido e parado no trânsito', `${quanto} em trânsito${dias !== null ? ` desde ${t.entradaTransito.split('-').reverse().join('/')} (${dias} dia(s))` : ''}: já chegou, mas não está disponível para venda.`, 'Conferir o recebimento e liberar para a loja.', estoque > 0 && !faltaGondola.has(codigo) ? 2 : 3)
    else add('chegou-hoje', 'Chegou hoje (em trânsito)', `${quanto} recebidos hoje, ainda no trânsito.`, 'Liberar para a loja assim que conferir.', 1)
  }
  const outros = (t?.locaisForaDaVenda || []).filter(l => l.quantidade > 0 && !/^LJ\b|^TS\b|tr[aâ]nsito/i.test(l.local))
  if (outros.length) add('fora-da-venda', 'Estoque fora da venda', outros.map(l => `${numero(l.quantidade, 3)} em ${l.local.replace(/^[A-Z]{2} - /, '')}`).join(', ') + '.', 'Dar destino: devolver a troca, liberar a reserva ou resolver o recall.', 1)
  if (negativo.has(codigo)) add('negativo', 'Estoque negativo no sistema', `O sistema mostra ${numero(estoque, 3)}.`, 'Conferir a contagem e ajustar no RUB.', 3)
  if (r?.situacao === 'lidoSemEstoque') add('gondola-sem-sistema', 'Na gôndola, mas o sistema diz zero', `Lido em ${r.ultimaLeitura?.split('-').reverse().join('/') || '—'} com estoque zerado${r.semEstoqueVezes > 1 ? ` (${r.semEstoqueVezes} auditorias seguidas)` : ''}.`, 'Lançar a nota de entrada ou ajustar o estoque.', 3)
  if (estoque > 0 && faltaGondola.has(codigo)) {
    if (diasDesdeCompra !== null && diasDesdeCompra <= 7) add('chegou-nao-subiu', 'Chegou e não subiu para a gôndola', `Entrou há ${diasDesdeCompra} dia(s); o estoque está todo no depósito.`, 'Abastecer a gôndola.', 3)
    else add('so-deposito', 'Estoque só no depósito', 'Tem estoque, mas nada na área de venda.', 'Abastecer a gôndola.', venda > 0 ? 3 : 2)
  }
  if (estoque > 0 && r?.situacao === 'pendente' && !faltaGondola.has(codigo)) {
    const semLeitura = r.ultimaLeitura ? diasEntre(r.ultimaLeitura, hoje) : null
    if (diasSemVenda !== null && diasSemVenda >= 30) add('estoque-fantasma', 'Estoque que provavelmente não existe', `Sem venda há ${diasSemVenda} dias e ${r.ultimaLeitura ? `sem leitura há ${semLeitura} dias` : 'nunca lido'}.`, 'Contar o físico e ajustar o estoque.', 3)
    else add('nao-achado', 'Não achado na gôndola', `${r.seguidasSemLeitura || 1} auditoria(s) seguidas sem leitura${venda > 0 ? ', e continua vendendo' : ''}.`, venda > 0 ? 'Procurar no depósito e em outros locais e repor.' : 'Procurar no depósito e em outros locais.', 2)
  }
  const perda = fotosItem.length > 1 ? perdaSemExplicacaoDoItem(fotosItem) : 0
  if (perda > 0) add('saida-sem-venda', 'Saiu estoque sem venda', `${numero(perda, 3)} saíram sem venda e sem compra nas fotos do estoque.`, 'Conferir se houve perda, troca ou furto não registrados.', 2)
  if (venda > 0 && estoque > 0) {
    const cobertura = estoque / venda
    if (cobertura <= 3 && !(diasDesdeCompra !== null && diasDesdeCompra <= 1)) add('vai-faltar', 'Vai faltar em breve', `Vende ~${numero(venda, 1)}/dia e tem ${numero(estoque, 3)}: dura ~${numero(cobertura, 1)} dia(s).`, 'Confirmar o pedido ou a transferência.', 2)
    const proxima = [...validades].filter(v => v._validadeISO >= hoje && num(v._estoque) > 0).sort((a, b) => a._validadeISO.localeCompare(b._validadeISO))[0]
    if (proxima) {
      const diasAte = Math.max(0, diasEntre(hoje, proxima._validadeISO))
      const sobra = Math.min(estoque, num(proxima._estoque)) - venda * diasAte
      if (sobra > 0.5) add('vence-antes', 'Vai vencer antes de vender', `Vence em ${diasAte} dia(s); no ritmo atual sobram ~${numero(sobra, 0)} un.`, 'Rebaixar ou expor na frente agora.', diasAte <= 7 ? 3 : 2)
    }
  }
  if (estoque > 0 && diasSemVenda !== null && diasSemVenda >= 60 && !lista.some(l => l.regra === 'estoque-fantasma')) add('parado', 'Parado', `Sem venda há ${diasSemVenda} dias.`, 'Melhorar a exposição, rebaixar ou suspender o pedido.', 1)
  if (naoVinculado && naoVinculado.status !== 'resolvido') add('sem-local', 'Sem local no sistema', naoVinculado.sugestao?.local ? `Local sugerido: ${naoVinculado.sugestao.local}.` : 'Sem sugestão de local.', 'Vincular a um local no RUB.', 2)
  return lista.sort((a, b) => b.gravidade - a.gravidade)
}

// Etapa do item no caminho trânsito → depósito → gôndola → venda.
export const etapaDoItem = ({ t = null, r = null, faltaGondola = new Set(), naoVinculado = null } = {}) => {
  const codigo = t?.codigo || r?.codigo
  const estoque = t ? num(t.estoque) : num(r?.estoque)
  if (naoVinculado && naoVinculado.status !== 'resolvido') return { etapa: 'sem-local', rotulo: 'Sem local' }
  if (!(estoque > 0) && num(t?.transito) > 0) return { etapa: 'transito', rotulo: 'Em trânsito (recebido)' }
  if (!(estoque > 0)) return { etapa: 'sem-estoque', rotulo: 'Sem estoque' }
  if (faltaGondola.has(codigo)) return { etapa: 'deposito', rotulo: 'No depósito' }
  if (r?.situacao === 'lido') return { etapa: 'gondola', rotulo: 'Na gôndola' }
  if (r?.situacao === 'pendente') return { etapa: 'nao-achado', rotulo: 'Não achado' }
  return { etapa: 'estoque', rotulo: 'Em estoque' }
}

// ---------- Perda sem explicação ----------
export const perdaSemExplicacaoDoItem = (fotosItem) => {
  let total = 0
  for (let k = 1; k < fotosItem.length; k++) {
    const dias = diasEntre(fotosItem[k - 1].data, fotosItem[k].data)
    if (dias > 0) total += movimentoEntreFotos(fotosItem[k - 1], fotosItem[k], dias).quedaSemVenda
  }
  return total
}

// Queda atípica: maior que FATOR_ATIPICO × o estoque normal do item no período (mediana das fotos). É o
// caso de estoque lançado errado e corrigido depois (ex.: 8 latas que viram 8.439 e voltam a 8): sai do
// estoque, mas não é perda; fica marcada para conferir e fora do valor.
export const FATOR_ATIPICO = 10
const mediana = (valores) => {
  const v = valores.filter(x => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return 0
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

// Todos os itens: quedas de estoque sem venda e sem compra nas fotos (a partir de `desde`).
// custos: Map código → custo unitário. Devolve itens ordenados pelo valor; `atipica` guarda a quantidade
// das quedas atípicas (fora de `quantidade` e do valor) e `conferir` marca o item que teve alguma.
// baixas: Map código → baixas do RUB (utils/acompanhamento, baixasPorProduto). A queda coberta por uma baixa
// registrada entre as duas fotos (avaria, vencimento, consumo...) não é perda sem explicação;
// `registrada` guarda quanto foi descontado.
export const perdasSemExplicacao = ({ fotos = [], custos = new Map(), desde = '', baixas = new Map() } = {}) => {
  const ordem = ordenarFotos(fotos).filter(f => !desde || f.data >= desde)
  const estoques = new Map()
  for (const foto of ordem) for (const i of foto.itens) (estoques.get(i.c) || estoques.set(i.c, []).get(i.c)).push(num(i.e))
  const normal = new Map([...estoques].map(([c, lista]) => [c, Math.max(1, mediana(lista))]))
  const porCodigo = new Map()
  for (let k = 1; k < ordem.length; k++) {
    const antes = ordem[k - 1]
    const depois = ordem[k]
    const dias = diasEntre(antes.data, depois.data)
    if (dias <= 0) continue
    const mapa = new Map(antes.itens.map(i => [i.c, i]))
    for (const b of depois.itens) {
      const a = mapa.get(b.c)
      if (!a) continue
      const queda = movimentoEntreFotos(a, b, dias).quedaSemVenda
      if (!(queda > 0)) continue
      const registrada = (baixas.get(b.c) || []).filter(x => !x.entrada && x.data > antes.data && x.data <= depois.data).reduce((s, x) => s + num(x.quantidade), 0)
      const q = queda - registrada
      if (!(q > 0)) continue
      const r = porCodigo.get(b.c) || { codigo: b.c, setor: b.s || '', quantidade: 0, atipica: 0, registrada: 0, vezes: 0, ultima: '' }
      r.registrada += Math.min(queda, registrada)
      if (q > FATOR_ATIPICO * (normal.get(b.c) || 1)) r.atipica += q
      else r.quantidade += q
      r.vezes++
      r.ultima = depois.data
      porCodigo.set(b.c, r)
    }
  }
  return [...porCodigo.values()].map(r => ({ ...r, conferir: r.atipica > 0, valor: (custos.get(r.codigo) || 0) * r.quantidade, custoConhecido: custos.has(r.codigo) })).sort((a, b) => b.valor - a.valor || b.quantidade - a.quantidade)
}

// ---------- Previsões ----------
// Vai faltar: itens com venda e cobertura de até `dias`. giro: linhas de giroDosItens (historicoEstoque).
export const previsaoVaiFaltar = (giro, { dias = 3 } = {}) => (giro || [])
  .filter(g => g.venda > 0 && g.cobertura !== null && g.cobertura <= dias && g.diasObservados >= 7)
  .map(g => ({ codigo: g.codigo, produto: g.produto, setor: g.setor, estoque: g.estoque, unidade: g.unidade, venda: g.venda, cobertura: g.cobertura, zeraEm: g.zeraEm }))

// Vence antes de vender: validade mais próxima × venda diária, para itens que vendem.
// vendas: Map código → venda por dia (das fotos). estoques: Map código → { estoque, unidade } do
// estoque total, na mesma unidade da venda (a planilha de validades traz itens de peso em gramas).
// Sem venda o item não entra aqui (é o alerta "vence e não vende"); validade só até `horizonte` dias.
export const previsaoVenceAntes = ({ validades = [], vendas = new Map(), estoques = new Map(), custos = new Map(), hoje = hojeISO(), horizonte = 30 } = {}) => {
  const proxima = new Map() // código → validade mais próxima ainda não vencida
  for (const v of validades) {
    const codigo = String(v._codigo ?? '').trim()
    if (!codigo || !v._validadeISO || v._validadeISO <= hoje) continue // validade hoje já é vencida (regra do RUB)
    const atual = proxima.get(codigo)
    if (!atual || v._validadeISO < atual._validadeISO) proxima.set(codigo, v)
  }
  const linhas = []
  for (const [codigo, v] of proxima) {
    const venda = vendas.get(codigo)
    if (!(venda > 0)) continue
    const dias = diasEntre(hoje, v._validadeISO)
    if (dias > horizonte) continue
    const base = estoques.get(codigo)
    // Com o lote conhecido (RUB), só a quantidade daquela validade; senão, o estoque do produto.
    const estoque = v._qtdLoteConhecida ? num(v._estoque) : base ? num(base.estoque) : num(v._estoque)
    if (!(estoque > 0)) continue
    const sobra = estoque - venda * dias
    if (sobra <= 0 || sobra < venda) continue // sobra menor que um dia de venda é ruído
    linhas.push({ codigo, produto: v._produto, setor: v._setor, unidade: (v._qtdLoteConhecida && v._unidadeLote) || base?.unidade || '', loteConhecido: Boolean(v._qtdLoteConhecida), validade: v._validadeISO, dias, estoque, venda, sobra, valor: (custos.get(codigo) || 0) * sobra })
  }
  return linhas.sort((a, b) => a.dias - b.dias || b.valor - a.valor)
}

// Perda do mês: ritmo das baixas do mês até hoje, projetado até o fim do mês, comparado com os 30 dias anteriores.
// baixas: [{ inicio (AAAA-MM-DD), custo }]
export const previsaoPerdaDoMes = (baixas, hoje = hojeISO()) => {
  const mes = hoje.slice(0, 7)
  const doMes = (baixas || []).filter(b => String(b.inicio || '').startsWith(mes))
  const ate = doMes.reduce((s, b) => s + num(b.custo), 0)
  const dia = Number(hoje.slice(8, 10))
  const [ano, m] = mes.split('-').map(Number)
  const diasNoMes = new Date(Date.UTC(ano, m, 0)).getUTCDate()
  const projetado = dia ? (ate / dia) * diasNoMes : 0
  const anteriores = (baixas || []).filter(b => b.inicio && b.inicio < `${mes}-01` && b.inicio >= somarDias(`${mes}-01`, -30)).reduce((s, b) => s + num(b.custo), 0)
  return { mes, ate, projetado, diasPassados: dia, diasNoMes, anteriores30: anteriores, baixas: doMes.length, confiavel: dia >= 7 && doMes.length >= 5 }
}

// Próxima auditoria por setor: média das últimas `janela` auditorias do tipo, com tendência.
// auditorias: válidas, com analise.porSetor { lidos, pendentes, comProblema }.
export const previsaoProximaAuditoria = (auditorias, { tipo = 'Presença', janela = 4, meta = 3 } = {}) => {
  const lista = (auditorias || []).filter(a => a?.tipo === tipo && a.analise?.porSetor).sort((a, b) => String(a.data).localeCompare(String(b.data))).slice(-janela)
  if (lista.length < 3) return []
  const porSetor = new Map()
  for (const a of lista) {
    for (const [setor, d] of Object.entries(a.analise.porSetor)) {
      const total = num(d.lidos) + num(d.pendentes)
      if (!total) continue
      const p = (num(d.pendentes) / total) * 100
      const s = porSetor.get(setor) || []
      s.push(p)
      porSetor.set(setor, s)
    }
  }
  const linhas = []
  for (const [setor, serie] of porSetor) {
    if (serie.length < 3) continue
    const n = serie.length
    const mx = (n - 1) / 2
    const my = serie.reduce((s, v) => s + v, 0) / n
    const sxx = serie.reduce((s, _, i) => s + (i - mx) ** 2, 0)
    const inclinacao = sxx ? serie.reduce((s, v, i) => s + (i - mx) * (v - my), 0) / sxx : 0
    const previsto = Math.max(0, my + inclinacao * (n - mx))
    linhas.push({ setor, previsto, ultimo: serie.at(-1), media: my, tendencia: inclinacao > 0.5 ? 'piorando' : inclinacao < -0.5 ? 'melhorando' : 'estável', acimaDaMeta: previsto > meta, auditorias: n })
  }
  return linhas.sort((a, b) => b.previsto - a.previsto)
}

// ---------- Conferência das previsões (taxa de acerto) ----------
// Cada previsão guardada: { id, tipo, codigo, feitaEm, alvo (data), dados }.
// Conferida com as fotos do estoque:
// - vai-faltar: acertou se o estoque zerou até 2 dias depois do alvo; errou se, passado isso, ainda há
//   estoque sem ter havido compra; senão, aguarda.
// - vence-antes: acertou se na data da validade ainda havia estoque; errou se zerou antes.
export const conferirPrevisao = (p, fotosItem, hoje = hojeISO()) => {
  if (!p || !fotosItem?.length) return 'aguardando'
  const depois = fotosItem.filter(f => f.data > p.feitaEm)
  if (p.tipo === 'vai-faltar') {
    const limite = somarDias(p.alvo, 2)
    const zerou = depois.find(f => f.data <= limite && num(f.e) <= 0)
    if (zerou) return 'acertou'
    if (hoje <= limite) return 'aguardando'
    const comprou = depois.some(f => f.data <= limite && (f.u || '') !== (p.dados?.ultimaCompra || ''))
    if (comprou) return 'anulada'
    const aposLimite = depois.find(f => f.data > limite)
    return aposLimite && num(aposLimite.e) > 0 ? 'errou' : 'aguardando'
  }
  if (p.tipo === 'vence-antes') {
    if (hoje < p.alvo) {
      const zerouAntes = depois.find(f => f.data < p.alvo && num(f.e) <= 0)
      return zerouAntes ? 'errou' : 'aguardando'
    }
    const naData = [...fotosItem].filter(f => f.data <= p.alvo).at(-1)
    if (!naData || naData.data <= p.feitaEm) return 'aguardando'
    return num(naData.e) > 0 ? 'acertou' : 'errou'
  }
  return 'aguardando'
}

export const taxaDeAcerto = (resultados) => {
  const porTipo = {}
  for (const { tipo, resultado } of resultados || []) {
    const t = porTipo[tipo] || (porTipo[tipo] = { acertou: 0, errou: 0, aguardando: 0, anulada: 0 })
    t[resultado] = (t[resultado] || 0) + 1
  }
  for (const t of Object.values(porTipo)) {
    const conferidas = t.acertou + t.errou
    t.conferidas = conferidas
    t.taxa = conferidas ? t.acertou / conferidas : null
    t.confianca = conferidas < 10 ? 'poucos dados' : t.taxa >= 0.75 ? 'alta' : t.taxa >= 0.5 ? 'média' : 'baixa'
  }
  return porTipo
}

// ---------- Anomalias ----------
// Valor atual fora do normal: acima da média + 2 desvios das `minimo`+ anteriores (e com diferença relevante).
const foraDoNormal = (anteriores, atual, { minimo = 4, folga = 0 } = {}) => {
  if (anteriores.length < minimo) return null
  const m = anteriores.reduce((s, v) => s + v, 0) / anteriores.length
  const dp = Math.sqrt(anteriores.reduce((s, v) => s + (v - m) ** 2, 0) / anteriores.length)
  const limite = m + Math.max(2 * dp, folga)
  return atual > limite ? { media: m, desvio: dp, limite } : null
}

// Setores com % pendente fora do normal na última auditoria do tipo.
export const anomaliasDeSetor = (auditorias, { tipo = 'Presença' } = {}) => {
  const lista = (auditorias || []).filter(a => a?.tipo === tipo && a.analise?.porSetor).sort((a, b) => String(a.data).localeCompare(String(b.data)))
  if (lista.length < 5) return []
  const ultima = lista.at(-1)
  const anteriores = lista.slice(-9, -1)
  const pct = (d) => { const t = num(d?.lidos) + num(d?.pendentes); return t ? (num(d?.pendentes) / t) * 100 : null }
  const linhas = []
  for (const [setor, d] of Object.entries(ultima.analise.porSetor)) {
    const atual = pct(d)
    if (atual === null) continue
    const serie = anteriores.map(a => pct(a.analise.porSetor[setor])).filter(v => v !== null)
    const f = foraDoNormal(serie, atual, { folga: 2 })
    if (f) linhas.push({ setor, atual, media: f.media, auditoriaId: ultima.id, data: String(ultima.data).slice(0, 10) })
  }
  return linhas.sort((a, b) => (b.atual - b.media) - (a.atual - a.media))
}

// Perdas da última semana fora do normal em relação às semanas anteriores (das baixas).
export const anomaliaDePerdas = (baixas, hoje = hojeISO()) => {
  const semana = (inicioRel) => (baixas || []).filter(b => b.inicio > somarDias(hoje, -(inicioRel + 7)) && b.inicio <= somarDias(hoje, -inicioRel)).reduce((s, b) => s + num(b.custo), 0)
  const atual = semana(0)
  const anteriores = [7, 14, 21].map(semana)
  if (anteriores.every(v => v === 0)) return null
  const media = anteriores.reduce((s, v) => s + v, 0) / anteriores.length
  return atual > media * 1.8 && atual - media > 200 ? { atual, media } : null
}

// ---------- Textos curtos (para os cartões de inteligência) ----------
export const textos = { fmt: numero, real: reais }

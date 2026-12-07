/* Coletor do RUB para o painel da loja (protocolo em src/rub/protocolo.js).
   Roda DENTRO da página do RUB já logada, carregado pelo botão de atalho "Atualizar painel".
   Só lê: abre telas, lista registros e gera os mesmos relatórios/planilhas dos botões do RUB.
   Nunca chama ações que alteram dados (encerrar auditoria, gerar tarefa/etiqueta, vincular...).
   O painel decide o que buscar; aqui só se busca e se entrega por postMessage. */
(function () {
  'use strict'
  // Sobe sempre que o coletor passa a entender pedidos novos: o painel recusa um coletor de outra versão.
  var PROTOCOLO = 8
  var script = document.currentScript
  var PAINEL = (script && script.getAttribute('data-painel')) || (script && new URL(script.src).origin) || ''

  // Clicou no botão de atalho de novo nesta mesma aba: reaproveita o coletor que já está rodando se for
  // desta versão; um de versão anterior é parado e substituído por este. Os anteriores à versão 2 não
  // sabem parar: aí é preciso recarregar a página do RUB.
  if (window.__coletorRUB) {
    if (window.__coletorRUB.versao === PROTOCOLO) { window.__coletorRUB.reativar(); return }
    if (window.__coletorRUB.parar) window.__coletorRUB.parar()
    else { alert('O painel foi atualizado. Recarregue esta página do RUB (F5) e clique no botão de atalho de novo.'); return }
  }

  var estado = {
    token: null,
    alvo: null,
    config: { diasAuditorias: 14, intervaloMinutos: 30, diasMovimentacoes: 30, diasTarefas: 7, diasTarefasAlteradas: 3 },
    rodando: false,
    parado: false,
    timer: null,
    proxima: null,
    ultima: null,
    esperas: []
  }

  // ---------- Sessão: o RUB guarda o login só na memória e o renova a cada 5 s ----------
  var P = XMLHttpRequest.prototype
  var setHeaderOriginal = P.setRequestHeader
  P.setRequestHeader = function (k, v) {
    if (/^authorization$/i.test(k) && v) estado.token = v
    return setHeaderOriginal.apply(this, arguments)
  }

  var SEM_ACESSO = /acesso negado|sem acesso|sem permiss|n[ãa]o (tem|possui) (acesso|permiss)|permiss[ãa]o|n[ãa]o autorizad|forbidden|\b403\b|programa inv[áa]lido/i
  function ErroColeta (mensagem, tipo) { var e = new Error(mensagem); e.tipo = tipo || 'geral'; return e }
  var esperar = function (ms) { return new Promise(function (r) { setTimeout(r, ms) }) }

  async function garantirToken () {
    for (var i = 0; i < 60 && !estado.token; i++) await esperar(250)
    if (!estado.token) throw ErroColeta('Não achei a sessão do RUB. Entre no RUB e clique no botão de atalho de novo.', 'sessao')
  }

  // Até MAX_PEDIDOS pedidos ao RUB ao mesmo tempo (o resto espera a vez): mais rápido sem sobrecarregar.
  var MAX_PEDIDOS = 6
  var emCurso = 0
  var naFila = []
  function pegarVaga () {
    if (emCurso < MAX_PEDIDOS) { emCurso++; return Promise.resolve() }
    return new Promise(function (r) { naFila.push(r) })
  }
  function soltarVaga () { var proximo = naFila.shift(); if (proximo) proximo(); else emCurso-- }
  // Roda fn em cada item da lista, n de cada vez. Um erro para de pegar itens novos e é repassado.
  async function emParalelo (lista, n, fn) {
    var i = 0
    var erro = null
    var trabalhar = async function () {
      while (!erro && i < lista.length) {
        var k = i++
        try { await fn(lista[k], k) } catch (e) { erro = erro || e }
      }
    }
    var trabalhadores = []
    for (var t = 0; t < Math.min(n, lista.length); t++) trabalhadores.push(trabalhar())
    await Promise.all(trabalhadores)
    if (erro) throw erro
  }

  // Texto de um aviso do RUB: vem em `message` ou, nos avisos em janela, em `messageDef.message`
  // (ex.: "(RUB-002) Relatório não possui dados").
  var textoAviso = function (x) { return String((x && (x.message || (x.messageDef && x.messageDef.message))) || '') }
  async function req (caminho, corpo) {
    await pegarVaga()
    try { return await reqDireto(caminho, corpo) } finally { soltarVaga() }
  }
  async function reqDireto (caminho, corpo) {
    var controle = new AbortController()
    var limite = setTimeout(function () { controle.abort() }, 5 * 60 * 1000)
    try {
      var headers = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', Authorization: estado.token }
      if (corpo !== undefined) headers['Content-Type'] = 'application/json;charset=utf-8'
      var r = await fetch('/rest/' + caminho, { method: 'POST', headers: headers, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: controle.signal })
      var j = await r.json()
      if (Array.isArray(j) && j.some(function (x) { return x.tipo === 'LOGOUT' || (x.tipo === 'ERROR' && /401|sess/i.test(String(x.error))) })) {
        throw ErroColeta('A sessão do RUB expirou. Entre no RUB de novo e clique no botão de atalho.', 'sessao')
      }
      var erro = Array.isArray(j) && j.find(function (x) { return x.tipo === 'ERROR' })
      if (erro) {
        var textoErro = String(erro.error || erro.code || 'erro')
        // Níveis de usuário: o RUB nega telas e ações para quem não tem permissão.
        if (SEM_ACESSO.test(textoErro)) throw ErroColeta('Seu usuário do RUB não tem acesso (' + textoErro + ').', 'acesso')
        throw ErroColeta('O RUB recusou um pedido (' + textoErro + ').')
      }
      var negado = Array.isArray(j) && j.find(function (x) { return x.tipo === 'MESSAGE' && SEM_ACESSO.test(textoAviso(x)) })
      if (negado) throw ErroColeta('Seu usuário do RUB não tem acesso (' + textoAviso(negado) + ').', 'acesso')
      return j
    } catch (e) {
      if (e.name === 'AbortError') throw ErroColeta('O RUB demorou demais para responder.')
      throw e
    } finally { clearTimeout(limite) }
  }

  // ---------- Telas (programas) do RUB ----------
  function acharPagina (start, nome) {
    var achada = null
    var visitar = function (pd) { if (achada || !pd) return; if (pd.pageName === nome) { achada = pd; return } (pd.details || []).forEach(function (d) { visitar(d.pageDef) }) }
    start.filter(function (x) { return x.tipo === 'PAGE_DEF' }).forEach(function (x) { visitar(x.pageDef) })
    return achada
  }
  // Abrir várias telas no mesmo instante faz o RUB voltar sem a tela (resposta vazia, que virava um falso
  // "sem acesso"; ex.: as 5 faixas do estoque). As telas abrem uma de cada vez; o que se pede nelas
  // depois continua em paralelo. Sem a tela depois de 3 tentativas, o usuário não tem acesso.
  var filaAbrir = Promise.resolve()
  function abrir (nome) {
    var vez = filaAbrir.then(function () { return abrirAgora(nome) })
    filaAbrir = vez.catch(function () {})
    return vez
  }
  async function abrirAgora (nome) {
    for (var tentativa = 1; ; tentativa++) {
      var start = await req('program/start/' + nome)
      var info = Array.isArray(start) && start.find(function (x) { return x.tipo === 'PROGRAM_START' })
      if (info) {
        var raiz = start.find(function (x) { return x.tipo === 'PAGE_DEF' && x.uuid === 'ROOT' })
        return { nome: nome, pid: info.info.programID, start: start, raiz: raiz && raiz.pageDef.pageName }
      }
      if (tentativa >= 3) throw ErroColeta('Seu usuário do RUB não abre a tela ' + nome + '.', 'acesso')
      await esperar(600 * tentativa)
    }
  }
  // A mesma tela serve a várias partes do ciclo; guarda a promessa para abrir uma vez só.
  function programa (ctx, chave, nome) { return ctx.progs[chave] || (ctx.progs[chave] = abrir(nome)) }
  var filtro = function (name, type, operator, value) { return { name: name, type: type, operator: operator, value: value, listValues: null, label: name } }
  var limparLinha = function (linha, campos) {
    var out = {}
    Object.keys(linha).forEach(function (k) { if (k.indexOf(':') === -1 && (!campos || campos.has(k))) out[k] = linha[k] })
    return out
  }
  // Lista em JSON: só as colunas da tela (+ extras), sem os campos de apresentação.
  async function listar (prog, pagina, opcoes) {
    opcoes = opcoes || {}
    var filterData = {}
    prog.start.filter(function (x) { return x.tipo === 'FILTER_DATA' }).forEach(function (f) { filterData[f.uuid === 'ROOT' ? prog.raiz : f.uuid] = f.filterData })
    filterData[pagina] = opcoes.filtros || filterData[pagina] || []
    var pd = acharPagina(prog.start, pagina)
    var columns = {}
    var campos = new Set(opcoes.extras || [])
    // Tela aberta sem a definição desta página: vêm todos os campos (cortar deixaria só os extras).
    var todos = opcoes.todosCampos || !pd
    ;((pd && pd.columnDefs) || []).forEach(function (c) { columns[c.fieldName] = true; campos.add(c.fieldName) })
    ;((pd && pd.keyFields) || []).forEach(function (c) { campos.add(c) })
    var od = prog.start.find(function (x) { return x.tipo === 'ORDER_DATA' && (x.uuid === 'ROOT' ? prog.raiz === pagina : x.uuid === pagina) })
    var ordem = opcoes.ordem || (od && od.orderData && od.orderData[0] ? od.orderData[0].order + (od.orderData[0].desc ? ' desc' : '') : null)
    var pai = opcoes.pai ? Object.assign({}, opcoes.pai, { $LIST: [opcoes.pai] }) : {}
    var j = await req('program/' + prog.pid + '/' + encodeURIComponent(pagina) + '/data', { data: pai, rowCount: opcoes.limite || 100000, order: ordem, filterData: filterData, columns: columns })
    var ld = j.find(function (x) { return x.tipo === 'LIST_DATA' })
    return ((ld && ld.rows) || []).map(function (r) { return limparLinha(r, todos ? null : campos) })
  }
  // Ação que gera planilha: o RUB devolve um link de uso único; baixa na memória (sem janela de download).
  async function gerarPlanilha (caminho, corpo) {
    var j = await req(caminho, corpo)
    var ext = j.find(function (x) { return x.tipo === 'EXTERNAL' })
    if (!ext) {
      var m = j.find(function (x) { return textoAviso(x) })
      var texto = textoAviso(m)
      // Nada para gerar (ex.: nenhum item não vinculado): planilha vazia, não erro.
      if (/n[ãa]o possui dados|RUB-002/i.test(texto)) return null
      throw ErroColeta(texto || 'O RUB não gerou a planilha.')
    }
    var r = await fetch('/rest/' + ext.url)
    if (!r.ok) throw ErroColeta('Não consegui baixar a planilha do RUB (' + r.status + ').')
    return r.arrayBuffer()
  }

  var dataBR = function (d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() }
  var diasAtras = function (n) { var d = new Date(); d.setDate(d.getDate() - n); return d }
  var hora = function (d) { return d ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : '' }

  // ---------- Resumo (rápido): loja, auditorias e quadros do Dashboard ----------
  var PROGRAMAS_AUDITORIA = { presenca: 'AUDPRES_OP_AUDPRESENCA', etiqueta: 'AUDETQ_OP_AUDETQ' }
  async function montarResumo (ctx) {
    var app = await req('app', {})
    var appDef = (app.find(function (x) { return x.tipo === 'APP' }) || {}).appDef || {}
    var desde = dataBR(diasAtras(ctx.config.diasAuditorias))
    var auditorias = {}
    var semAcesso = []
    // Cada parte separada: sem acesso a uma tela, o resto continua (auditorias = null: desconhecido).
    var lerAuditorias = Object.keys(PROGRAMAS_AUDITORIA).map(async function (chave) {
      try {
        var prog = await programa(ctx, chave, PROGRAMAS_AUDITORIA[chave])
        auditorias[chave] = await listar(prog, prog.raiz, { filtros: [filtro('DATA_HORA_INI', 4, 3, desde)], ordem: 'DATA_HORA_INI desc', extras: ['ID_AUDITORIA', 'ID_LOCAL', 'DESCRICAO', 'TIPO_CONJUNTO'] })
      } catch (e) {
        if (e.tipo !== 'acesso') throw e
        auditorias[chave] = null
        semAcesso.push(chave === 'presenca' ? 'Auditorias de Presença e Ruptura' : 'Auditorias de Etiqueta')
      }
    })
    var quadros = {}
    var lerQuadros = (async function () {
      try {
        var dash = await programa(ctx, 'dashboard', 'DASHBOARD')
        var paineis = ['painel_validade', 'AUD_PRES_PAGE_AUDITADOS', 'AUDITADOS_ETIQUETA', 'Produtos']
        await Promise.all(paineis.map(async function (painel) {
          try {
            var j = await req('program/' + dash.pid + '/' + painel + '/action/ACT_ATUALIZAR', corpoDashboard(dash))
            var dados = (j.find(function (x) { return x.tipo === 'DATA_AVAILABLE' }) || {}).data || {}
            var lista = Object.keys(dados).map(function (k) { return dados[k] }).find(Array.isArray) || []
            quadros[painel] = lista.map(function (l) { return limparLinha(l) })
          } catch (e) { if (e.tipo !== 'acesso') throw e }
        }))
      } catch (e) {
        if (e.tipo !== 'acesso') throw e
        semAcesso.push('Dashboard do RUB')
      }
    })()
    await Promise.all(lerAuditorias.concat([lerQuadros]))
    return {
      semAcesso: semAcesso,
      loja: appDef.appName || '',
      versaoRub: appDef.appVersion || '',
      origemRub: location.origin,
      coletadoEm: new Date().toISOString(),
      auditorias: auditorias,
      quadros: quadros
    }
  }
  function corpoDashboard (dash, dados) {
    var paginas = dash.start.filter(function (x) { return x.tipo === 'PAGE_DEF' }).map(function (x) { return x.pageDef.pageName })
    var porPagina = function (v) { var o = {}; paginas.forEach(function (p) { o[p] = typeof v === 'function' ? v() : v }); return o }
    return { data: dados || {}, selectedRows: {}, orderData: porPagina(null), filterData: porPagina(function () { return [] }), dateFilter: porPagina(function () { return [] }) }
  }

  // ---------- Itens do pedido ----------
  // Relatório de Itens de um dia (botão "Relatório" das auditorias), abertas e encerradas.
  // Para ir mais rápido, o mesmo relatório é pedido por Classe de Produto, PARTES_AUDITORIA de cada vez,
  // cada parte numa tela própria. A classe do produto não muda durante a leitura, e linhas do mesmo
  // produto no mesmo local caem sempre na mesma parte. A soma das linhas das partes é conferida com o
  // total de itens das auditorias do dia (o painel manda em item.esperado); se não bater, ou sem esse
  // total, vem o relatório inteiro, como antes. Devolve a lista de planilhas (vazia: sem dados).
  var PARTES_AUDITORIA = 6
  function corpoRelatorio (pg) {
    var base = { selectedRows: {}, orderData: {}, filterData: {}, dateFilter: {} }
    base.selectedRows[pg] = []
    base.orderData[pg] = 'DATA_HORA_INI desc'; base.orderData.RELATORIO_AUDITORIA_ITEM = null
    base.filterData[pg] = []; base.filterData.RELATORIO_AUDITORIA_ITEM = []
    base.dateFilter[pg] = []; base.dateFilter.RELATORIO_AUDITORIA_ITEM = []
    return base
  }
  // Abre o diálogo do relatório: dados iniciais e as classes de produto que ele oferece.
  async function dialogoRelatorio (tela) {
    var dlg = await req('program/' + tela.pid + '/' + tela.raiz + '/action/ACT_GERAR_RELATORIO', Object.assign({ data: {} }, corpoRelatorio(tela.raiz)))
    var dados = Object.assign({}, (dlg.find(function (x) { return x.tipo === 'DATA_AVAILABLE' }) || {}).data || {})
    var pd = dlg.find(function (x) { return x.tipo === 'PAGE_DEF' })
    var controles = [].concat.apply([], ((pd && pd.pageDef && pd.pageDef.groups) || []).map(function (g) { return g.controls || [] }))
    var classe = controles.find(function (c) { return /FILTROCLASSE$/.test(String(c.field || '')) })
    return {
      dados: dados,
      campoClasse: Object.keys(dados).find(function (k) { return /FILTROCLASSE$/.test(k) }) || 'RELATORIO_AUDITORIA_ITEM::FILTROCLASSE',
      classes: ((classe && classe.keys) || []).filter(function (k) { return k !== null && k !== undefined && k !== '' })
    }
  }
  async function planilhaDoDia (tela, dia, extra) {
    var d = await dialogoRelatorio(tela)
    var dados = d.dados
    dados['RELATORIO_AUDITORIA_ITEM::DATA_HORA_INI'] = dia
    dados['RELATORIO_AUDITORIA_ITEM::DATA_HORA'] = dia
    dados['RELATORIO_AUDITORIA_ITEM::AUDITORIASITUACAO0'] = '1'
    dados['RELATORIO_AUDITORIA_ITEM::AUDITORIASITUACAO2'] = '1'
    dados['RELATORIO_AUDITORIA_ITEM::$CLIENT_CHANGED'] = '1'
    if (extra) Object.keys(extra).forEach(function (k) { dados[k] = extra[k] })
    return gerarPlanilha('program/' + tela.pid + '/RELATORIO_AUDITORIA_ITEM/action/ACT_OKXLS', Object.assign({ data: dados }, corpoRelatorio(tela.raiz)))
  }
  // Tela de auditorias pronta para o relatório: como na tela do RUB, a lista de auditorias é carregada antes
  // de pedir o relatório. Sem ela, o RUB responde "this.lst is null" (o relatório usa a lista da tela).
  async function prepararTela (ctx, tela) {
    await listar(tela, tela.raiz, { filtros: [filtro('DATA_HORA_INI', 4, 3, dataBR(diasAtras(ctx.config.diasAuditorias)))], ordem: 'DATA_HORA_INI desc', limite: 500 })
    return tela
  }
  async function telaPronta (ctx, prog) { return prepararTela(ctx, await abrir(PROGRAMAS_AUDITORIA[prog])) }
  // As telas do relatório ficam abertas no ciclo e servem a todos os dias; abertas uma de cada vez.
  async function telasDoRelatorio (ctx, prog) {
    ctx.telasRelatorio = ctx.telasRelatorio || {}
    if (!ctx.telasRelatorio[prog]) {
      ctx.telasRelatorio[prog] = (async function () {
        var telas = []
        for (var k = 0; k < PARTES_AUDITORIA; k++) telas.push(await telaPronta(ctx, prog))
        return telas
      })()
      // Se a abertura falhar, o próximo pedido tenta de novo (não guarda a falha).
      ctx.telasRelatorio[prog].catch(function () { delete ctx.telasRelatorio[prog] })
    }
    return ctx.telasRelatorio[prog]
  }
  async function relatorioItens (ctx, prog, dia, esperado, avisar) {
    var telas = await telasDoRelatorio(ctx, prog)
    // Relatório inteiro; se a tela der erro no RUB, uma tela nova (aberta e com a lista carregada) tenta de novo.
    var inteiro = async function () {
      var b
      try { b = await planilhaDoDia(telas[0], dia) } catch (e) {
        if (e.tipo === 'sessao' || e.tipo === 'acesso') throw e
        if (avisar) avisar('O RUB recusou o relatório; tentando de novo numa tela nova…')
        b = await planilhaDoDia(await telaPronta(ctx, prog), dia)
      }
      // "Sem dados" para um dia que tem itens: tenta numa tela nova; se continuar, é falha (não "dia vazio").
      if (!b && esperado > 0) {
        if (avisar) avisar('O RUB respondeu sem itens; tentando de novo numa tela nova…')
        b = await planilhaDoDia(await telaPronta(ctx, prog), dia)
        if (!b) throw ErroColeta('O RUB respondeu sem itens para este dia, que tem ' + esperado + ' itens nas auditorias.')
      }
      return b ? [b] : []
    }
    if (!(esperado > 0) || typeof DecompressionStream === 'undefined') return inteiro()
    var d = await dialogoRelatorio(telas[0])
    if (!d.classes.length) return inteiro()
    var partes = []
    var i = 0
    try {
      await Promise.all(telas.map(async function (tela) {
        while (i < d.classes.length) {
          var extra = {}
          extra[d.campoClasse] = d.classes[i++]
          var b = await planilhaDoDia(tela, dia, extra)
          if (b) partes.push(b)
        }
      }))
      var total = 0
      for (var p = 0; p < partes.length; p++) total += await contarLinhasPlanilha(partes[p])
      if (total === esperado) return partes
      if (avisar) avisar('As partes somaram ' + total + ' de ' + esperado + ' itens; buscando o relatório inteiro…')
    } catch (e) {
      if (e.tipo === 'sessao' || e.tipo === 'acesso') throw e
    }
    return inteiro()
  }
  // Linhas de dados de uma planilha .xlsx (depois do cabeçalho com "Código"), sem biblioteca: só para conferir.
  async function contarLinhasPlanilha (buf) {
    var dv = new DataView(buf)
    var u8 = new Uint8Array(buf)
    var fim = buf.byteLength - 22
    while (fim >= 0 && dv.getUint32(fim, true) !== 0x06054b50) fim--
    if (fim < 0) throw ErroColeta('Planilha do RUB ilegível.')
    var n = dv.getUint16(fim + 10, true)
    var pos = dv.getUint32(fim + 16, true)
    var arquivos = {}
    for (var i = 0; i < n; i++) {
      var nl = dv.getUint16(pos + 28, true)
      var nome = new TextDecoder().decode(u8.subarray(pos + 46, pos + 46 + nl))
      arquivos[nome] = { metodo: dv.getUint16(pos + 10, true), tamanho: dv.getUint32(pos + 20, true), local: dv.getUint32(pos + 42, true) }
      pos += 46 + nl + dv.getUint16(pos + 30, true) + dv.getUint16(pos + 32, true)
    }
    var ler = async function (caminho) {
      var a = arquivos[caminho]
      if (!a) return ''
      var ini = a.local + 30 + dv.getUint16(a.local + 26, true) + dv.getUint16(a.local + 28, true)
      var bytes = u8.subarray(ini, ini + a.tamanho)
      if (a.metodo === 0) return new TextDecoder().decode(bytes)
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    }
    var textos = []
    var compartilhadas = await ler('xl/sharedStrings.xml')
    compartilhadas.replace(/<si>([\s\S]*?)<\/si>/g, function (_, si) { textos.push(si.replace(/<[^>]+>/g, '').trim()); return '' })
    var folha = Object.keys(arquivos).filter(function (k) { return /^xl\/worksheets\/[^/]+\.xml$/.test(k) }).sort()[0]
    var xml = await ler(folha)
    var linhas = xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || []
    var valores = function (linha) {
      var out = []
      linha.replace(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, function (_, attrs, corpo) {
        var v = corpo ? ((/<v>([\s\S]*?)<\/v>/.exec(corpo) || /<t[^>]*>([\s\S]*?)<\/t>/.exec(corpo) || [])[1] || '') : ''
        out.push(/t="s"/.test(attrs) ? (textos[Number(v)] || '') : v)
        return ''
      })
      return out
    }
    var cabecalho = linhas.findIndex(function (l) { return valores(l).some(function (v) { return /^c[óo]digo$/i.test(String(v).trim()) }) })
    if (cabecalho < 0) throw ErroColeta('Planilha do RUB sem cabeçalho.')
    return linhas.slice(cabecalho + 1).filter(function (l) { return valores(l).some(function (v) { return String(v).trim() !== '' }) }).length
  }
  async function planilhaProdutos (ctx, filtros) {
    var prog = await abrir('CORE_OP_PRODUTO')
    var pg = prog.raiz
    var corpo = { data: {}, selectedRows: {}, orderData: {}, filterData: {}, dateFilter: {} }
    corpo.selectedRows[pg] = []; corpo.orderData[pg] = 'NOME'; corpo.filterData[pg] = filtros; corpo.dateFilter[pg] = []
    return gerarPlanilha('program/' + prog.pid + '/' + pg + '/action/$REQUEST_REPORT_XLS', corpo)
  }
  // Estoque total em 5 faixas de estoque disponível, em paralelo (cerca de 8 s em vez de 23 s). Cada faixa é
  // "> de" e "< até", com 1 de sobra entre elas: juntas cobrem todo estoque > 0 (também os fracionados, em kg);
  // o painel tira as linhas repetidas. Se uma faixa falhar, busca a planilha inteira.
  var FAIXAS_ESTOQUE = [[0, 12], [11, 40], [39, 120], [119, 400], [399, null]]
  async function estoqueEmPartes (ctx, avisar) {
    try {
      var feitas = 0
      var partes = await Promise.all(FAIXAS_ESTOQUE.map(async function (fx) {
        var filtros = [FILTRO_ATIVO(), filtro('ESTOQUE_DISPONIVEL', 2, 3, String(fx[0]))]
        if (fx[1] !== null) filtros.push(filtro('ESTOQUE_DISPONIVEL', 2, 4, String(fx[1])))
        var b = await planilhaProdutos(ctx, filtros)
        feitas++
        if (avisar) avisar('Estoque total: ' + feitas + ' de ' + FAIXAS_ESTOQUE.length + ' partes')
        return b
      }))
      return partes.filter(Boolean)
    } catch (e) {
      if (e.tipo === 'sessao' || e.tipo === 'acesso') throw e
      if (avisar) avisar('O estoque em partes falhou; buscando a planilha inteira…')
      var inteira = await planilhaProdutos(ctx, [FILTRO_ATIVO(), filtro('ESTOQUE_DISPONIVEL', 2, 3, '0')])
      return inteira ? [inteira] : []
    }
  }
  // Quadro Validade do Dashboard: { inicio: 1º dia das não confirmadas, fim: último dia do quadro } (AAAA-MM-DD).
  async function periodoDoQuadroValidade (dash) {
    var j = await req('program/' + dash.pid + '/painel_validade/action/ACT_ATUALIZAR', corpoDashboard(dash))
    var d = (j.find(function (x) { return x.tipo === 'DATA_AVAILABLE' }) || {}).data || {}
    var linhas = Object.keys(d).map(function (k) { return d[k] }).find(Array.isArray) || []
    var datas = linhas.filter(function (l) { return /^\d{4}-\d{2}-\d{2}/.test(String(l.DATA_VALIDADE || '')) })
    var naoConfirmadas = datas.filter(function (l) { return /n[ãa]o confirmad/i.test(String(l.CONFIRMADAS || '')) }).map(function (l) { return String(l.DATA_VALIDADE).slice(0, 10) }).sort()
    var todas = datas.map(function (l) { return String(l.DATA_VALIDADE).slice(0, 10) }).sort()
    if (!naoConfirmadas.length || !todas.length) return null
    return { inicio: naoConfirmadas[0], fim: todas[todas.length - 1] }
  }
  async function relatorioValidade (ctx) {
    var dash = await programa(ctx, 'dashboard', 'DASHBOARD')
    var dlg = await req('program/' + dash.pid + '/painel_validade/action/ACT_RELATORIO_VALIDADE', corpoDashboard(dash))
    var dados = Object.assign({}, (dlg.find(function (x) { return x.tipo === 'DATA_AVAILABLE' }) || {}).data || {})
    // Como a loja tira o relatório: só "Em risco - Vencidos" e "Em risco - A vencer", do primeiro dia da lista
    // "Não confirmadas" do quadro Validade até o último dia do quadro.
    var periodo = await periodoDoQuadroValidade(dash)
    if (periodo) { dados.DATA_INICIO = periodo.inicio; dados.DATA_FIM = periodo.fim }
    dados.SITUACAO0 = '0'; dados.SITUACAO1 = '0'; dados.SITUACAO2 = '1'; dados.SITUACAO3 = '1'; dados.SITUACAO4 = '0'
    dados.$CLIENT_CHANGED = '1'
    return gerarPlanilha('program/' + dash.pid + '/PgDialogRelatorioValidade/action/ACT_GERAR_XLS', corpoDashboard(dash, dados))
  }

  // Cadastro do produto pelo código, guardado por 24 h (o mesmo produto é lido a cada ciclo para os lotes).
  var cacheProdutos = {}
  async function produtoPorCodigo (p, codigo) {
    var c = cacheProdutos[codigo]
    if (c && Date.now() - c.em < 24 * 3600 * 1000) return c.linha
    var achados = await listar(p, p.raiz, { filtros: [filtro('CODIGO', 1, 1, codigo)], todosCampos: true, limite: 20 })
    var linha = achados.find(function (x) { return String(x.CODIGO) === codigo }) || null
    cacheProdutos[codigo] = { linha: linha, em: Date.now() }
    return linha
  }

  var CAMPOS_PRODUTO = ['ID_PRODUTO', 'CUSTO', 'DATA_HORA_PRECO', 'PESO_VARIAVEL', 'POSICAO']
  var FILTRO_ATIVO = function () { return filtro('ATIVO', 7, 1, '1') }
  var LISTAS = {
    rupturaExposicao: async function (ctx) { var p = await programa(ctx, 'produtos', 'CORE_OP_PRODUTO'); return listar(p, p.raiz, { filtros: [FILTRO_ATIVO(), filtro('PRODUTO_FILTER', 1, 1, 'PRODUTOS_CESTQ_DEP_SESTQ_AREA_DE_VENDA')], extras: CAMPOS_PRODUTO, limite: 20000 }) },
    estoqueNegativo: async function (ctx) { var p = await programa(ctx, 'produtos', 'CORE_OP_PRODUTO'); return listar(p, p.raiz, { filtros: [FILTRO_ATIVO(), filtro('ESTOQUE_DISPONIVEL', 2, 4, '0')], extras: CAMPOS_PRODUTO, limite: 20000 }) },
    semVenda: async function (ctx) { var p = await programa(ctx, 'produtos', 'CORE_OP_PRODUTO'); return listar(p, p.raiz, { filtros: [FILTRO_ATIVO(), filtro('PRODUTO_FILTER', 1, 1, 'PRODUTOS_ITENS_SEM_VENDA')], extras: CAMPOS_PRODUTO, limite: 20000 }) },
    locais: async function (ctx) { var p = await programa(ctx, 'locais', 'CORE_LOCAL'); return listar(p, acharPagina(p.start, 'local') ? 'local' : p.raiz, { extras: ['ID_LOCAL', 'TIPO', 'ID_LOCAL_PAI'] }) },
    vinculos: async function (ctx, avisar) {
      var p = await programa(ctx, 'locais', 'CORE_LOCAL')
      var locais = await listar(p, acharPagina(p.start, 'local') ? 'local' : p.raiz, { extras: ['ID_LOCAL'] })
      // Todos os locais ativos (pega primeiro): item guardado só no depósito/reserva também tem local.
      var pegas = locais.filter(function (l) { return l.ATIVO === '1' }).sort(function (a, b) { return (b.PEGA === '1') - (a.PEGA === '1') })
      // 3 locais de cada vez; a saída mantém a ordem (pega primeiro).
      var porLocal = []
      var feitos = 0
      await emParalelo(pegas, 3, async function (local, i) {
        var prods = await listar(p, 'listprod', { pai: local })
        // O local vai por último: um campo do produto com o mesmo nome não pode trocar o local.
        porLocal[i] = prods.map(function (r) { return Object.assign({}, r, { LOCAL: local.CODIGO, ID_LOCAL: local.ID_LOCAL, PEGA: local.PEGA }) })
        feitos++
        if (avisar) avisar('Vínculos dos locais: ' + feitos + ' de ' + pegas.length)
      })
      return [].concat.apply([], porLocal.filter(Boolean))
    },
    usuarios: async function (ctx) { var p = await abrir('CORE_OP_USUARIO'); return listar(p, p.raiz, { filtros: [filtro('STATUS', 2, 1, '1')], extras: ['ID_USUARIO'] }) },
    tarefas: async function (ctx) { var p = await abrir('CORE_TAREFA'); return listar(p, p.raiz, { filtros: [filtro('DATA_CRIACAO', 6, 3, dataBR(diasAtras(ctx.config.diasTarefas)))], extras: ['ID_TAREFA', 'TIPO', 'SITUACAO'], limite: 50000 }) },
    dispositivos: async function (ctx) { var p = await abrir('CORE_WEB_DISPOSITIVO'); return listar(p, p.raiz, { extras: ['STATUS'] }) },
    // Tarefas de validade (TIPO 26) alteradas nos últimos dias, abertas, encerradas ou canceladas: quem
    // fez e quando (USUARIO_ATRIBUICAO, ULTIMA_ALTERACAO). Pela alteração, e não pela criação, para pegar
    // também as criadas antes e fechadas agora. O painel junta com as que já tem.
    tarefasAlteradas: async function (ctx) {
      var p = await abrir('CORE_TAREFA')
      return listar(p, p.raiz, { filtros: [filtro('ULTIMA_ALTERACAO', 6, 3, dataBR(diasAtras(ctx.config.diasTarefasAlteradas || 3))), filtro('TIPO', 2, 1, '26')], extras: ['ID_TAREFA', 'TIPO', 'SITUACAO'], limite: 20000 })
    },
    // Reincidências da Presença (botão "Reincidências" da tela Auditorias de Presença): quantas vezes cada
    // produto ativo e gerenciado ficou pendente nos últimos 6 meses. ACT_REINCIDENCIA só abre a consulta.
    reincidencias: async function (ctx) {
      // Como na tela do RUB: a lista de auditorias carregada antes de clicar em "Reincidências".
      var pres = await telaPronta(ctx, 'presenca')
      var paginas = pres.start.filter(function (x) { return x.tipo === 'PAGE_DEF' }).map(function (x) { return x.pageDef.pageName })
      var porPagina = function (v) { var o = {}; paginas.forEach(function (p) { o[p] = typeof v === 'function' ? v() : v }); return o }
      var filtrosRaiz = (pres.start.find(function (x) { return x.tipo === 'FILTER_DATA' && x.uuid === 'ROOT' }) || {}).filterData || []
      var fd = porPagina(function () { return [] }); fd[pres.raiz] = filtrosRaiz
      var sel = {}; sel[pres.raiz] = []
      var j = await req('program/' + pres.pid + '/' + pres.raiz + '/action/ACT_REINCIDENCIA', { data: {}, selectedRows: sel, orderData: porPagina(null), filterData: fd, dateFilter: porPagina(function () { return [] }) })
      var pagina = j.find(function (x) { return x.tipo === 'PAGE_DEF' && x.pageDef && x.pageDef.pageName === 'pgListReincidencia' })
      if (!pagina) throw ErroColeta('O RUB não abriu a lista de reincidências.')
      var sub = { nome: 'reincidencias', pid: pagina.programId, start: j, raiz: 'pgListReincidencia' }
      return listar(sub, 'pgListReincidencia', { filtros: [FILTRO_ATIVO(), filtro('GERENCIADO', 7, 1, '1')], todosCampos: true, limite: 50000 })
    },
    // Papa-Fila: cestas montadas na fila do caixa (tela Cartão Cesta), com situação, colaborador,
    // itens e valor. Só leitura (as ações de fechar/cancelar cesta nunca são chamadas).
    papaFila: async function (ctx) {
      var p = await abrir('PAPAFILA_OP_CARTAOCESTA')
      return listar(p, p.raiz, { filtros: [], ordem: 'DATA_HORA desc', extras: ['ID_CESTA', 'SITUACAO', 'ID_USUARIO'], limite: 50000 })
    },
    // Validade por lote: para cada produto da lista de validades (códigos enviados pelo painel), o
    // detalhe "prodValidade" do RUB, com a quantidade de cada validade. Só leitura.
    // O cadastro de cada produto fica guardado (cacheProdutos) enquanto a página do RUB estiver aberta:
    // nos ciclos seguintes é um pedido só por produto. Produto sem lote volta numa linha sem data, para
    // o painel saber que já foi consultado.
    validadeLotes: async function (ctx, avisar, item) {
      var p = await programa(ctx, 'produtos', 'CORE_OP_PRODUTO')
      var codigos = (item && item.codigos) || []
      var out = []
      var feitos = 0
      await emParalelo(codigos, 3, async function (cod) {
        var codigo = String(cod)
        try {
          var prod = await produtoPorCodigo(p, codigo)
          var lotes = prod ? await listar(p, 'prodValidade', { pai: prod, todosCampos: true, limite: 500 }) : []
          if (!lotes.length) out.push({ CODIGO: codigo, ID_PRODUTO: prod ? prod.ID_PRODUTO : null, DATA_VALIDADE: null, QTD_VALIDADE: null, DATA_ENTRADA: null, LOCAL: null })
          lotes.forEach(function (l) {
            out.push({ CODIGO: codigo, ID_PRODUTO: prod.ID_PRODUTO, DATA_VALIDADE: l.DATA_VALIDADE || null, QTD_VALIDADE: l.QTD_VALIDADE || null, DATA_ENTRADA: l.DATA_ENTRADA || null, LOCAL: l.T1_NOME || null })
          })
        } catch (e) { if (e.tipo === 'sessao' || e.tipo === 'acesso') throw e }
        feitos++
        if (avisar && feitos % 20 === 0) avisar('Validade por lote: ' + feitos + ' de ' + codigos.length + ' produtos')
      })
      return out
    },
    // Estoque fora da venda por produto (trânsito, troca, reserva, recall...): a lista de produtos com
    // "estoque indisponível" e, para cada um, o saldo por local com a última entrada e saída. Só leitura.
    // Custo do cadastro de cada produto ativo com estoque (o "Custo Ruptura" das auditorias usa o estoque
    // do dia da auditoria e não serve para achar o custo unitário). A consulta demora ~2 ms por produto:
    // vai em 5 faixas de estoque ao mesmo tempo; as faixas se encostam e o código repetido conta uma vez.
    custos: async function (ctx) {
      var p = await programa(ctx, 'produtos', 'CORE_OP_PRODUTO')
      var faixas = [[0, 12], [11, 40], [39, 120], [119, 400], [399, null]]
      var porCodigo = {}
      await Promise.all(faixas.map(async function (fx) {
        var filtros = [FILTRO_ATIVO(), filtro('ESTOQUE_DISPONIVEL', 2, 3, String(fx[0]))]
        if (fx[1] !== null) filtros.push(filtro('ESTOQUE_DISPONIVEL', 2, 4, String(fx[1])))
        var linhas = await listar(p, p.raiz, { filtros: filtros, extras: ['CUSTO'], limite: 100000 })
        linhas.forEach(function (l) { if (l.CODIGO) porCodigo[l.CODIGO] = { CODIGO: l.CODIGO, CUSTO: l.CUSTO } })
      }))
      return Object.keys(porCodigo).map(function (k) { return porCodigo[k] })
    },
    foraDaVenda: async function (ctx, avisar) {
      var p = await programa(ctx, 'produtos', 'CORE_OP_PRODUTO')
      var prods = await listar(p, p.raiz, { filtros: [FILTRO_ATIVO(), filtro('ESTOQUE_INDISPONIVEL', 2, 3, '0')], todosCampos: true, limite: 20000 })
      var out = []
      var feitos = 0
      await emParalelo(prods, 3, async function (prod) {
        try {
          var locais = await listar(p, 'estoqueProduto', { pai: prod, todosCampos: true, limite: 50 })
          locais.forEach(function (l) {
            if (l.ID_LOCAL === undefined || l.ID_LOCAL === null) return // linha de total
            out.push({ CODIGO: prod.CODIGO, LOCAL: l.NOME, ID_LOCAL: l.ID_LOCAL, QTD: l.QTD || null, QTDBLOQUEIO: l.QTDBLOQUEIO || null, ULTIMA_ENTRADA: l.ULTIMA_ENTRADA || null, ULTIMA_SAIDA: l.ULTIMA_SAIDA || null })
          })
        } catch (e) { if (e.tipo === 'sessao' || e.tipo === 'acesso') throw e }
        feitos++
        if (avisar && feitos % 25 === 0) avisar('Estoque fora da venda: ' + feitos + ' de ' + prods.length + ' produtos')
      })
      return out
    },
    // Sem o filtro padrão da tela (ATIVO = só as em andamento): todas as dos últimos dias, finalizadas,
    // canceladas e em andamento; o painel separa o que é baixa.
    movimentacoes: async function (ctx) { var p = await abrir('AVARIA_OP_AVARIA'); return listar(p, p.raiz, { filtros: [filtro('DATA_INICIO', 4, 3, dataBR(diasAtras(ctx.config.diasMovimentacoes)))], extras: ['SITUACAO', 'TIPO'] }) },
    // Produtos de cada movimentação interna (baixa): motivo, quem fez, quantidade e custo (~50 ms cada).
    // Só as que o painel ainda não tem já finalizadas (item.conhecidas); requisição sem itens vem com CODIGO nulo.
    itensMovimentacoes: async function (ctx, avisar, item) {
      var p = await abrir('AVARIA_OP_AVARIA')
      var reqs = await listar(p, p.raiz, { filtros: [filtro('DATA_INICIO', 4, 3, dataBR(diasAtras(ctx.config.diasMovimentacoes)))], extras: ['SITUACAO', 'TIPO'] })
      var conhecidas = {}
      ;((item && item.conhecidas) || []).forEach(function (id) { conhecidas[String(id)] = true })
      var novas = reqs.filter(function (r) { return !conhecidas[String(r.ID_REQUISICAO_AVARIA)] })
      var out = []
      var feitas = 0
      await emParalelo(novas, 6, async function (r) {
        var base = { ID_REQUISICAO_AVARIA: r.ID_REQUISICAO_AVARIA, MOTIVO: r.CODIGO, TIPO_MOV: r.VIEW_COLUMN_TIPO, SITUACAO_MOV: r.VIEW_COLUMN_SITUACAO, DATA_INICIO: r.DATA_INICIO, DATA_FIM: r.DATA_FIM, USERNAME: r.USERNAME, LOCAL_ORIGEM: r.LOCAL_ORIGEM || r.T7_CODIGO || null }
        try {
          var itens = await listar(p, 'dt_item', { pai: r, limite: 5000 })
          if (!itens.length) out.push(Object.assign({}, base, { CODIGO: null, QTD: null, CUSTO: null }))
          itens.forEach(function (i) { out.push(Object.assign({}, base, { CODIGO: i.CODIGO, QTD: i.QTD, CUSTO: i.CUSTO })) })
        } catch (e) { if (e.tipo === 'sessao' || e.tipo === 'acesso') throw e }
        feitas++
        if (avisar) avisar('Produtos das movimentações: ' + feitas + ' de ' + novas.length)
      })
      return out
    }
  }

  async function executarItem (ctx, item, avisar) {
    if (item.tipo === 'itens') return { arquivos: await relatorioItens(ctx, item.programa, item.dia, item.esperado, avisar) }
    if (item.tipo === 'estoque') return { arquivos: await estoqueEmPartes(ctx, avisar) }
    if (item.tipo === 'naoVinculados') return { arquivo: await planilhaProdutos(ctx, [filtro('PRODUTO_FILTER', 1, 1, 'PRODUTOS_NAO_VINCULADOS'), FILTRO_ATIVO(), filtro('ESTOQUE_DISPONIVEL', 2, 3, '0')]) }
    if (item.tipo === 'validades') return { arquivo: await relatorioValidade(ctx) }
    if (item.tipo === 'lista' && LISTAS[item.lista]) return { linhas: await LISTAS[item.lista](ctx, avisar, item) }
    throw ErroColeta('Pedido desconhecido: ' + (item.lista || item.tipo))
  }

  // ---------- Conversa com o painel ----------
  function enviar (msg, transferir) {
    if (!estado.alvo || estado.alvo.closed) throw ErroColeta('O painel foi fechado. Clique em "Abrir painel".', 'painel')
    estado.alvo.postMessage(msg, PAINEL, transferir || [])
  }
  function aguardar (tipo, ms) {
    return new Promise(function (resolve, reject) {
      var espera = { tipo: tipo, resolve: resolve, reject: reject }
      espera.timer = setTimeout(function () {
        estado.esperas = estado.esperas.filter(function (e) { return e !== espera })
        reject(ErroColeta('O painel não respondeu. Deixe a aba do painel aberta e tente de novo.', 'painel'))
      }, ms)
      estado.esperas.push(espera)
    })
  }
  window.addEventListener('message', function (ev) {
    if (ev.origin !== PAINEL || !estado.alvo || ev.source !== estado.alvo) return
    var m = ev.data
    if (!m || typeof m.tipo !== 'string' || m.tipo.indexOf('rub:') !== 0) return
    if (m.tipo === 'rub:progresso') { mostrar(m.texto, m.fracao); mostrarEtapas(m.etapas); return }
    if (m.tipo === 'rub:erro') {
      estado.esperas.splice(0).forEach(function (e) { clearTimeout(e.timer); e.reject(ErroColeta(m.mensagem || 'O painel recusou a coleta.', 'painel')) })
      return
    }
    estado.esperas.filter(function (e) { return e.tipo === m.tipo }).forEach(function (e) {
      clearTimeout(e.timer)
      estado.esperas = estado.esperas.filter(function (x) { return x !== e })
      e.resolve(m)
    })
  })

  async function conectar () {
    if (window.__painelRUB && !window.__painelRUB.closed) estado.alvo = window.__painelRUB
    if (!estado.alvo || estado.alvo.closed) throw ErroColeta('O painel não está aberto. Clique em "Abrir painel".', 'painel')
    var pronto = aguardar('rub:pronto', 60000)
    var tentar = function () { try { enviar({ tipo: 'rub:ola', versao: PROTOCOLO }) } catch (e) {} }
    tentar()
    var repetir = setInterval(tentar, 700)
    try {
      var m = await pronto
      if (m.versao !== PROTOCOLO) throw ErroColeta('O painel foi atualizado. Recarregue a página do RUB e clique no botão de atalho de novo.', 'versao')
      estado.config = Object.assign({}, estado.config, m.config || {})
    } finally { clearInterval(repetir) }
  }

  async function ciclo () {
    if (estado.rodando || estado.substituido) return
    estado.rodando = true
    estado.parado = false
    clearTimeout(estado.timer)
    estado.proxima = null
    var ctx = { progs: {}, config: estado.config }
    try {
      mostrar('Conectando ao painel…', 0.01)
      await garantirToken()
      await conectar()
      ctx.config = estado.config
      mostrar('Lendo as auditorias e os quadros do RUB…', 0.03)
      var resumo = await montarResumo(ctx)
      var pedidoChegou = aguardar('rub:pedido', 120000)
      enviar(Object.assign({ tipo: 'rub:resumo', versao: PROTOCOLO }, resumo))
      var pedido = await pedidoChegou
      var itens = pedido.itens || []
      var feitos = 0
      var fracao = function () { return 0.05 + 0.85 * (feitos / Math.max(1, itens.length)) }
      var buscar = async function (item) {
        if (estado.substituido) return
        mostrar(item.rotulo || 'Buscando no RUB…', fracao())
        try { enviar({ tipo: 'rub:buscando', chave: item.chave }) } catch (e) { if (e.tipo === 'painel') throw e }
        try {
          var r
          try {
            r = await executarItem(ctx, item, function (t) { mostrar(t, fracao()) })
          } catch (e1) {
            if (e1.tipo === 'sessao' || e1.tipo === 'painel' || e1.tipo === 'acesso') throw e1
            // Erro passageiro do RUB: espera um pouco e tenta de novo com telas novas antes de avisar.
            mostrar('Tentando de novo: ' + (item.rotulo || ''), fracao())
            if (item.tipo === 'itens' && ctx.telasRelatorio) delete ctx.telasRelatorio[item.programa]
            ctx.progs = {}
            await esperar(1500)
            r = await executarItem(ctx, item, function (t) { mostrar(t, fracao()) })
          }
          if (estado.substituido) return
          if (r.arquivos !== undefined) {
            if (!r.arquivos.length) enviar({ tipo: 'rub:dados', chave: item.chave, item: item, linhas: [], vazio: true })
            else enviar({ tipo: 'rub:arquivo', chave: item.chave, item: item, partes: r.arquivos }, r.arquivos)
          } else if (r.arquivo !== undefined) {
            if (r.arquivo === null) enviar({ tipo: 'rub:dados', chave: item.chave, item: item, linhas: [], vazio: true })
            else enviar({ tipo: 'rub:arquivo', chave: item.chave, item: item, bytes: r.arquivo }, [r.arquivo])
          } else {
            enviar({ tipo: 'rub:dados', chave: item.chave, item: item, linhas: r.linhas })
          }
        } catch (e) {
          if (e.tipo === 'sessao' || e.tipo === 'painel') throw e
          enviar({ tipo: 'rub:falha', chave: item.chave, item: item, motivo: e.tipo === 'acesso' ? 'acesso' : 'erro', mensagem: String(e.message || e) })
        }
        feitos++
      }
      // Os dias de auditoria vão um depois do outro, do mais antigo ao mais novo (a Ruptura usa os locais
      // da Presença anterior); as outras partes correm em paralelo, 3 de cada vez, na ordem do pedido
      // (o painel manda as importantes primeiro).
      var dias = itens.filter(function (i) { return i.tipo === 'itens' })
      var tarefas = itens.filter(function (i) { return i.tipo !== 'itens' }).map(function (item) { return function () { return buscar(item) } })
      if (dias.length) tarefas.unshift(async function () { for (var d = 0; d < dias.length; d++) await buscar(dias[d]) })
      await emParalelo(tarefas, 3, function (tarefa) { return tarefa() })
      if (estado.substituido) return
      var concluido = aguardar('rub:concluido', 30 * 60 * 1000)
      enviar({ tipo: 'rub:fim' })
      var fim = await concluido
      estado.ultima = new Date()
      mostrar(fim.texto || 'Painel atualizado.', 1, 'ok')
    } catch (e) {
      mostrar(String(e.message || e), null, 'erro')
      if (e.tipo === 'sessao' || e.tipo === 'versao') estado.parado = true
    } finally {
      estado.rodando = false
      agendar()
    }
  }

  function agendar () {
    clearTimeout(estado.timer)
    estado.proxima = null
    if (!estado.parado && estado.alvo && !estado.alvo.closed) {
      var ms = Math.max(5, Number(estado.config.intervaloMinutos) || 30) * 60 * 1000
      estado.proxima = new Date(Date.now() + ms)
      estado.timer = setTimeout(ciclo, ms)
    }
    atualizarRodape()
  }

  // ---------- Quadro na tela do RUB ----------
  var caixa, msgEl, barra, rodape, btnAgora, btnAbrir, btnParar, corpoEl, etapasEl
  function criarQuadro () {
    caixa = document.createElement('div')
    caixa.id = 'coletor-rub-painel'
    caixa.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:340px;max-width:calc(100vw - 32px);background:#fff;color:#14213d;border:1px solid #c7d2fe;border-radius:12px;font:13px/1.45 Arial,sans-serif;box-shadow:0 8px 28px rgba(20,33,61,.22)'
    var topo = document.createElement('div')
    topo.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid #e2e7ef;background:#eef2ff;border-radius:12px 12px 0 0'
    var titulo = document.createElement('b')
    titulo.textContent = 'Painel da loja · atualização do RUB'
    titulo.style.cssText = 'font-size:13px;color:#1e3a8a'
    var minimizar = botao('–', function () { corpoEl.style.display = corpoEl.style.display === 'none' ? '' : 'none' }, true)
    minimizar.title = 'Recolher'
    topo.append(titulo, minimizar)
    corpoEl = document.createElement('div')
    corpoEl.style.cssText = 'padding:10px 12px'
    msgEl = document.createElement('div')
    msgEl.style.cssText = 'min-height:36px'
    var trilho = document.createElement('div')
    trilho.style.cssText = 'height:6px;background:#e2e7ef;border-radius:3px;margin:8px 0;overflow:hidden'
    barra = document.createElement('div')
    barra.style.cssText = 'height:100%;width:0;background:#1d4ed8;transition:width .3s'
    trilho.append(barra)
    etapasEl = document.createElement('ul')
    etapasEl.style.cssText = 'list-style:none;margin:0 0 8px;padding:0;max-height:220px;overflow:auto'
    rodape = document.createElement('div')
    rodape.style.cssText = 'color:#5b6a82;font-size:12px;margin-bottom:8px'
    var acoes = document.createElement('div')
    acoes.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap'
    btnAgora = botao('Atualizar agora', function () { if (!estado.rodando) ciclo() })
    btnAbrir = botao('Abrir painel', function () { abrirPainel(); ciclo() })
    btnParar = botao('Parar', function () {
      if (estado.parado) { estado.parado = false; ciclo(); return }
      estado.parado = true; clearTimeout(estado.timer); estado.proxima = null; mostrar('Atualização automática parada.', null); atualizarRodape()
    }, true)
    acoes.append(btnAgora, btnAbrir, btnParar)
    corpoEl.append(msgEl, trilho, etapasEl, rodape, acoes)
    caixa.append(topo, corpoEl)
    document.body.appendChild(caixa)
  }
  function botao (texto, acao, secundario) {
    var b = document.createElement('button')
    b.type = 'button'
    b.textContent = texto
    b.style.cssText = secundario
      ? 'background:#fff;color:#1d4ed8;border:1px solid #c7d2fe;border-radius:8px;padding:5px 10px;cursor:pointer;font:600 12px Arial,sans-serif'
      : 'background:#1d4ed8;color:#fff;border:0;border-radius:8px;padding:6px 10px;cursor:pointer;font:600 12px Arial,sans-serif'
    b.addEventListener('click', acao)
    return b
  }
  function mostrar (texto, fracao, tom) {
    if (!caixa) criarQuadro()
    msgEl.textContent = texto || ''
    msgEl.style.color = tom === 'erro' ? '#b91c1c' : tom === 'ok' ? '#047857' : '#14213d'
    if (typeof fracao === 'number') barra.style.width = Math.round(Math.max(0, Math.min(1, fracao)) * 100) + '%'
    barra.style.background = tom === 'erro' ? '#dc2626' : tom === 'ok' ? '#059669' : '#1d4ed8'
    atualizarRodape()
  }
  // Lista do que está sendo buscado, com o status de cada parte (vem do painel).
  var ICONES = { pendente: ['○', '#94a3b8'], andamento: ['◔', '#1d4ed8'], concluido: ['✓', '#047857'], semAcesso: ['⊘', '#b45309'], falhou: ['✗', '#b91c1c'] }
  var ROTULO_STATUS = { pendente: 'pendente', andamento: 'em andamento', concluido: 'concluído', semAcesso: 'sem acesso', falhou: 'falhou' }
  function mostrarEtapas (etapas) {
    if (!caixa) criarQuadro()
    etapasEl.textContent = ''
    ;(etapas || []).forEach(function (e) {
      var li = document.createElement('li')
      li.style.cssText = 'display:flex;gap:6px;align-items:baseline;padding:2px 0;font-size:12px'
      var ic = ICONES[e.status] || ICONES.pendente
      var marca = document.createElement('span')
      marca.textContent = ic[0]
      marca.style.cssText = 'width:12px;text-align:center;font-weight:700;color:' + ic[1]
      var texto = document.createElement('span')
      texto.style.cssText = 'flex:1;color:#14213d'
      texto.textContent = e.rotulo + (e.detalhe ? ' (' + e.detalhe + ')' : '')
      var st = document.createElement('span')
      st.textContent = ROTULO_STATUS[e.status] || e.status
      st.style.cssText = 'color:' + ic[1] + ';font-weight:600'
      li.append(marca, texto, st)
      etapasEl.append(li)
    })
  }
  function atualizarRodape () {
    if (!caixa) return
    var partes = []
    if (estado.ultima) partes.push('Última: ' + hora(estado.ultima))
    if (estado.proxima) partes.push('próxima: ' + hora(estado.proxima))
    if (estado.parado) partes.push('automático parado')
    var painelFechado = !estado.alvo || estado.alvo.closed
    if (painelFechado) partes.push('painel fechado')
    rodape.textContent = partes.join(' · ') || 'Mantenha esta aba e a do painel abertas.'
    btnAbrir.style.display = painelFechado ? '' : 'none'
    btnAgora.disabled = estado.rodando
    btnAgora.style.opacity = estado.rodando ? '.5' : '1'
    btnParar.textContent = estado.parado ? 'Retomar' : 'Parar'
  }
  function abrirPainel () {
    var w = window.open(PAINEL + '/?rub=1', 'painel-rub')
    if (w) { window.__painelRUB = w; estado.alvo = w }
    else mostrar('O navegador bloqueou a janela do painel. Libere os pop-ups para este endereço.', null, 'erro')
  }

  // Confere se esta página é mesmo o RUB antes de começar.
  fetch('/rest/ping').then(function (r) { return r.json() }).then(function (j) {
    if (!Array.isArray(j)) throw new Error()
    window.__coletorRUB = {
      versao: PROTOCOLO,
      reativar: function () { if (window.__painelRUB && !window.__painelRUB.closed) estado.alvo = window.__painelRUB; estado.parado = false; ciclo() },
      // Um coletor mais novo assumiu: para de vez e some da tela.
      parar: function () { estado.substituido = true; estado.parado = true; clearTimeout(estado.timer); var c = document.getElementById('coletor-rub-painel'); if (c) c.remove() }
    }
    estado.alvo = window.__painelRUB || null
    if (!estado.alvo) mostrar('O navegador bloqueou a janela do painel. Clique em "Abrir painel".', null, 'erro')
    else ciclo()
  }).catch(function () {
    alert('O botão de atalho "Atualizar painel" só funciona com o RUB aberto e logado.')
  })
})()

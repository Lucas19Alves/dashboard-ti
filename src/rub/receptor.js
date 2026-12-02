import { lerPlanilha } from '../utils/planilha'
import { configuracoes } from '../composables/useConfiguracoes'
import { useAuditoriasStore } from '../stores/auditoriasStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useNaoVinculadosStore } from '../stores/naoVinculadosStore'
import { useEstoqueTotalStore } from '../stores/estoqueTotalStore'
import { useRubStore } from '../stores/rubStore'
import { useAcompanhamentoStore } from '../stores/acompanhamentoStore'
import { requisicoesFinalizadas } from '../utils/acompanhamento/acompanhamento'
import { quantidadeRub } from './extras'
import { juntarCustos } from '../utils/estoque/historicoEstoque'
import { CANAL_PAINEL, MSG, PARAMETRO_RECEBER, VERSAO_PROTOCOLO, numeroDaLoja, origemRubValida } from './protocolo'
import { agruparAuditoriasRub, configColeta, etapasDaColeta, itensEsperadosDoDia, planejarPedido, resumoTexto } from './planejamento'
import {
  juntarPorCodigo,
  CAMPOS_ESPERADOS,
  COLUNAS_ESPERADAS,
  aplicarAuditoriaRub,
  arquivoDaPlanilha,
  camposFaltando,
  colunasFaltando,
  divergenciaEstoque
} from './importacao'

// Recebe o que o coletor (aba do RUB) manda e aplica no painel, um item por vez, mostrando o status
// de cada parte (Auditorias, Validades, Estoque...). Só aceita mensagens da janela do RUB que abriu o
// painel (window.opener) e de um endereço do RUB.

const hora = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const SEM_SINAL_MS = 10 * 60 * 1000
const AVISO_ESTOQUE = 'Estoque total diferente do quadro do RUB'
const AVISO_ACESSO = 'Seu usuário do RUB não tem acesso a tudo'

// `janela`: a aba do RUB; sem ela, a que abriu o painel (window.opener).
export const iniciarReceptorRub = ({ pinia, router, janela = null }) => {
  if (typeof window === 'undefined' || window.__receptorRub) return
  window.__receptorRub = true

  const rub = useRubStore(pinia)
  const auditorias = useAuditoriasStore(pinia)
  const vencimentos = useVencimentosStore(pinia)
  const naoVinculados = useNaoVinculadosStore(pinia)
  const estoque = useEstoqueTotalStore(pinia)
  const acompanhamento = useAcompanhamentoStore(pinia)

  let fonte = null
  let origem = ''
  let grupos = []
  let itens = []
  let status = {}
  let semAcessoResumo = []
  let fila = []
  let processando = false
  let fimRecebido = false
  let ciclo = null
  let vigia = null

  const responder = (msg) => {
    try { fonte?.postMessage(msg, origem) } catch (e) { console.warn('Não foi possível responder ao RUB', e) }
  }
  const etapas = () => etapasDaColeta({ itens, status, semAcesso: semAcessoResumo })
  const fracao = () => {
    if (!itens.length) return 0.05
    const feitos = itens.filter(i => ['concluido', 'semAcesso', 'falhou'].includes(status[i.chave])).length
    return 0.05 + 0.9 * (feitos / itens.length)
  }
  const andamento = (texto) => {
    const lista = etapas()
    rub.atualizarColeta({ estado: 'recebendo', texto, fracao: fracao(), etapas: lista })
    responder({ tipo: MSG.PROGRESSO, texto, fracao: fracao(), etapas: lista })
  }
  const marcar = (chave, valor, texto) => {
    status = { ...status, [chave]: valor }
    andamento(texto)
  }
  const vigiar = () => {
    clearTimeout(vigia)
    vigia = setTimeout(() => {
      if (rub.coleta.estado === 'recebendo' || rub.coleta.estado === 'conectado') {
        rub.atualizarColeta({ estado: 'erro', texto: 'A atualização parou no meio. Confira se a aba do RUB continua aberta e clique em "Atualizar agora" no quadro do RUB.' })
      }
    }, SEM_SINAL_MS)
  }
  const avisar = (titulo, detalhe, tipo = 'falha') => rub.registrarAviso({ tipo, titulo, detalhe })

  const tirarParametro = () => {
    const rota = router.currentRoute.value
    if (rota.query?.[PARAMETRO_RECEBER] === undefined) return
    const { [PARAMETRO_RECEBER]: _, ...query } = rota.query
    router.replace({ path: rota.path, query, hash: rota.hash })
  }

  const lerArquivo = async (m, nome, esperadas, bytes = m.bytes) => {
    const arquivo = arquivoDaPlanilha(bytes, nome)
    const lida = await lerPlanilha(arquivo)
    const faltam = colunasFaltando(lida.colunas, esperadas)
    if (faltam.length) {
      avisar(`A planilha "${m.item.rotulo}" do RUB mudou`, `Faltam as colunas ${faltam.join(', ')}. Nada foi importado dela para não gravar dado errado. O RUB pode ter sido atualizado.`, 'colunas')
      return null
    }
    return { arquivo, linhas: lida.linhas }
  }

  // Aplica um item; devolve o status final dele.
  const aplicar = async (m) => {
    const item = m.item || {}
    if (m.tipo === MSG.FALHA) {
      if (m.motivo === 'acesso') {
        ciclo.semAcesso.push(item.rotulo || item.chave)
        return 'semAcesso'
      }
      ciclo.falhas.push(item.rotulo || item.chave)
      // Coletor de versão anterior ainda aberto no RUB: não conhece o pedido.
      const desatualizado = /pedido desconhecido/i.test(m.mensagem || '')
      avisar(`Não deu para buscar: ${item.rotulo || item.chave}`, desatualizado ? 'O coletor aberto no RUB é de uma versão anterior do painel. Recarregue a página do RUB (F5) e clique no botão de atalho de novo.' : (m.mensagem || 'Erro no RUB.'))
      return 'falhou'
    }
    const vazio = m.tipo === MSG.DADOS && m.vazio

    if (item.tipo === 'itens') {
      const grupo = grupos.find(g => g.chave === item.grupo)
      if (!grupo) return 'concluido'
      if (vazio) {
        // O RUB respondeu "sem dados" para um dia cujas auditorias têm itens: não vale como atualizado (o dia
        // é buscado de novo na próxima importação) e vira aviso, em vez de deixar a auditoria parada sem avisar.
        const esperado = itensEsperadosDoDia(grupo)
        if (esperado > 0) {
          ciclo.falhas.push(item.rotulo || item.chave)
          avisar(`Não deu para buscar: ${item.rotulo || item.chave}`, `O RUB respondeu sem itens, mas as auditorias do dia somam ${esperado.toLocaleString('pt-BR')} itens. O dia será buscado de novo na próxima atualização.`)
          return 'falhou'
        }
        await rub.marcarAssinatura(grupo.chave, grupo.assinatura)
        return 'concluido'
      }
      // O coletor manda o relatório do dia em partes (uma por classe de produto, já conferidas com o
      // total de itens) ou inteiro; as linhas das partes se juntam e entram pelas mesmas regras.
      const partes = Array.isArray(m.partes) ? m.partes : [m.bytes]
      const linhas = []
      for (let k = 0; k < partes.length; k++) {
        const lido = await lerArquivo(m, `rub-${grupo.tipo}-${grupo.dia}-${k + 1}.xlsx`, COLUNAS_ESPERADAS[grupo.tipo], partes[k])
        if (!lido) return 'falhou'
        for (const linha of lido.linhas) linhas.push(linha)
      }
      // Com partes, a linha vira a posição no relatório juntado (cabeçalho na linha 1).
      if (partes.length > 1) linhas.forEach((linha, k) => { linha._linhaPlanilha = k + 2 })
      const r = await aplicarAuditoriaRub({ store: auditorias, grupo, linhas })
      await rub.registrarDivergencias(r.divergencias, { substituirChaves: [grupo.chave] })
      await rub.marcarAssinatura(grupo.chave, grupo.assinatura)
      ciclo.auditorias++
      if (r.criada) ciclo.criadas++
      return 'concluido'
    }
    if (item.tipo === 'estoque') {
      if (vazio) { avisar('O RUB não trouxe o estoque total', 'A planilha de produtos com estoque veio vazia. O estoque do painel não foi alterado.'); return 'falhou' }
      // Vem em partes (faixas de estoque, com sobreposição): junta e tira as linhas repetidas pelo código.
      const partes = Array.isArray(m.partes) ? m.partes : [m.bytes]
      const lidas = []
      for (let k = 0; k < partes.length; k++) {
        const lido = await lerArquivo(m, `rub-estoque-total-${k + 1}.xlsx`, COLUNAS_ESPERADAS.estoque, partes[k])
        if (!lido) return 'falhou'
        lidas.push(lido)
      }
      const linhas = juntarPorCodigo(lidas.map(l => l.linhas))
      const r = await estoque.importar(lidas[0].arquivo, { planilha: { linhas, colunas: Object.keys(linhas[0] || {}) } })
      const d = divergenciaEstoque(r.comEstoque, rub.quadros)
      if (d) avisar(AVISO_ESTOQUE, d.detalhe, 'estoque')
      else rub.dispensarAviso(`estoque|${AVISO_ESTOQUE}`)
      await rub.marcarUltima('estoque')
      return 'concluido'
    }
    if (item.tipo === 'naoVinculados') {
      let linhas = []
      if (!vazio) {
        const lido = await lerArquivo(m, 'rub-nao-vinculados.xlsx', COLUNAS_ESPERADAS.naoVinculados)
        if (!lido) return 'falhou'
        linhas = lido.linhas
      }
      await naoVinculados.sincronizar(linhas, auditorias.auditoriasValidas)
      return 'concluido'
    }
    if (item.tipo === 'validades') {
      if (vazio) {
        await vencimentos.limparVencimentos()
      } else {
        const lido = await lerArquivo(m, 'rub-validades.xlsx', COLUNAS_ESPERADAS.validades)
        if (!lido) return 'falhou'
        // Mesmas linhas que já estão no painel, importadas hoje: os prazos não mudaram, não precisa importar
        // de novo. Compara com o que está de fato guardado (uma planilha importada à mão no meio é percebida).
        const resumoLinhas = linhas => resumoTexto(JSON.stringify(linhas.map(l => [l['Código'], l['Data de validade'], l['Estoque atual'], l['Situação']])))
        const iguais = vencimentos.itens.length === lido.linhas.length && resumoLinhas(vencimentos.itens) === resumoLinhas(lido.linhas)
        const hoje = new Date().toDateString()
        if (!iguais || rub.assinaturas['arquivo|validades'] !== hoje) {
          await vencimentos.processarExcelVencimentos(lido.arquivo)
          await rub.marcarAssinatura('arquivo|validades', hoje)
        }
      }
      await rub.marcarUltima('validades')
      return 'concluido'
    }
    if (item.tipo === 'lista') {
      let linhas = Array.isArray(m.linhas) ? m.linhas : []
      const faltam = camposFaltando(linhas.filter(l => item.lista !== 'validadeLotes' || l.DATA_VALIDADE), CAMPOS_ESPERADOS[item.lista])
      if (faltam.length) avisar(`A lista "${item.rotulo}" do RUB mudou`, `Faltam os campos ${faltam.join(', ')}. Alguns números do painel podem ficar incompletos.`, 'colunas')
      // Lotes só dos produtos novos: junta com os lotes já guardados dos outros.
      if (item.lista === 'validadeLotes' && item.parcial) {
        const novos = new Set((item.codigos || []).map(String))
        linhas = [...rub.lista('validadeLotes').filter(l => !novos.has(String(l.CODIGO))), ...linhas]
      }
      if (item.lista === 'custos') linhas = juntarCustos(linhas, rub.lista('custos'))
      // Histórico de quem resolveu (tabela própria, acumula além da janela que o RUB manda).
      if (item.lista === 'tarefasAlteradas') { await acompanhamento.receberTarefas(linhas); await rub.marcarUltima(item.lista); return 'concluido' }
      if (item.lista === 'itensMovimentacoes') { await acompanhamento.receberBaixas(linhas); await rub.marcarUltima(item.lista); return 'concluido' }
      // Veio igual ao que já está guardado: não grava nem recalcula o painel, só confirma a hora.
      const assinatura = resumoTexto(JSON.stringify(linhas))
      if (rub.listas[item.lista]?.assinatura === assinatura) await rub.confirmarLista(item.lista)
      else await rub.salvarLista(item.lista, linhas, assinatura)
      if (!(item.lista === 'validadeLotes' && item.parcial)) await rub.marcarUltima(item.lista)
      if (item.lista === 'vinculos') { await rub.marcarUltima('cadastros'); await rub.marcarUltima('vinculosTodosLocais') }
      if (item.lista === 'movimentacoes') await rub.marcarUltima('movimentacoesTodas')
      // Quando cada item entrou e saiu das listas de alerta (para saber quando e por quem foi resolvido).
      const OCORRENCIAS = { rupturaExposicao: 'faltaGondola', estoqueNegativo: 'negativo' }
      const porCodigo = l => [String(l.CODIGO ?? '').trim(), { produto: String(l.NOME ?? '').trim(), detalhe: l.ESTOQUE_DISPONIVEL ?? null }]
      if (OCORRENCIAS[item.lista]) await acompanhamento.registrar(OCORRENCIAS[item.lista], new Map(linhas.map(porCodigo).filter(([c]) => c)))
      if (item.lista === 'foraDaVenda') {
        const noTransito = linhas.filter(l => /^TS\b|tr[aâ]nsito/i.test(String(l.LOCAL ?? '')) && quantidadeRub(l.QTD).valor > 0)
        await acompanhamento.registrar('transito', new Map(noTransito.map(l => [String(l.CODIGO ?? '').trim(), { produto: '', detalhe: quantidadeRub(l.QTD).valor }]).filter(([c]) => c)))
      }
      return 'concluido'
    }
    return 'concluido'
  }

  const concluir = async () => {
    rub.limparAvisosResolvidos()
    const fim = new Date()
    const lista = etapas()
    const partes = [`Painel atualizado às ${hora(fim)}.`]
    if (ciclo.auditorias) partes.push(`${ciclo.auditorias} ${ciclo.auditorias === 1 ? 'dia de auditoria atualizado' : 'dias de auditoria atualizados'}.`)
    const semAcesso = [...semAcessoResumo, ...ciclo.semAcesso]
    if (semAcesso.length) {
      partes.push(`Sem acesso no RUB: ${semAcesso.join(', ')}.`)
      avisar(AVISO_ACESSO, `O usuário que está logado no RUB não abre: ${semAcesso.join(', ')}. Esses dados não foram atualizados. Peça a um líder com acesso para entrar no RUB e clicar em "Atualizar painel", ou peça a liberação ao responsável pelo RUB.`, 'acesso')
    } else {
      rub.dispensarAviso(`acesso|${AVISO_ACESSO}`)
    }
    if (ciclo.falhas.length) partes.push(`${ciclo.falhas.length} ${ciclo.falhas.length === 1 ? 'item falhou' : 'itens falharam'} (veja os avisos na página inicial).`)
    const texto = partes.join(' ')
    await rub.concluirColeta({ ...ciclo, semAcesso, texto, etapas: lista })
    rub.atualizarColeta({ estado: 'concluido', texto, fracao: 1, fim: fim.toISOString(), etapas: lista })
    responder({ tipo: MSG.PROGRESSO, texto, fracao: 1, etapas: lista })
    responder({ tipo: MSG.CONCLUIDO, texto })
    clearTimeout(vigia)
    // Outras abas do painel abertas neste computador recarregam os dados (ver main.js).
    try { new BroadcastChannel(CANAL_PAINEL).postMessage({ tipo: 'rub-atualizado', em: fim.toISOString() }) } catch { /* navegador sem BroadcastChannel */ }
  }

  const processar = async () => {
    if (processando) return
    processando = true
    try {
      while (fila.length) {
        const m = fila.shift()
        const chave = m.item?.chave || m.chave
        marcar(chave, 'andamento', `Aplicando no painel: ${m.item?.rotulo || chave}`)
        let final
        try {
          final = await aplicar(m)
        } catch (e) {
          console.error('Erro ao aplicar dado do RUB', m.item, e)
          ciclo.falhas.push(m.item?.rotulo || chave)
          avisar(`Erro ao aplicar: ${m.item?.rotulo || chave}`, String(e?.message || e))
          final = 'falhou'
        }
        // Deu certo agora: some o aviso de falha que esse item tinha deixado antes.
        if (final === 'concluido') {
          const rotulo = m.item?.rotulo || chave
          rub.dispensarAviso(`falha|Não deu para buscar: ${rotulo}`)
          rub.dispensarAviso(`falha|Erro ao aplicar: ${rotulo}`)
        }
        marcar(chave, final, `${m.item?.rotulo || chave}: ${final === 'concluido' ? 'concluído' : final === 'semAcesso' ? 'sem acesso' : 'falhou'}`)
      }
    } finally {
      processando = false
    }
    if (fimRecebido && !fila.length && ciclo) await concluir()
  }

  // A loja do painel é a do primeiro acesso; o RUB de outra loja é recusado.
  const conferirLoja = (resumo) => {
    const numero = numeroDaLoja(resumo.loja)
    const configurada = String(configuracoes.loja?.numero || '').trim()
    if (configurada && numero && numero !== configurada) {
      return `Este painel está configurado para a loja ${configurada}, e o RUB aberto é da loja ${numero}. Abra o RUB da loja ${configurada}.`
    }
    if (numero && !configurada) configuracoes.loja.numero = numero
    if (resumo.loja && !String(configuracoes.relatorio?.unidade || '').trim()) configuracoes.relatorio.unidade = resumo.loja
    return null
  }

  const tratar = async (m) => {
    vigiar()
    if (m.tipo === MSG.OLA) {
      responder({ tipo: MSG.PRONTO, versao: VERSAO_PROTOCOLO, config: configColeta() })
      if (['ocioso', 'concluido', 'erro'].includes(rub.coleta.estado)) {
        rub.atualizarColeta({ estado: 'conectado', texto: 'Conectado ao RUB. Lendo as auditorias…', fracao: 0.02, inicio: new Date().toISOString(), origem, etapas: [] })
      }
      tirarParametro()
      return
    }
    if (m.tipo === MSG.RESUMO) {
      if (m.versao !== VERSAO_PROTOCOLO) {
        responder({ tipo: MSG.ERRO, mensagem: 'O painel foi atualizado. Recarregue a página do RUB e clique no botão de atalho de novo.' })
        rub.atualizarColeta({ estado: 'erro', texto: 'Versões diferentes do coletor e do painel. Recarregue a página do RUB e clique no botão de atalho de novo.' })
        return
      }
      grupos = agruparAuditoriasRub(m)
      const recusa = conferirLoja(m) || await rub.registrarResumo(m, grupos)
      if (recusa) {
        responder({ tipo: MSG.ERRO, mensagem: recusa })
        rub.atualizarColeta({ estado: 'erro', texto: recusa })
        return
      }
      semAcessoResumo = Array.isArray(m.semAcesso) ? m.semAcesso : []
      // Vínculos guardados no formato antigo (só locais de pega, sem PEGA): busca de novo já neste ciclo,
      // agora com todos os locais ativos, para o Estoque achar o local de quem não aparece nas auditorias.
      const vinculos = rub.lista('vinculos')
      // Uma vez só (marca `vinculosTodosLocais`), para não repetir a cada ciclo se o coletor ainda for o antigo.
      const vinculosAntigos = vinculos.length > 0 && !('PEGA' in vinculos[0]) && !rub.ultimas.vinculosTodosLocais
      // Movimentações guardadas pelo coletor anterior (só as em andamento, filtro ATIVO): busca todas já neste
      // ciclo, sem esperar as 2 h. Uma vez só (marca `movimentacoesTodas`).
      const movimentacoesAntigas = !rub.ultimas.movimentacoesTodas
      const ultimas = { ...rub.ultimas, ...(vinculosAntigos ? { cadastros: null } : {}), ...(movimentacoesAntigas ? { movimentacoes: null, itensMovimentacoes: null } : {}) }
      // Lotes de validade: os produtos da lista de validades guardada (a deste ciclo chega depois).
      const codigosValidade = [...new Set(vencimentos.itens.map(i => String(i._codigo ?? '').trim()).filter(Boolean))]
      const codigosComLotes = [...new Set(rub.lista('validadeLotes').map(l => String(l.CODIGO ?? '').trim()).filter(Boolean))]
      // Auditorias ainda abertas no painel: o dia delas é buscado de novo mesmo que o RUB pareça igual.
      const programaDoTipo = tipo => (tipo === 'Etiqueta' ? 'etiqueta' : 'presenca')
      const abertasNoPainel = auditorias.auditorias.filter(a => !a.cancelamento && a.status !== 'fechada').map(a => `${programaDoTipo(a.tipo)}|${String(a.data).slice(0, 10)}`)
      const pedido = planejarPedido({ grupos, estado: { assinaturas: rub.assinaturas, ultimas }, codigosValidade, codigosComLotes, movimentacoesConhecidas: requisicoesFinalizadas(acompanhamento.baixas), abertasNoPainel })
      itens = pedido.itens
      status = Object.fromEntries(itens.map(i => [i.chave, 'pendente']))
      fila = []
      fimRecebido = false
      ciclo = { inicio: new Date().toISOString(), origem, loja: m.loja, itens: itens.length, auditorias: 0, criadas: 0, falhas: [], semAcesso: [] }
      responder({ tipo: MSG.PEDIDO, itens })
      andamento(`Buscando ${itens.length} itens no RUB…`)
      return
    }
    if (m.tipo === MSG.BUSCANDO) {
      if (ciclo && status[m.chave] === 'pendente') marcar(m.chave, 'andamento', `Buscando no RUB: ${itens.find(i => i.chave === m.chave)?.rotulo || m.chave}`)
      return
    }
    if (m.tipo === MSG.ARQUIVO || m.tipo === MSG.DADOS || m.tipo === MSG.FALHA) {
      if (!ciclo) return
      fila.push(m)
      processar()
      return
    }
    if (m.tipo === MSG.FIM) {
      fimRecebido = true
      processar()
    }
  }

  window.addEventListener('message', (ev) => {
    const m = ev.data
    if (!m || typeof m.tipo !== 'string' || !m.tipo.startsWith('rub:')) return
    const rubJanela = janela || window.opener
    if (!origemRubValida(ev.origin) || !rubJanela || ev.source !== rubJanela) return
    fonte = ev.source
    origem = ev.origin
    tratar(m).catch((e) => {
      console.error('Erro na atualização pelo RUB', e)
      rub.atualizarColeta({ estado: 'erro', texto: String(e?.message || e) })
      responder({ tipo: MSG.ERRO, mensagem: String(e?.message || e) })
    })
  })
}

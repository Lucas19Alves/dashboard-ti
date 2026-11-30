import { db } from '../../db/appDb'
import { limparAlteracoes, marcarBackupFeito } from './lembreteBackup'
import { carregarLayoutSalvo, layoutValido, salvarLayout } from '../auditoria/mapaLoja'
import { configuracoes as configuracoesSistema } from '../../composables/useConfiguracoes'
import { useAparencia } from '../../composables/useAparencia'

import { lerArquivoBackup, montarArquivoBackup } from './backupFormato'
import { CHAVE_INFO_ESTOQUE } from '../../stores/estoqueTotalStore'
import { corrigirEstoqueDosItens } from '../auditoria/itemAuditoria'
import { hojeISO } from '../data'

const STATUS_STORAGE_KEY = 'dashboard_ti_auditorias_status'
// 3: dados em formato colunar compacto (ver backupCompacto.js). 1 e 2 continuam sendo lidos.
const BACKUP_VERSION = 3

// Montar/ler o arquivo no Web Worker; se ele falhar (navegador antigo, testes), roda aqui mesmo.
let worker = null
let proximoId = 0
const pendentes = new Map()
const obterWorker = () => {
  if (worker || typeof Worker === 'undefined') return worker
  try {
    worker = new Worker(new URL('../../workers/backup.worker.js', import.meta.url), { type: 'module' })
  } catch {
    return null
  }
  worker.onmessage = ({ data }) => {
    const p = pendentes.get(data.id)
    if (!p) return
    pendentes.delete(data.id)
    if (data.erro) p.reject(new Error(data.erro))
    else p.resolve(data.resultado)
  }
  worker.onerror = (evento) => {
    evento.preventDefault?.()
    for (const p of pendentes.values()) p.reject(Object.assign(new Error('worker'), { semWorker: true }))
    pendentes.clear()
    worker?.terminate()
    worker = null
  }
  return worker
}
const noWorker = (mensagem, local) => {
  const w = obterWorker()
  if (!w) return local()
  return new Promise((resolve, reject) => {
    const id = ++proximoId
    pendentes.set(id, { resolve, reject })
    w.postMessage({ ...mensagem, id })
  }).catch(erro => (erro?.semWorker ? local() : Promise.reject(erro)))
}

const limparStatusLocalLegado = () => {
  try {
    localStorage.removeItem(STATUS_STORAGE_KEY)
  } catch {
    // A importação continua válida quando o navegador bloqueia o localStorage.
  }
}

const baixarBlob = (blob, nome) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

const criarNomeBackup = (compactado) => {
  const agora = new Date()
  const data = hojeISO(agora)
  const hora = agora.toTimeString().slice(0, 8).replaceAll(':', '-')
  return `dashboard-loja-backup-${data}-${hora}.json${compactado ? '.gz' : ''}`
}

export const validarBackup = (dados) => {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new Error('O arquivo não contém um backup válido.')
  }

  if (!Number.isInteger(dados.versao) || dados.versao < 1 || dados.versao > BACKUP_VERSION) {
    throw new Error('A versão deste backup não é compatível com o sistema.')
  }

  if (!Array.isArray(dados.auditorias) || !Array.isArray(dados.vencimentos)) {
    throw new Error('Backup inválido: auditorias ou vencimentos estão ausentes.')
  }

  const registroInvalido = [...dados.auditorias, ...dados.vencimentos]
    .some(item => !item || typeof item !== 'object' || Array.isArray(item))

  if (registroInvalido) {
    throw new Error('Backup inválido: um ou mais registros estão corrompidos.')
  }

  // Configurações são opcionais (backups antigos não têm); se vierem, precisam ser válidas.
  const mapa = dados.configuracoes?.mapaLoja
  if (mapa != null && !layoutValido(mapa)) {
    throw new Error('Backup inválido: o layout do mapa da loja está corrompido.')
  }

  return dados
}

const numero = valor => Number.isFinite(Number(valor)) ? Number(valor) : 0

const converterSessaoRegional = (sessao, regiao, indice) => {
  const lojas = Array.isArray(sessao.stores) ? sessao.stores : []
  const resumo = sessao.summary && typeof sessao.summary === 'object' ? sessao.summary : {}
  const data = sessao.isoDate || sessao.weekStart || ''
  const hoje = hojeISO()
  const status = data && data < hoje ? 'fechada' : 'em_andamento'
  const totalItens = numero(resumo.totalSku)
  const itensPendentes = numero(resumo.pendingItems)
  const totalLidos = numero(resumo.updatedItems) || Math.max(0, totalItens - itensPendentes)
  const porLoja = Object.fromEntries(lojas.map((loja, lojaIndice) => {
    const nome = loja.name || loja.code || `Loja ${lojaIndice + 1}`
    return [nome, {
      lidos: numero(loja.updatedItems),
      pendentes: numero(loja.pendingItems),
      comProblema: numero(loja.outdatedItems),
      desatualizados: numero(loja.outdatedItems),
      total: numero(loja.totalSku),
      cancelada: Boolean(loja.cancelled || loja.isCancelled)
    }]
  }))
  const dados = lojas.map(loja => ({
    Código: loja.code || '',
    Produto: loja.name || '',
    Setor: loja.name || regiao || 'Regional',
    Local: loja.name || '',
    Situação: loja.cancelled || loja.isCancelled ? 'Auditoria cancelada' : loja.status || 'Ativa',
    'Estoque atual': numero(loja.totalSku),
    _regional: true,
    _totalSku: numero(loja.totalSku),
    _pendentes: numero(loja.pendingItems),
    _atualizados: numero(loja.updatedItems),
    _desatualizados: numero(loja.outdatedItems),
    _percentualLido: numero(loja.readPct),
    _percentualPendente: numero(loja.pendingPct),
    _precisao: numero(loja.accuracyPct),
    _cancelada: Boolean(loja.cancelled || loja.isCancelled)
  }))
  const analise = {
    totalItens,
    totalLidos,
    itensLidos: totalLidos,
    itensLidosCorretamente: totalLidos,
    itensPendentes,
    itensAtualizados: numero(resumo.updatedItems),
    itensDesatualizados: numero(resumo.outdatedItems),
    itensLidosComProblema: numero(resumo.outdatedItems),
    itensComEstoqueZero: 0,
    itensLidoNaoPertence: 0,
    itensComEstoqueZeroDetalhes: [],
    itensLidoNaoPertenceDetalhes: [],
    parcialPercentual: numero(resumo.pendingPct),
    percentualConclusao: numero(resumo.readPct),
    usuarios: [],
    porUsuario: {},
    porSetor: porLoja,
    porLocal: porLoja,
    setoresParados: lojas.filter(loja => numero(loja.updatedItems) === 0).map(loja => loja.name || loja.code),
    locaisSemLeitura: lojas.filter(loja => numero(loja.updatedItems) === 0).map(loja => loja.name || loja.code),
    regional: {
      regiao,
      sessaoId: sessao.id || `sessao-${indice + 1}`,
      dia: sessao.dayLabel || '',
      arquivoOrigem: sessao.sourceFile || '',
      enviadoEm: sessao.uploadedAt || '',
      resumo,
      previsao: sessao.forecast || null
    }
  }

  return {
    data,
    tipo: sessao.auditType || 'Presença',
    sku: totalItens,
    status,
    dados,
    analise,
    parcial: analise.parcialPercentual,
    total: totalItens,
    metaAlcancada: analise.parcialPercentual <= 3,
    origem: 'backup-regional'
  }
}

export const normalizarFormatoBackup = dados => {
  if (dados && Array.isArray(dados.sessions)) {
    const regiao = dados.regionId || 'regional'
    return {
      versao: BACKUP_VERSION,
      geradoEm: dados.exportedAt || new Date().toISOString(),
      auditorias: dados.sessions.map((sessao, indice) => converterSessaoRegional(sessao || {}, regiao, indice)),
      vencimentos: [],
      origem: 'backup-regional',
      regiao
    }
  }

  if (dados && Array.isArray(dados.auditorias) && Array.isArray(dados.vencimentos) && dados.versao == null) {
    return { ...dados, versao: 1, origem: 'backup-json-legado' }
  }

  return dados
}

// Preferências salvas no navegador que vão no backup: escolhas dos relatórios,
// ajustes manuais da escala e visualização do plano.
const PREFIXOS_PREFERENCIAS = ['dashboard_ti_relatorio_', 'dashboard_ti_escala_', 'dashboard_ti_plano_visao']
const lerPreferencias = () => {
  const prefs = {}
  try {
    for (const chave of Object.keys(localStorage)) {
      if (PREFIXOS_PREFERENCIAS.some(p => chave.startsWith(p))) prefs[chave] = localStorage.getItem(chave)
    }
  } catch {}
  return prefs
}
const copia = v => JSON.parse(JSON.stringify(v))

// Restaura configurações, aparência e preferências trazidas pelo backup (só o que vier nele).
const restaurarConfiguracoes = (cfg = {}) => {
  if (cfg.sistema && typeof cfg.sistema === 'object') {
    for (const grupo of Object.keys(configuracoesSistema)) {
      if (cfg.sistema[grupo] && typeof cfg.sistema[grupo] === 'object') Object.assign(configuracoesSistema[grupo], cfg.sistema[grupo])
    }
  }
  if (cfg.aparencia && typeof cfg.aparencia === 'object') Object.assign(useAparencia().estado, cfg.aparencia)
  if (cfg.preferencias && typeof cfg.preferencias === 'object') {
    try {
      for (const [chave, valor] of Object.entries(cfg.preferencias)) {
        if (PREFIXOS_PREFERENCIAS.some(p => chave.startsWith(p)) && typeof valor === 'string') localStorage.setItem(chave, valor)
      }
    } catch {}
  }
}

// Monta o arquivo de backup: formato colunar compacto + gzip, gerado no Web Worker.
export const gerarBackupArquivo = async () => {
  const [auditorias, vencimentos, planosAcao, naoVinculados, estoqueTotal, estoqueTotalInfo, estoqueFotos, estoqueFotoItens, validadeFotos, validadeFotoItens, acompanhamento] = await Promise.all([
    db.auditorias.toArray(), db.vencimentos.toArray(), db.planosAcao.toArray(), db.naoVinculados.toArray(),
    db.estoqueTotal.toArray(), db.config.get(CHAVE_INFO_ESTOQUE), db.estoqueFotos.toArray(), db.estoqueFotoItens.toArray(),
    db.validadeFotos.toArray(), db.validadeFotoItens.toArray(), db.acompanhamento.toArray()
  ])
  // Os itens ficam em outra tabela no banco; no arquivo, continuam dentro de cada auditoria.
  const itens = new Map((await db.itensAuditoria.toArray()).map(r => [r.auditoriaId, r.dados]))
  const conteudo = {
    auditorias: auditorias.map(a => ({ ...a, dados: itens.get(a.id) || a.dados || [], status: a.status || 'em_andamento' })),
    vencimentos,
    planosAcao,
    naoVinculados,
    estoqueTotal,
    estoqueTotalInfo: estoqueTotalInfo || null,
    estoqueFotos,
    estoqueFotoItens,
    validadeFotos,
    validadeFotoItens,
    acompanhamento
  }
  const extras = {
    versao: BACKUP_VERSION,
    geradoEm: new Date().toISOString(),
    configuracoes: {
      mapaLoja: carregarLayoutSalvo(),
      sistema: copia(configuracoesSistema),
      aparencia: copia(useAparencia().estado),
      preferencias: lerPreferencias()
    }
  }
  const { blob, compactado, tamanhoJson } = await noWorker({ acao: 'montar', conteudo, extras }, () => montarArquivoBackup(conteudo, extras))
  return {
    blob,
    nome: criarNomeBackup(compactado),
    compactado,
    tamanhoOriginal: tamanhoJson,
    tamanhoFinal: blob.size
  }
}

export const exportarBackupJson = async () => {
  const { blob, nome, ...info } = await gerarBackupArquivo()
  baixarBlob(blob, nome)
  marcarBackupFeito()
  return info
}

export const importarBackupJson = async (file) => {
  if (!file || typeof file.slice !== 'function') {
    throw new Error('Selecione um arquivo de backup válido.')
  }

  // Leitura, descompactação e expansão do formato compacto rodam no Web Worker.
  const bruto = await noWorker({ acao: 'ler', file }, () => lerArquivoBackup(file))
  const dados = validarBackup(normalizarFormatoBackup(bruto))

  const auditorias = dados.auditorias
  const vencimentos = dados.vencimentos

  // A validação acontece antes desta transação para nunca apagar a base atual
  // por causa de um arquivo incompleto ou de formato incorreto.
  // Planos de ação só são substituídos quando o backup os traz (backups antigos não têm).
  const planosAcao = Array.isArray(dados.planosAcao) ? dados.planosAcao.filter(p => p && typeof p === 'object') : null
  const naoVinculados = Array.isArray(dados.naoVinculados) ? dados.naoVinculados.filter(n => n && typeof n === 'object' && n.codigo) : null
  // Estoque total: só nos backups que o trazem (os anteriores mantêm a planilha atual).
  const estoqueTotal = Array.isArray(dados.estoqueTotal) ? dados.estoqueTotal.filter(n => n && typeof n === 'object' && n.codigo) : null
  const estoqueTotalInfo = dados.estoqueTotalInfo && typeof dados.estoqueTotalInfo === 'object' ? dados.estoqueTotalInfo : null
  // Histórico do estoque: idem (backups sem ele mantêm o histórico atual).
  const estoqueFotos = Array.isArray(dados.estoqueFotos) ? dados.estoqueFotos.filter(f => f && typeof f === 'object' && f.id) : null
  const estoqueFotoItens = Array.isArray(dados.estoqueFotoItens) ? dados.estoqueFotoItens.filter(f => f && typeof f === 'object' && f.id && Array.isArray(f.itens)) : null
  // Histórico das validades: idem.
  const validadeFotos = Array.isArray(dados.validadeFotos) ? dados.validadeFotos.filter(f => f && typeof f === 'object' && f.id) : null
  const validadeFotoItens = Array.isArray(dados.validadeFotoItens) ? dados.validadeFotoItens.filter(f => f && typeof f === 'object' && f.id && Array.isArray(f.itens)) : null
  // Acompanhamento (quem resolveu): idem.
  const acompanhamento = Array.isArray(dados.acompanhamento) ? dados.acompanhamento.filter(r => r && typeof r === 'object' && r.chave) : null
  await db.transaction('rw', [db.auditorias, db.itensAuditoria, db.vencimentos, db.planosAcao, db.naoVinculados, db.estoqueTotal, db.estoqueFotos, db.estoqueFotoItens, db.validadeFotos, db.validadeFotoItens, db.acompanhamento, db.config], async () => {
    await db.auditorias.clear()
    await db.itensAuditoria.clear()
    await db.vencimentos.clear()
    // Backups antigos guardam o estoque dos itens por KG lido errado ("9.051,374 KG" → 9,051).
    for (const a of auditorias) corrigirEstoqueDosItens(a.dados)
    if (auditorias.length) {
      // Resumo numa tabela, itens na outra (o id vem do arquivo; sem ele, o banco cria um).
      const ids = await db.auditorias.bulkAdd(auditorias.map(({ dados, ...resumo }) => resumo), { allKeys: true })
      await db.itensAuditoria.bulkPut(auditorias.map((a, i) => ({ auditoriaId: ids[i], dados: Array.isArray(a.dados) ? a.dados : [] })))
    }
    if (vencimentos.length) await db.vencimentos.bulkAdd(vencimentos)
    if (planosAcao) {
      await db.planosAcao.clear()
      if (planosAcao.length) await db.planosAcao.bulkAdd(planosAcao)
    }
    if (naoVinculados) {
      await db.naoVinculados.clear()
      if (naoVinculados.length) await db.naoVinculados.bulkPut(naoVinculados)
    }
    if (estoqueTotal) {
      await db.estoqueTotal.clear()
      await db.config.delete(CHAVE_INFO_ESTOQUE)
      if (estoqueTotal.length) await db.estoqueTotal.bulkPut(estoqueTotal)
      if (estoqueTotal.length && estoqueTotalInfo) await db.config.put({ ...estoqueTotalInfo, chave: CHAVE_INFO_ESTOQUE })
    }
    if (estoqueFotos && estoqueFotoItens) {
      await db.estoqueFotos.clear()
      await db.estoqueFotoItens.clear()
      if (estoqueFotos.length) await db.estoqueFotos.bulkPut(estoqueFotos)
      if (estoqueFotoItens.length) await db.estoqueFotoItens.bulkPut(estoqueFotoItens)
    }
    if (validadeFotos && validadeFotoItens) {
      await db.validadeFotos.clear()
      await db.validadeFotoItens.clear()
      if (validadeFotos.length) await db.validadeFotos.bulkPut(validadeFotos)
      if (validadeFotoItens.length) await db.validadeFotoItens.bulkPut(validadeFotoItens)
    }
    if (acompanhamento) {
      await db.acompanhamento.clear()
      if (acompanhamento.length) await db.acompanhamento.bulkPut(acompanhamento)
    }
  })

  limparStatusLocalLegado()
  limparAlteracoes()
  // Restaura o layout do mapa só quando o backup tem um; senão mantém o atual.
  if (dados.configuracoes?.mapaLoja) salvarLayout(dados.configuracoes.mapaLoja)
  restaurarConfiguracoes(dados.configuracoes)

  return { auditorias, vencimentos, versao: dados.versao, origem: dados.origem || 'dashboard-ti' }
}

import Dexie from 'dexie'
import { db } from './appDb'
import { montarArquivoBackup } from '../utils/backup/backupFormato'

// Cópia de segurança antes de mudar a versão do banco. Quando uma versão nova do sistema traz o banco
// numa versão acima da que está no navegador, antes de abrir (e migrar) lê o banco como está, monta um
// arquivo de backup no formato de sempre (pode ser importado em Configurações › Backup e dados) e guarda
// num banco separado (`dashboard_ti_seguranca`). Ficam as 2 últimas cópias.

const NOME_BANCO = 'dashboard_ti_db'
const NOME_SEGURANCA = 'dashboard_ti_seguranca'
const MAX_COPIAS = 2
const VERSAO_BACKUP = 3
const CHAVE_INFO_ESTOQUE = 'estoqueTotal'

// Versão do banco no navegador (a do IndexedDB; o Dexie usa versão × 10). 0 = não existe.
const versaoNoNavegador = () => new Promise((resolve) => {
  let criando = false
  const r = indexedDB.open(NOME_BANCO)
  r.onupgradeneeded = () => { criando = true; r.transaction.abort() }
  r.onsuccess = () => { const v = r.result.version; r.result.close(); resolve(criando ? 0 : v) }
  r.onerror = () => resolve(0)
})

const bancoDeCopias = () => {
  const b = new Dexie(NOME_SEGURANCA)
  b.version(1).stores({ copias: 'id, em' })
  return b
}

// Tabelas do banco antigo → conteúdo do backup (os itens voltam para dentro de cada auditoria).
export const conteudoDoBanco = (tabelas) => {
  const itens = new Map((tabelas.itensAuditoria || []).map(r => [r.auditoriaId, r.dados]))
  const { itensAuditoria: _itens, config, rub: _rub, ...resto } = tabelas
  return {
    ...resto,
    auditorias: (tabelas.auditorias || []).map(a => ({ ...a, dados: itens.get(a.id) || a.dados || [], status: a.status || 'em_andamento' })),
    vencimentos: tabelas.vencimentos || [],
    estoqueTotalInfo: (config || []).find(c => c.chave === CHAVE_INFO_ESTOQUE) || null
  }
}

export const protegerMigracao = async ({ indexedDBDisponivel = typeof indexedDB !== 'undefined' } = {}) => {
  if (!indexedDBDisponivel) return null
  const antes = await versaoNoNavegador()
  const depois = Math.round(db.verno * 10)
  if (!antes || antes >= depois) return null
  // Abre o banco como está (sem declarar versões: o Dexie lê o esquema existente) e copia tudo.
  const antigo = new Dexie(NOME_BANCO)
  let tabelas = {}
  try {
    await antigo.open()
    for (const t of antigo.tables) tabelas[t.name] = await t.toArray()
  } finally { antigo.close() }
  const registros = Object.values(tabelas).reduce((s, l) => s + l.length, 0)
  if (!registros) return null
  const em = new Date().toISOString()
  const { blob } = await montarArquivoBackup(conteudoDoBanco(tabelas), { versao: VERSAO_BACKUP, geradoEm: em, origem: 'antes-da-atualizacao-do-banco', versaoBanco: antes / 10 })
  tabelas = null
  const copias = bancoDeCopias()
  try {
    const copia = { id: `v${antes / 10}-${em}`, em, deVersao: antes / 10, paraVersao: depois / 10, registros, tamanho: blob.size, blob }
    await copias.copias.put(copia)
    const todas = await copias.copias.orderBy('em').reverse().toArray()
    for (const velha of todas.slice(MAX_COPIAS)) await copias.copias.delete(velha.id)
    return { id: copia.id, deVersao: copia.deVersao, paraVersao: copia.paraVersao, registros, tamanho: blob.size }
  } finally { copias.close() }
}

// Para a tela de Backup e dados: as cópias guardadas (sem o arquivo) e o arquivo de uma delas.
export const listarCopiasDeSeguranca = async () => {
  const copias = bancoDeCopias()
  try { return (await copias.copias.orderBy('em').reverse().toArray()).map(({ blob, ...resto }) => resto) } catch { return [] } finally { copias.close() }
}
export const arquivoDaCopia = async (id) => {
  const copias = bancoDeCopias()
  try { return (await copias.copias.get(id))?.blob || null } finally { copias.close() }
}

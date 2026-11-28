import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { db } from '../db/appDb'
import { numeroDaLoja } from '../rub/protocolo'
import { avisosResolvidos } from '../rub/planejamento'

// Estado da integração com o RUB (src/rub): quando foi a última coleta, o que já foi importado
// (assinatura de cada dia de auditoria), as listas em JSON, os quadros oficiais e as divergências.
// Fica na tabela `rub` do navegador, um registro por chave; não entra no backup.

const MAX_DIVERGENCIAS = 200
const MAX_HISTORICO = 60
const simples = v => JSON.parse(JSON.stringify(v ?? null))

export const useRubStore = defineStore('rub', () => {
  const info = ref({ loja: '', lojaNumero: null, versaoRub: '', origemRub: '', ultimaColeta: null, ultimoResumo: null })
  const assinaturas = ref({})
  const ultimas = ref({})
  const grupos = shallowRef([])
  const quadros = shallowRef({})
  const listas = shallowRef({}) // { nome: { linhas, em, assinatura } }
  const divergencias = ref([])
  const avisos = ref([])
  const historico = ref([])
  // Coleta em andamento (não persiste): estado = ocioso | conectado | recebendo | concluido | erro
  const coleta = ref({ estado: 'ocioso', texto: '', fracao: 0, inicio: null, fim: null, origem: '', etapas: [] })

  const salvar = (chave, valor) => db.rub.put({ chave, valor: simples(valor) }).catch(e => console.error('Erro ao salvar dados do RUB', chave, e))

  const carregar = async () => {
    const registros = await db.rub.toArray()
    const porChave = new Map(registros.map(r => [r.chave, r.valor]))
    info.value = { ...info.value, ...(porChave.get('info') || {}) }
    assinaturas.value = porChave.get('assinaturas') || {}
    ultimas.value = porChave.get('ultimas') || {}
    grupos.value = porChave.get('grupos') || []
    quadros.value = porChave.get('quadros') || {}
    divergencias.value = porChave.get('divergencias') || []
    avisos.value = porChave.get('avisos') || []
    historico.value = porChave.get('historico') || []
    const l = {}
    for (const [chave, valor] of porChave) if (chave.startsWith('lista:')) l[chave.slice(6)] = valor
    listas.value = l
    limparAvisosResolvidos()
  }

  // Resumo de um ciclo: loja, versão do RUB, auditorias agrupadas por dia e quadros do Dashboard.
  // Devolve um erro (texto) quando a coleta deve ser recusada.
  const registrarResumo = async (resumo, novosGrupos) => {
    const numero = numeroDaLoja(resumo.loja)
    if (info.value.versaoRub && resumo.versaoRub && resumo.versaoRub !== info.value.versaoRub) {
      registrarAviso({ tipo: 'versao', titulo: `O RUB foi atualizado (${info.value.versaoRub} → ${resumo.versaoRub})`, detalhe: 'Confira se os números do painel continuam batendo com os do RUB em Análise → Divergências com o RUB.' })
    }
    info.value = { ...info.value, loja: resumo.loja || info.value.loja, lojaNumero: numero || info.value.lojaNumero, versaoRub: resumo.versaoRub || info.value.versaoRub, origemRub: resumo.origemRub || info.value.origemRub, ultimoResumo: resumo.coletadoEm || new Date().toISOString() }
    grupos.value = novosGrupos
    quadros.value = resumo.quadros || {}
    await Promise.all([salvar('info', info.value), salvar('grupos', novosGrupos), salvar('quadros', quadros.value)])
    return null
  }

  const marcarAssinatura = async (chave, assinatura) => {
    assinaturas.value = { ...assinaturas.value, [chave]: assinatura }
    await salvar('assinaturas', assinaturas.value)
  }
  const marcarUltima = async (chave, quando = new Date().toISOString()) => {
    ultimas.value = { ...ultimas.value, [chave]: quando }
    await salvar('ultimas', ultimas.value)
  }
  const salvarLista = async (nome, linhas, assinatura = null) => {
    const valor = { linhas: Array.isArray(linhas) ? linhas : [], em: new Date().toISOString(), assinatura }
    listas.value = { ...listas.value, [nome]: valor }
    await salvar(`lista:${nome}`, valor)
  }
  // A lista veio igual: só atualiza a hora, sem avisar a tela (nada a recalcular).
  const confirmarLista = async (nome) => {
    const valor = listas.value[nome]
    if (!valor) return
    valor.em = new Date().toISOString()
    await salvar(`lista:${nome}`, valor)
  }

  // Divergência: uma por tipo e chave (a mais recente vale); some quando o ciclo seguinte não a repete.
  const registrarDivergencias = async (lista, { substituirChaves = [] } = {}) => {
    const agora = new Date().toISOString()
    const limpar = new Set(substituirChaves)
    const novas = new Map(divergencias.value.filter(d => !limpar.has(d.chave)).map(d => [`${d.tipo}|${d.chave}`, d]))
    for (const d of lista || []) novas.set(`${d.tipo}|${d.chave}`, { ...d, em: agora })
    divergencias.value = [...novas.values()].sort((a, b) => String(b.em).localeCompare(String(a.em))).slice(0, MAX_DIVERGENCIAS)
    await salvar('divergencias', divergencias.value)
  }

  const registrarAviso = (aviso) => {
    const chave = `${aviso.tipo}|${aviso.titulo}`
    avisos.value = [{ ...aviso, chave, em: new Date().toISOString() }, ...avisos.value.filter(a => a.chave !== chave)].slice(0, 50)
    salvar('avisos', avisos.value)
  }
  // Avisos de falha de uma lista que já foi trazida com sucesso depois deles.
  const limparAvisosResolvidos = () => {
    const resolvidos = new Set(avisosResolvidos(avisos.value, listas.value))
    if (!resolvidos.size) return
    avisos.value = avisos.value.filter(a => !resolvidos.has(a.chave))
    salvar('avisos', avisos.value)
  }
  const dispensarAviso = (chave) => {
    avisos.value = avisos.value.filter(a => a.chave !== chave)
    salvar('avisos', avisos.value)
  }

  const concluirColeta = async (registro) => {
    const fim = new Date().toISOString()
    info.value = { ...info.value, ultimaColeta: fim }
    historico.value = [{ ...registro, fim }, ...historico.value].slice(0, MAX_HISTORICO)
    await Promise.all([salvar('info', info.value), salvar('historico', historico.value)])
  }

  const atualizarColeta = (parcial) => { coleta.value = { ...coleta.value, ...parcial } }

  // Esquece tudo o que veio do RUB (não mexe nas auditorias, validades e estoque já importados).
  const apagar = async () => {
    await db.rub.clear()
    info.value = { loja: '', lojaNumero: null, versaoRub: '', origemRub: '', ultimaColeta: null, ultimoResumo: null }
    assinaturas.value = {}
    ultimas.value = {}
    grupos.value = []
    quadros.value = {}
    listas.value = {}
    divergencias.value = []
    avisos.value = []
    historico.value = []
  }

  const lista = nome => listas.value[nome]?.linhas || []
  const temDados = computed(() => Boolean(info.value.ultimaColeta || grupos.value.length))

  return {
    info, assinaturas, ultimas, grupos, quadros, listas, divergencias, avisos, historico, coleta, temDados,
    carregar, registrarResumo, marcarAssinatura, marcarUltima, salvarLista, confirmarLista, registrarDivergencias,
    registrarAviso, dispensarAviso, limparAvisosResolvidos, concluirColeta, atualizarColeta, apagar, lista
  }
})

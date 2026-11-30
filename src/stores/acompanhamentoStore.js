import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { db } from '../db/appDb'
import { atualizarOcorrencias, juntarBaixas, juntarTarefas } from '../utils/acompanhamento/acompanhamento'

// Registros que mostram quem resolveu cada problema (utils/acompanhamento): histórico das tarefas de
// validade e dos produtos das movimentações internas que o RUB traz (só os últimos dias de cada vez; aqui
// ficam 120 dias) e o registro de quando cada item entrou e saiu das listas do RUB. Tabela própria
// (`acompanhamento`), fora da tabela do RUB: apagar os dados do RUB não apaga o histórico; vai no backup.
const simples = v => JSON.parse(JSON.stringify(v ?? null))

export const useAcompanhamentoStore = defineStore('acompanhamento', () => {
  const tarefas = shallowRef([])
  const baixas = shallowRef([])
  const registro = shallowRef([])

  const salvar = (chave, valor) => db.acompanhamento.put({ chave, valor: simples(valor) }).catch(e => console.error('Erro ao salvar o acompanhamento', chave, e))

  const carregar = async () => {
    const porChave = new Map((await db.acompanhamento.toArray()).map(r => [r.chave, r.valor]))
    tarefas.value = porChave.get('tarefas') || []
    baixas.value = porChave.get('baixas') || []
    registro.value = porChave.get('registro') || []
  }

  const receberTarefas = async (linhas) => {
    tarefas.value = juntarTarefas(linhas, tarefas.value)
    await salvar('tarefas', tarefas.value)
  }
  const receberBaixas = async (linhas) => {
    baixas.value = juntarBaixas(linhas, baixas.value)
    await salvar('baixas', baixas.value)
  }
  // tipo: faltaGondola | negativo | transito; atuais: Map código → { produto, detalhe }
  const registrar = async (tipo, atuais, agora = new Date().toISOString()) => {
    registro.value = atualizarOcorrencias(registro.value, tipo, atuais, agora)
    await salvar('registro', registro.value)
  }

  return { tarefas, baixas, registro, carregar, receberTarefas, receberBaixas, registrar }
})

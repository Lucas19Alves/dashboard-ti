import { defineStore } from 'pinia'
import { ref } from 'vue'
import { db } from '../db/appDb'
import { registrarAlteracao } from '../utils/backup/lembreteBackup'
import { lerPlanilha } from '../utils/planilha'
import { hojeISO } from '../utils/data'
import { mesclarImportacao, mesclarImportacaoDoDia, tratarPlanilha } from '../utils/estoque/naoVinculados'
import { useRubStore } from './rubStore'
import { useEstoqueTotalStore } from './estoqueTotalStore'

const simples = v => JSON.parse(JSON.stringify(v))

export const useNaoVinculadosStore = defineStore('naoVinculados', () => {
  const itens = ref([])
  // Vínculos do RUB e estoque total completam a sugestão de local pela classe.
  const fontes = () => ({ vinculos: useRubStore().lista('vinculos'), estoque: useEstoqueTotalStore().itens })

  const carregar = async () => {
    itens.value = await db.naoVinculados.toArray()
  }

  const importar = async (file, auditorias) => {
    const { linhas, colunas } = await lerPlanilha(file)
    if (!colunas.some(c => /^c[oó]digo$/i.test(c))) throw new Error('A planilha não tem a coluna Código.')
    const novos = tratarPlanilha(linhas, auditorias, fontes())
    // Planilha só com o cabeçalho = nenhum item sem local hoje: a lista fica zerada. Linhas sem código, não.
    if (!novos.length && linhas.length) throw new Error('Nenhum item com código na planilha.')
    const resultado = mesclarImportacao(await db.naoVinculados.toArray(), novos, hojeISO())
    await db.transaction('rw', db.naoVinculados, async () => {
      await db.naoVinculados.clear()
      if (resultado.length) await db.naoVinculados.bulkAdd(simples(resultado))
    })
    itens.value = resultado
    registrarAlteracao('não vinculados importados')
    return { total: novos.length, resolvidos: resultado.filter(i => i.resolvidoEm === hojeISO()).length }
  }

  // O RUB não tem nenhum item sem local hoje (não gera a planilha): zera a lista, todos os pendentes viram vinculados.
  const zerar = async () => {
    const resultado = mesclarImportacao(await db.naoVinculados.toArray(), [], hojeISO())
    await db.transaction('rw', db.naoVinculados, async () => {
      await db.naoVinculados.clear()
      if (resultado.length) await db.naoVinculados.bulkAdd(simples(resultado))
    })
    itens.value = resultado
    registrarAlteracao('não vinculados zerados')
    return { total: 0, resolvidos: resultado.filter(i => i.resolvidoEm === hojeISO()).length }
  }

  // Lista do RUB (atualização contínua). Lista vazia vale: todos os pendentes viram vinculados.
  const sincronizar = async (linhas, auditorias) => {
    const novos = tratarPlanilha(linhas || [], auditorias, fontes())
    const anteriores = await db.naoVinculados.toArray()
    const resultado = mesclarImportacaoDoDia(anteriores, novos, hojeISO())
    await db.transaction('rw', db.naoVinculados, async () => {
      await db.naoVinculados.clear()
      if (resultado.length) await db.naoVinculados.bulkAdd(simples(resultado))
    })
    const mudou = JSON.stringify(anteriores.map(i => [i.codigo, i.status]).sort()) !== JSON.stringify(resultado.map(i => [i.codigo, i.status]).sort())
    itens.value = resultado
    if (mudou) registrarAlteracao('não vinculados atualizados pelo RUB')
    return { total: novos.length, resolvidos: resultado.filter(i => i.resolvidoEm === hojeISO()).length }
  }

  // Recalcula as sugestões com as auditorias atuais (sem mexer no status do tratamento).
  const atualizarSugestoes = async (auditorias) => {
    const ativos = itens.value.filter(i => i.status !== 'resolvido')
    if (!ativos.length) return
    const linhas = ativos.map(i => ({ 'Código': i.codigo, 'Classe de Produto': i.classe, 'Classe de Produto Raiz': i.setor === 'Não especificado' ? '' : i.setor }))
    const novas = new Map(tratarPlanilha(linhas, auditorias, fontes()).map(i => [i.codigo, i]))
    itens.value = itens.value.map(i => {
      const novo = novas.get(i.codigo)
      return novo ? { ...i, sugestao: novo.sugestao, classe: novo.classe, setor: novo.setor } : i
    })
    await db.naoVinculados.bulkPut(simples(itens.value))
  }

  const limpar = async () => {
    await db.naoVinculados.clear()
    itens.value = []
    registrarAlteracao('não vinculados apagados')
  }

  return { itens, carregar, importar, sincronizar, zerar, atualizarSugestoes, limpar }
})

import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from '../../db/appDb'
import { gerarBackupArquivo, importarBackupJson } from './backup'

// Fluxo completo: dados em todas as tabelas → arquivo de backup → base apagada → importação → tudo de volta.
const TABELAS = ['auditorias', 'itensAuditoria', 'vencimentos', 'planosAcao', 'naoVinculados', 'estoqueTotal', 'estoqueFotos', 'estoqueFotoItens', 'validadeFotos', 'validadeFotoItens', 'acompanhamento']

const popular = async () => {
  const id = await db.auditorias.add({ data: '2026-11-20', tipo: 'Presença', status: 'fechada', sku: 2 })
  await db.itensAuditoria.put({ auditoriaId: id, dados: [{ Código: 'A1', Situação: 'Lido', 'Estoque atual': '9.051,374 KG' }, { Código: 'A2', Situação: 'Não lido com estoque' }] })
  await db.vencimentos.add({ _codigo: 'V1', _validadeISO: '2026-12-01', _estoque: 3 })
  await db.planosAcao.add({ auditoriaId: id, status: 'aberta', titulo: 'Conferir G01' })
  await db.naoVinculados.put({ codigo: 'N1', status: 'pendente' })
  await db.estoqueTotal.put({ codigo: 'A1', estoque: 9 })
  await db.config.put({ chave: 'estoqueTotal', data: '2026-11-20', arquivo: 'estoque.xlsx', total: 1 })
  await db.estoqueFotos.put({ id: '2026-11-20', data: '2026-11-20', total: 1 })
  await db.estoqueFotoItens.put({ id: '2026-11-20', itens: [{ c: 'A1', e: 9 }] })
  await db.validadeFotos.put({ id: '2026-11-20', data: '2026-11-20', total: 1 })
  await db.validadeFotoItens.put({ id: '2026-11-20', itens: [{ c: 'V1', v: '2026-12-01', q: 3, k: 1 }] })
  await db.acompanhamento.bulkPut([{ chave: 'tarefas', valor: [{ ID_TAREFA: '1' }] }, { chave: 'baixas', valor: [{ ID_REQUISICAO_AVARIA: '7', CODIGO: 'A1' }] }, { chave: 'registro', valor: [] }])
}
const contar = async () => Object.fromEntries(await Promise.all(TABELAS.map(async t => [t, await db[t].count()])))

describe('backup completo', () => {
  it('gera, apaga e restaura sem perder nada', async () => {
    await popular()
    const antes = await contar()
    const { blob, nome } = await gerarBackupArquivo()
    expect(nome).toMatch(/\.json(\.gz)?$/)

    await Promise.all(TABELAS.map(t => db[t].clear()))
    await db.config.clear()
    expect(Object.values(await contar()).every(n => n === 0)).toBe(true)

    await importarBackupJson(new File([blob], nome))
    expect(await contar()).toEqual(antes)
    const [itens] = await db.itensAuditoria.toArray()
    expect(itens.dados.map(i => i['Código'])).toEqual(['A1', 'A2'])
    expect((await db.acompanhamento.get('baixas')).valor).toEqual([{ ID_REQUISICAO_AVARIA: '7', CODIGO: 'A1' }])
    expect((await db.validadeFotoItens.get('2026-11-20')).itens[0]).toMatchObject({ c: 'V1', q: 3 })
    expect(await db.config.get('estoqueTotal')).toMatchObject({ arquivo: 'estoque.xlsx' })
  })
})

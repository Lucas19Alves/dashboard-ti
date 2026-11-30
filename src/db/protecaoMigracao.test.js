import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { db } from './appDb'
import { arquivoDaCopia, listarCopiasDeSeguranca, protegerMigracao } from './protecaoMigracao'
import { lerArquivoBackup } from '../utils/backup/backupFormato'

// Banco na versão 10 (antes do histórico das validades e do acompanhamento), com dados fictícios.
const criarBancoAntigo = async () => {
  const antigo = new Dexie('dashboard_ti_db')
  antigo.version(10).stores({
    auditorias: '++id, data, tipo, status, [data+tipo]',
    vencimentos: '++id, _validadeISO, _prazo, _setor, _fornecedor, _codigo',
    planosAcao: '++id, auditoriaId, status',
    config: 'chave',
    naoVinculados: 'codigo, status',
    itensAuditoria: 'auditoriaId',
    estoqueTotal: 'codigo',
    estoqueFotos: 'id',
    estoqueFotoItens: 'id',
    rub: 'chave'
  })
  await antigo.open()
  const id = await antigo.auditorias.add({ data: '2026-11-20', tipo: 'Presença', status: 'fechada', sku: 2 })
  await antigo.itensAuditoria.put({ auditoriaId: id, dados: [{ Código: 'A1', Situação: 'Lido' }, { Código: 'A2', Situação: 'Não lido com estoque' }] })
  await antigo.vencimentos.add({ _codigo: 'V1', _validadeISO: '2026-12-01', _estoque: 3 })
  await antigo.estoqueFotos.put({ id: '2026-11-20', data: '2026-11-20', total: 1 })
  await antigo.estoqueFotoItens.put({ id: '2026-11-20', itens: [{ c: 'A1', e: 5 }] })
  antigo.close()
}

describe('atualização do banco', () => {
  it('guarda uma cópia antes de migrar, e a migração mantém os dados', async () => {
    await criarBancoAntigo()
    const copia = await protegerMigracao()
    expect(copia).toMatchObject({ deVersao: 10, paraVersao: db.verno, registros: 5 })

    // A cópia é um arquivo de backup normal, com os itens de volta dentro da auditoria.
    const [guardada] = await listarCopiasDeSeguranca()
    expect(guardada.id).toBe(copia.id)
    const blob = await arquivoDaCopia(copia.id)
    const backup = await lerArquivoBackup(new File([blob], 'copia.json.gz'))
    expect(backup.auditorias).toHaveLength(1)
    expect(backup.auditorias[0].dados).toHaveLength(2)
    expect(backup.vencimentos).toHaveLength(1)
    expect(backup.estoqueFotoItens[0].itens).toEqual([{ c: 'A1', e: 5 }])

    // Abrir a versão nova: dados preservados e tabelas novas criadas.
    await db.open()
    expect(await db.auditorias.count()).toBe(1)
    expect(await db.itensAuditoria.count()).toBe(1)
    expect(db.tables.map(t => t.name)).toEqual(expect.arrayContaining(['validadeFotos', 'validadeFotoItens', 'acompanhamento']))

    // Já na versão nova: não faz outra cópia.
    db.close()
    expect(await protegerMigracao()).toBe(null)
  })
})

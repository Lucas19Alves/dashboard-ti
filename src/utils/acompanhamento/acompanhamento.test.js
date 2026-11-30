import { describe, expect, it } from 'vitest'
import {
  atualizarOcorrencias, baixaRub, baixasSemValidade, juntarBaixas, juntarTarefas, ocorrenciasDaPessoa, ocorrenciasResolvidas, porPessoa, requisicoesFinalizadas, resumoAcompanhamento
} from './acompanhamento'

// Dados fictícios no formato do RUB
const baixa = (req, codigo, motivo, data, qtd = 2, usuario = '111 (ANA SOUZA)', situacao = 'Finalizada') =>
  ({ ID_REQUISICAO_AVARIA: req, CODIGO: codigo, MOTIVO: motivo, DATA_INICIO: `${data} 10:00:00.000`, QTD: String(qtd), CUSTO: '9.5', USERNAME: usuario, SITUACAO_MOV: situacao })
const tarefa = (id, codigo, situacao, criada, alterada, usuario = 'BRUNO LIMA') =>
  ({ ID_TAREFA: id, PRODUTO_CODIGO: codigo, PRODUTO_NOME: `Produto ${codigo}`, TAREFA_SITUACAO: situacao, DATA_CRIACAO: `${criada} 04:00:00.000`, ULTIMA_ALTERACAO: `${alterada} 09:15:00.000`, USUARIO_ATRIBUICAO: usuario })
const ciclo = (codigo, validade, extra) => ({ chave: `${codigo}|${validade}`, codigo, validade, produto: `Produto ${codigo}`, setor: 'MERCEARIA', destino: 'venceu', sobra: 4, unidade: 'UN', presente: false, saiuEm: null, ...extra })

describe('registros do RUB', () => {
  it('lê a baixa: motivo, pessoa, entrada e situação', () => {
    expect(baixaRub(baixa('1', 'A', '338: LOJA - VENCIMENTO', '2026-11-20', 24))).toMatchObject({ motivo: 'LOJA - VENCIMENTO', vencimento: true, entrada: false, quantidade: 24, custo: 9.5, usuario: 'ANA SOUZA', finalizada: true })
    expect(baixaRub(baixa('2', 'A', '9999: RECUPERACAO QUEBRAS', '2026-11-20'))).toMatchObject({ entrada: true })
  })
  it('junta baixas e tarefas sem repetir e esquece as antigas', () => {
    const antigas = [baixa('1', 'A', 'X', '2026-11-01'), baixa('2', 'B', 'X', '2026-06-01'), baixa('3', 'C', 'X', '2026-11-10', 1, '', 'Em aberto')]
    const r = juntarBaixas([baixa('3', 'C', 'X', '2026-11-10', 5)], antigas, { hoje: '2026-11-30' })
    expect(r.map(b => `${b.ID_REQUISICAO_AVARIA}:${b.QTD}`)).toEqual(['3:5', '1:2'])
    expect(requisicoesFinalizadas(antigas)).toEqual(['1', '2'])
    const t = juntarTarefas([tarefa('9', 'A', 'Encerrada', '2026-11-28', '2026-11-29')], [tarefa('9', 'A', 'Aberta', '2026-11-28', '2026-11-28'), tarefa('8', 'B', 'Aberta', '2026-11-27', '2026-11-27')], { hoje: '2026-11-30' })
    expect(t.map(x => `${x.ID_TAREFA}:${x.TAREFA_SITUACAO}`)).toEqual(['9:Encerrada', '8:Aberta'])
  })
  it('registro das listas: abre, mantém e fecha', () => {
    let reg = atualizarOcorrencias([], 'negativo', new Map([['A', { produto: 'a' }], ['B', { produto: 'b' }]]), '2026-11-20T08:00:00.000Z')
    expect(reg.every(o => o.antesDoRegistro)).toBe(true)
    reg = atualizarOcorrencias(reg, 'negativo', new Map([['B', {}], ['C', {}]]), '2026-11-21T08:00:00.000Z')
    expect(reg.find(o => o.codigo === 'A').fechadaEm).toBe('2026-11-21T08:00:00.000Z')
    expect(reg.find(o => o.codigo === 'B')).toMatchObject({ fechadaEm: null, vistaEm: '2026-11-21T08:00:00.000Z' })
    expect(reg.find(o => o.codigo === 'C')).toMatchObject({ antesDoRegistro: false, abertaEm: '2026-11-21T08:00:00.000Z' })
    // Voltou depois de sair: nova ocorrência
    reg = atualizarOcorrencias(reg, 'negativo', new Map([['A', {}]]), '2026-11-22T08:00:00.000Z')
    expect(reg.filter(o => o.codigo === 'A').length).toBe(2)
  })
})

describe('quem resolveu', () => {
  const hoje = '2026-11-30'
  const baixas = [baixa('1', 'A', '338: LOJA - VENCIMENTO', '2026-11-21', 4), baixa('2', 'N', '9996: IDENTIFICACAO DE QUANTIDADE/VALOR', '2026-11-25', 3, '222 (CARLA DIAS)')]
  const tarefas = [tarefa('10', 'B', 'Encerrada', '2026-11-20', '2026-11-22'), tarefa('11', 'D', 'Cancelada Usuário', '2026-11-28', '2026-11-28'), tarefa('12', 'E', 'Aberta', '2026-11-29', '2026-11-29', '')]
  const ciclos = [ciclo('A', '2026-11-20', { saiuEm: '2026-11-22' }), ciclo('B', '2026-11-21', { saiuEm: '2026-11-23' }), ciclo('C', '2026-11-24', { saiuEm: '2026-11-25' }), ciclo('F', '2026-11-27', { presente: true })]
  const indice = { itens: new Map([['G', { codigo: 'G', produto: 'Produto G', setor: 'BEBIDAS', historico: [
    { data: '2026-11-10', tipo: 'Presença', situacao: 'pendente', local: 'G01' },
    { data: '2026-11-17', tipo: 'Presença', situacao: 'pendente', local: 'G01' },
    { data: '2026-11-24', tipo: 'Presença', situacao: 'lido', usuario: '333 (DANI REIS)' }
  ] }]]) }
  const registro = [
    { id: 'n1', tipo: 'negativo', codigo: 'N', produto: 'Produto N', abertaEm: '2026-11-24T08:00:00Z', fechadaEm: '2026-11-26T08:00:00Z' },
    { id: 'f1', tipo: 'faltaGondola', codigo: 'G', produto: 'Produto G', abertaEm: '2026-11-23T08:00:00Z', fechadaEm: '2026-11-25T08:00:00Z' },
    { id: 't1', tipo: 'transito', codigo: 'T', produto: 'Produto T', abertaEm: '2026-11-28T08:00:00Z', fechadaEm: null }
  ]
  const lista = ocorrenciasResolvidas({ ciclos, indice, tarefas, baixas, registro, hoje, desde: '2026-11-01' })
  const de = id => lista.find(o => o.id === id)

  it('lote vencido: baixa por vencimento, tarefa sem baixa, sem registro e ainda na lista', () => {
    expect(de('vencido|A|2026-11-20')).toMatchObject({ resolvido: true, resolvidaEm: '2026-11-22', por: 'ANA SOUZA', fonte: 'baixa', dias: 2 })
    expect(de('vencido|B|2026-11-21')).toMatchObject({ por: 'BRUNO LIMA', fonte: 'tarefa', alerta: 'semBaixa' })
    expect(de('vencido|C|2026-11-24')).toMatchObject({ por: '', como: 'Saiu da lista sem baixa registrada', alerta: 'semBaixa' })
    expect(de('vencido|F|2026-11-27')).toMatchObject({ resolvido: false, alerta: 'retirada', dias: 3 })
  })
  it('tarefas de validade: encerrada resolve; cancelada não resolve nem fica aberta', () => {
    expect(de('tarefa|10')).toMatchObject({ estado: 'resolvido', resolvido: true, por: 'BRUNO LIMA', resolvidaEm: '2026-11-22' })
    expect(de('tarefa|11')).toMatchObject({ estado: 'cancelado', resolvido: false, resolvidaEm: null, canceladaEm: '2026-11-28', como: 'Cancelada por Bruno Lima, sem conferir' })
    expect(de('tarefa|12')).toMatchObject({ estado: 'aberto', resolvido: false, como: 'Aberta, sem responsável' })
  })
  it('não achado: resolvido por quem leu na auditoria seguinte', () => {
    expect(de('naoAchado|G|2026-11-10')).toMatchObject({ resolvido: true, resolvidaEm: '2026-11-24', por: '333 (DANI REIS)', dias: 14 })
  })
  it('listas do RUB: negativo pela movimentação, falta na gôndola pela leitura, trânsito aberto', () => {
    expect(de('n1')).toMatchObject({ resolvido: true, por: 'CARLA DIAS', como: 'Movimentação: identificacao de quantidade/valor' })
    expect(de('f1')).toMatchObject({ por: '333 (DANI REIS)', fonte: 'auditoria' })
    expect(de('t1')).toMatchObject({ resolvido: false })
  })
  it('resumo por tipo e por pessoa', () => {
    const r = resumoAcompanhamento(lista, { hoje, dias: 30 })
    expect(r).toMatchObject({ abertos: 3, canceladas: 1, semBaixa: 2 })
    expect(r.porPessoa.find(p => p.pessoa === 'BRUNO LIMA')).toMatchObject({ total: 2, porTipo: { vencido: 1, tarefaValidade: 1 } })
    // Por pessoa nas tarefas: a cancelada aparece à parte
    expect(porPessoa(lista.filter(o => o.tipo === 'tarefaValidade'))).toEqual([expect.objectContaining({ pessoa: 'BRUNO LIMA', resolvidos: 1, canceladas: 1 })])
    expect(ocorrenciasDaPessoa(lista, '999 (BRUNO LIMA)').map(o => o.id).sort()).toEqual(['tarefa|10', 'tarefa|11', 'vencido|B|2026-11-21'])
    // A mesma pessoa pela auditoria (com matrícula) e pelo RUB (só o nome) conta uma vez
    const juntos = resumoAcompanhamento([{ resolvido: true, resolvidaEm: hoje, dias: 1, tipo: 'naoAchado', por: '333 (DANI REIS)' }, { resolvido: true, resolvidaEm: hoje, dias: 3, tipo: 'negativo', por: 'DANI REIS' }], { hoje })
    expect(juntos.porPessoa).toEqual([expect.objectContaining({ pessoa: '333 (DANI REIS)', total: 2, mediaDias: 2 })])
  })
  it('baixa por vencimento sem lote vencido no histórico: validade não cadastrada', () => {
    const r = baixasSemValidade({ baixas: [baixa('5', 'Z', '338: LOJA - VENCIMENTO', '2026-11-26'), ...baixas], ciclos, inicio: '2026-11-15' })
    expect(r.map(b => b.codigo)).toEqual(['Z'])
  })
})

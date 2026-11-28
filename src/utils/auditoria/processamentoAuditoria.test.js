import { describe, expect, it } from 'vitest'
import { analisarDadosEtiqueta, analisarDadosPresenca, analisarDadosRuptura, detectarTipoDados, tratarLinhasEtiqueta, tratarLinhasPresenca } from './processamentoAuditoria'

const presenca = (codigo, situacao, extra = {}) => ({ 'Código': codigo, Produto: `P${codigo}`, 'Classe de Produto Raiz': '10 - DOCE', Local: 'G01A - G01A', Situação: situacao, 'Estoque atual': '5', ...extra })

describe('processamento das planilhas', () => {
  it('presença: normaliza, tira sem leitura e sem estoque e conta produto em cada local, como o RUB', () => {
    const linhas = [
      presenca('1', 'Com Prese Encerrada - Com Estoque'),
      presenca('2', 'Sem Prese Encerrada - Com Estoque'),
      presenca('3', 'Sem Prese Encerrada - Sem Estoque'),
      presenca('2', 'Com Prese Encerrada - Com Estoque', { Local: 'G09B - G09B', 'Lido não pertence': 'Sim' }),
      presenca('4', 'Sem Prese Encerrada - Com Estoque', { Local: 'G09B - G09B' }),
      presenca('4', 'Sem Prese Encerrada - Com Estoque')
    ]
    const { dados, duplicados, redirecionar } = tratarLinhasPresenca(linhas)
    expect(redirecionar).toBeUndefined()
    expect(dados.map(d => `${d['Código']}@${d.Local.slice(0, 4)}`)).toEqual(['1@G01A', '2@G01A', '2@G09B', '4@G09B', '4@G01A'])
    expect(duplicados).toBe(0)
    expect(dados[1]).toMatchObject({ _temPresenca: false, _lidoNaoPertence: false, _temEstoqueSituacao: true, Local: 'G01A - G01A' })
    const analise = analisarDadosPresenca(dados, 100)
    // O produto 4 pendente em dois locais conta 2 (o RUB soma as auditorias por local); são 2 produtos distintos.
    expect(analise).toMatchObject({ itensPendentes: 3, produtosPendentes: 2, itensLidoNaoPertence: 1, totalItens: 100, parcialPercentual: 3, versaoContagem: 2 })
  })

  it('presença: linha repetida no mesmo local é juntada sem depender da ordem', () => {
    const lido = presenca('5', 'Com Prese Encerrada - Com Estoque')
    const pendente = presenca('5', 'Sem Prese Encerrada - Com Estoque')
    for (const linhas of [[lido, pendente], [pendente, lido]]) {
      const { dados, duplicados } = tratarLinhasPresenca(linhas)
      expect(duplicados).toBe(1)
      expect(analisarDadosPresenca(dados, 10).itensPendentes).toBe(1)
    }
  })

  it('relatório do RUB em partes por classe dá o mesmo resultado do relatório inteiro', () => {
    const classe = c => ({ 'Classe de Produto Raiz': c })
    const inteiro = [
      presenca('1', 'Com Prese Encerrada - Com Estoque', classe('10 - DOCE')),
      presenca('2', 'Sem Prese Encerrada - Com Estoque', classe('20 - BAZAR')),
      presenca('2', 'Com Prese Encerrada - Com Estoque', { ...classe('20 - BAZAR'), 'Lido não pertence': 'Sim' }),
      presenca('3', 'Sem Prese Encerrada - Com Estoque', { ...classe('10 - DOCE'), Local: 'G09B - G09B' }),
      presenca('3', 'Com Prese Encerrada - Com Estoque', { ...classe('10 - DOCE'), Local: 'G09B - G09B' }),
      presenca('4', 'Sem Prese Encerrada - Com Estoque', classe('30 - FLV')),
      presenca('5', 'Com Prese Encerrada - Sem Estoque', classe('20 - BAZAR'))
    ]
    // Partes como o coletor junta: uma por classe, em qualquer ordem.
    const partes = ['30 - FLV', '10 - DOCE', '20 - BAZAR'].flatMap(c => inteiro.filter(l => l['Classe de Produto Raiz'] === c))
    const resumo = linhas => {
      const { dados, duplicados } = tratarLinhasPresenca(linhas)
      return { chaves: dados.map(d => `${d['Código']}@${d.Local}:${d._temPresenca}`).sort(), duplicados, analise: analisarDadosPresenca(dados, 10) }
    }
    expect(resumo(partes)).toEqual(resumo(inteiro))
  })

  it('etiqueta: "não lido com estoque" é pendente mesmo que o estoque de agora seja zero', () => {
    const { dados } = tratarLinhasEtiqueta([
      presenca('1', 'Não lidos com estoque', { 'Estoque atual': '0' }),
      presenca('2', 'Atualizado', { 'Estoque atual': '0' }),
      presenca('3', 'Lido sem estoque', { 'Estoque atual': '4' }),
      presenca('1', 'Não lidos com estoque', { Local: 'G09B - G09B' })
    ])
    const analise = analisarDadosEtiqueta(dados, 50)
    expect(analise).toMatchObject({ itensPendentes: 2, produtosPendentes: 1, itensComEstoqueZero: 1, totalItens: 50, versaoContagem: 2 })
  })

  it('redireciona quando o tipo da planilha é outro', () => {
    expect(tratarLinhasPresenca([presenca('1', 'Atualizado')]).redirecionar).toBe('Etiqueta')
    expect(tratarLinhasEtiqueta([presenca('1', 'Com Prese Encerrada - Com Estoque')]).redirecionar).toBe('Presença')
  })

  it('etiqueta: pendente é "não lido com estoque"; desatualizado conta como lido', () => {
    const { dados } = tratarLinhasEtiqueta([presenca('1', 'Atualizado'), presenca('2', 'Não lido com estoque'), presenca('3', 'Desatualizado'), presenca('4', 'Sem estoque')])
    expect(dados.map(d => d['Código'])).toEqual(['1', '2', '3'])
    expect(analisarDadosEtiqueta(dados, 0)).toMatchObject({ itensPendentes: 1, itensDesatualizados: 1, totalItens: 3 })
    expect(detectarTipoDados(dados)).toBe('Etiqueta')
  })

  it('ruptura: setores partem da presença anterior da mesma semana', () => {
    const base = { id: 9, tipo: 'Presença', data: '2026-11-10', dados: tratarLinhasPresenca([presenca('1', 'Sem Prese Encerrada - Com Estoque'), presenca('2', 'Com Prese Encerrada - Com Estoque')]).dados }
    const { dados } = tratarLinhasPresenca([presenca('1', 'Com Prese Encerrada - Com Estoque')], { tipoAuditoria: 'Ruptura' })
    const analise = analisarDadosRuptura(dados, 10, { dataReferencia: '2026-11-11' }, [base])
    expect(analise.basePresenca).toMatchObject({ id: 9, data: '2026-11-10' })
    expect(analise.porSetor['10 - DOCE']).toMatchObject({ lidos: 2, pendentes: 0 })
  })
})

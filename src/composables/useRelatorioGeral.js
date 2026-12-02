// Relatório geral da loja (aba Análise): além das auditorias, junta estoque, validades, perdas, quem resolveu
// e pendências. Monta a capa (cards fixos de auditorias, validades e estoque) e os capítulos de cada área.
// As contas ficam em utils/relatorio/relatorioGeral; aqui só se juntam as fontes e se desenha o HTML.
import { useAnaliseEstoque } from './useAnaliseEstoque'
import { useInteligencia } from './useInteligencia'
import { useListasRub } from './useListasRub'
import { useProdutos } from './useProdutos'
import { useCustos } from './useCustos'
import { useAcompanhamentoStore } from '../stores/acompanhamentoStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { baixaRub, resumoAcompanhamento, TIPOS_ACOMPANHAMENTO } from '../utils/acompanhamento/acompanhamento'
import { resumoDasValidades } from '../utils/estoque/historicoValidades'
import { rotuloUsuario } from '../utils/colaboradores/usuario'
import { diasEntre, hojeISO, somarDias } from '../utils/data'
import { formatarDataBR } from '../utils/busca'
import { blocoBarras, blocoCardsFixos, blocoColunas, blocoIndicadores, blocoTabela } from '../utils/print'
import { nomeSetor, real, resumoPorAssunto } from '../utils/relatorio/relatorioGeral'

const int = v => (Number(v) || 0).toLocaleString('pt-BR')
const dec = (v, c = 1) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: c })
const pct = (v, c = 0) => `${dec(v, c)}%`
const soma = (l, f) => l.reduce((t, x) => t + (Number(f(x)) || 0), 0)
const setorValido = s => Boolean(String(s || '').trim()) && !/^(n[ãa]o especificado|sem setor|—|-)$/i.test(String(s).trim())

const contarPor = (lista, chave, valor = () => 1) => {
  const m = new Map()
  for (const x of lista) {
    const k = chave(x)
    if (!k) continue
    const g = m.get(k) || { chave: k, n: 0, valor: 0 }
    g.n++
    g.valor += Number(valor(x)) || 0
    m.set(k, g)
  }
  return [...m.values()]
}

export const useRelatorioGeral = () => {
  const estoque = useAnaliseEstoque()
  const intel = useInteligencia()
  const rub = useListasRub()
  const produtos = useProdutos()
  const { custos } = useCustos()
  const acompanhamento = useAcompanhamentoStore()
  const vencimentos = useVencimentosStore()

  // Tudo é lido na hora de gerar (fotos do momento), sem reatividade a mais na tela.
  // resumoAuditorias: { total, mediaPendente, taxaMeta, itensAuditados } do período e filtros da Análise (os mesmos
  // números da tela).
  const dados = ({ setoresAuditoria = [], resumoAuditorias = null, meta = 3 } = {}) => {
    const hoje = hojeISO()
    const desde30 = somarDias(hoje, -29)
    const custo = c => custos.value.get(c) || 0
    // Primeiro setor conhecido entre a linha, a base de produtos, o estoque total e as auditorias.
    const setorDe = (codigo, ...daLinha) => [...daLinha, produtos.produto(codigo)?.setor, produtos.produto(codigo)?.classe, estoque.total.value?.get(codigo)?.setor, estoque.indice.value.itens.get(codigo)?.setor].find(setorValido) || ''
    const nome = (codigo, p) => p || produtos.produto(codigo)?.produto || estoque.indice.value.itens.get(codigo)?.produto || codigo

    // ---------- Estoque ----------
    const listas = {
      negativo: rub.temNegativo.value ? rub.negativo.value.map(p => ({ codigo: p.codigo, produto: p.produto, setor: setorDe(p.codigo, p.setor, p.classe), detalhe: `${dec(p.estoque, 3)} em estoque`, valor: 0 })) : [],
      faltaGondola: rub.temFaltaGondola.value ? rub.faltaGondola.value.map(p => ({ codigo: p.codigo, produto: p.produto, setor: setorDe(p.codigo, p.setor, p.classe), detalhe: `${dec(p.estoque, 3)} no depósito`, valor: Math.max(0, p.estoque) * custo(p.codigo) })) : [],
      transito: [...produtos.foraDaVenda.value.values()].filter(p => p.transito > 0 && (!p.entradaTransito || diasEntre(p.entradaTransito, hoje) >= 1))
        .map(p => ({ codigo: p.codigo, produto: nome(p.codigo), setor: setorDe(p.codigo), detalhe: `${dec(p.transito, 3)} no trânsito${p.entradaTransito ? ` desde ${formatarDataBR(p.entradaTransito)}` : ''}`, valor: p.transito * custo(p.codigo), semNaLoja: !(Number(produtos.produto(p.codigo)?.estoque) > 0) })),
      reincidentes: estoque.reincidentes.value.map(l => ({ codigo: l.codigo, produto: l.produto, setor: setorDe(l.codigo, l.setor), detalhe: 'Não achado em várias auditorias', valor: l.valorEmFalta || 0 })),
      semEstoque: estoque.semEstoque.value.map(l => ({ codigo: l.codigo, produto: l.produto, setor: setorDe(l.codigo, l.setor), detalhe: 'Sem estoque no sistema', valor: l.valorEmFalta || 0 })),
      parados: estoque.parados.value.map(l => ({ codigo: l.codigo, produto: l.produto, setor: setorDe(l.codigo, l.setor), detalhe: `Sem venda há ${int(l.dias)} dias`, valor: Math.max(0, Number(l.estoque) || 0) * custo(l.codigo) }))
    }
    const ROTULO_LISTA = { negativo: 'Estoque negativo', faltaGondola: 'Falta na gôndola', transito: 'Parado no trânsito', reincidentes: 'Reincidente', semEstoque: 'Sem estoque no sistema', parados: 'Parado' }
    const temEstoque = rub.temNegativo.value || rub.temFaltaGondola.value || Boolean(estoque.total.value) || estoque.reincidentes.value.length > 0
    const problemasEstoque = Object.entries(listas).flatMap(([tipo, l]) => l.map(x => ({ ...x, area: 'estoque', tipo, rotulo: ROTULO_LISTA[tipo] })))

    // ---------- Validades ----------
    const resumoVal = resumoDasValidades(intel.ciclos.value)
    const venceAntes = intel.venceAntes.value.map(p => ({ ...p, setor: setorDe(p.codigo, p.setor) }))
    const retiradas = resumoVal.retiradasPendentes.map(c => ({ codigo: c.codigo, produto: c.produto, setor: setorDe(c.codigo, c.setor), validade: c.validade, dias: c.diasVencido, valor: c.valorSobra || 0 }))
    const ate3 = vencimentos.itens.filter(v => v._prazo === 'ate3')
    const temValidade = vencimentos.itens.length > 0 || intel.ciclos.value.length > 0
    // ---------- Perdas (30 dias) ----------
    const baixas = acompanhamento.baixas.map(baixaRub).filter(b => !b.cancelada && !b.entrada && b.data >= desde30)
    const semExplicacao = intel.semExplicacao.value.map(p => ({ ...p, produto: nome(p.codigo), setor: setorDe(p.codigo, p.setor) }))
    const temPerdas = baixas.length > 0 || rub.temPerdas.value || intel.fotos.value.length > 0

    // ---------- Quem resolveu e pendências ----------
    const ocorrencias = intel.ocorrencias.value
    const acomp = resumoAcompanhamento(ocorrencias, { hoje, dias: 30 })
    const tarefasAbertas = ocorrencias.filter(o => o.tipo === 'tarefaValidade' && o.estado === 'aberto')

    const resumo = resumoPorAssunto({
      auditorias: resumoAuditorias?.total ? { ...resumoAuditorias, meta, setores: setoresAuditoria.length, setoresAcima: setoresAuditoria.filter(x => x.percPendente > meta).length } : null,
      validades: temValidade ? {
        ate3: ate3.length,
        venceAntes: { n: venceAntes.length, valor: soma(venceAntes, p => p.valor) },
        vencidos: { n: retiradas.length, valor: soma(retiradas, p => p.valor) },
        aproveitamento: resumoVal.taxaAproveitamento,
        valorVencido: resumoVal.valorPerdido
      } : null,
      estoque: temEstoque ? {
        faltaGondola: { n: listas.faltaGondola.length, valor: soma(listas.faltaGondola, p => p.valor) },
        transito: { n: listas.transito.length, valor: soma(listas.transito, p => p.valor) },
        negativo: listas.negativo.length,
        reincidentes: listas.reincidentes.length,
        perdas30: temPerdas ? soma(baixas, b => b.custo) + soma(semExplicacao, p => p.valor) : null
      } : null
    })

    return { hoje, listas, problemasEstoque, temEstoque, resumoVal, venceAntes, retiradas, ate3, temValidade, baixas, semExplicacao, temPerdas, acomp, ocorrencias, tarefasAbertas, resumo, setorDe, nome }
  }

  // ---------- HTML ----------
  const COL_ITEM = [{ chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'setorNome', titulo: 'Setor' }]
  const comSetor = l => l.map(x => ({ ...x, setorNome: nomeSetor(x.setor) }))

  const capa = d => blocoCardsFixos({ cards: d.resumo })

  const estoqueHtml = (d) => {
    if (!d.temEstoque) return ''
    const l = d.listas
    const porSetor = contarPor(d.problemasEstoque, p => nomeSetor(p.setor), p => p.valor).sort((a, b) => b.n - a.n).slice(0, 12)
    return [
      blocoIndicadores([
        { rotulo: 'Falta na gôndola', valor: int(l.faltaGondola.length), detalhe: l.faltaGondola.length ? `${real(soma(l.faltaGondola, p => p.valor))} no depósito` : 'com estoque', tom: l.faltaGondola.length ? 'alerta' : 'bom' },
        { rotulo: 'Parados no trânsito', valor: int(l.transito.length), detalhe: l.transito.length ? `${int(l.transito.filter(p => p.semNaLoja).length)} sem estoque na loja` : 'recebidos', tom: l.transito.some(p => p.semNaLoja) ? 'ruim' : l.transito.length ? 'alerta' : 'bom' },
        { rotulo: 'Estoque negativo', valor: int(l.negativo.length), tom: l.negativo.length ? 'alerta' : 'bom' },
        { rotulo: 'Reincidentes', valor: int(l.reincidentes.length), detalhe: 'não achados', tom: l.reincidentes.length ? 'alerta' : 'bom' },
        { rotulo: 'Sem estoque no sistema', valor: int(l.semEstoque.length), tom: l.semEstoque.length ? 'alerta' : 'bom' },
        { rotulo: 'Parados', valor: int(l.parados.length), detalhe: 'sem venda', tom: 'neutro' }
      ]),
      blocoBarras({ titulo: 'Itens com problema por setor', subtitulo: 'Itens distintos nas listas acima', barras: porSetor.map(s => ({ rotulo: s.chave, valor: s.n, texto: `${int(s.n)}${s.valor ? ` · ${real(s.valor)}` : ''}`, tom: 'alerta' })) })
    ].join('')
  }

  const validadesHtml = (d) => {
    if (!d.temValidade) return ''
    const r = d.resumoVal
    const semanas = r.porSemana.slice(-10)
    return [
      blocoIndicadores([
        { rotulo: 'Vão vencer antes de vender', valor: int(d.venceAntes.length), detalhe: d.venceAntes.length ? `~${real(soma(d.venceAntes, p => p.valor))}` : 'próximos 30 dias', tom: d.venceAntes.length ? 'alerta' : 'bom' },
        { rotulo: 'Vencidos ainda na lista', valor: int(d.retiradas.length), tom: d.retiradas.length ? 'ruim' : 'bom' },
        { rotulo: 'Vencem em até 3 dias', valor: int(d.ate3.length), tom: d.ate3.length ? 'alerta' : 'bom' },
        { rotulo: 'Saíram antes de vencer', valor: r.taxaAproveitamento === null ? '—' : pct(r.taxaAproveitamento * 100), detalhe: `${int(r.fechados)} lotes terminaram`, tom: r.taxaAproveitamento === null ? 'neutro' : r.taxaAproveitamento >= 0.9 ? 'bom' : r.taxaAproveitamento >= 0.8 ? 'alerta' : 'ruim' },
        { rotulo: 'Venceram na loja', valor: real(r.valorPerdido), detalhe: `${int(r.venceram)} lotes`, tom: r.venceram ? 'ruim' : 'bom' }
      ]),
      semanas.length > 1 ? blocoColunas({ titulo: 'Valor vencido por semana', subtitulo: 'Lotes que venceram na loja', colunas: semanas.map(s => ({ rotulo: formatarDataBR(s.semana).slice(0, 5), valor: Math.round(s.valor), tom: 'ruim' })) }) : '',
      d.venceAntes.length ? blocoTabela({ titulo: 'Vão vencer antes de vender', subtitulo: 'No ritmo de venda atual, sobram na validade (top 25 por valor)', colunas: [...COL_ITEM, { chave: 'validade', titulo: 'Validade', format: v => formatarDataBR(v) }, { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right', format: v => dec(v, 3) }, { chave: 'venda', titulo: 'Vende/dia', alinhamento: 'right', format: v => dec(v, 1) }, { chave: 'sobra', titulo: 'Vai vencer', alinhamento: 'right', format: v => dec(v, 1) }, { chave: 'valor', titulo: 'Valor', alinhamento: 'right', format: v => (v ? real(v) : '—') }], linhas: comSetor([...d.venceAntes].sort((a, b) => b.valor - a.valor).slice(0, 25)) }) : '',
      d.retiradas.length ? blocoTabela({ titulo: 'Vencidos ainda na lista', colunas: [...COL_ITEM, { chave: 'validade', titulo: 'Venceu em', format: v => formatarDataBR(v) }, { chave: 'dias', titulo: 'Dias', alinhamento: 'right' }, { chave: 'valor', titulo: 'Valor', alinhamento: 'right', format: v => (v ? real(v) : '—') }], linhas: comSetor(d.retiradas.slice(0, 25)) }) : '',
      r.recorrentes.length ? blocoTabela({ titulo: 'Vencem de novo', subtitulo: 'Produtos com 2 ou mais lotes vencidos: rever o pedido', colunas: [...COL_ITEM, { chave: 'vezes', titulo: 'Lotes vencidos', alinhamento: 'right' }, { chave: 'ultima', titulo: 'Último', format: v => formatarDataBR(v) }, { chave: 'valorPerdido', titulo: 'Valor', alinhamento: 'right', format: v => (v ? real(v) : '—') }], linhas: comSetor(r.recorrentes.slice(0, 15)) }) : ''
    ].join('')
  }

  const perdasHtml = (d) => {
    if (!d.temPerdas) return ''
    const porMotivo = d.baixas.length
      ? contarPor(d.baixas, b => b.motivo, b => b.custo).sort((a, b) => b.valor - a.valor).slice(0, 10).map(m => ({ rotulo: m.chave, valor: m.valor, texto: `${real(m.valor)} · ${int(m.n)}` }))
      : rub.perdasMotivo.value.slice(0, 10).map(m => ({ rotulo: m.motivo, valor: m.custo, texto: `${real(m.custo)} · ${int(m.quantidade)}` }))
    const perdaSetor = contarPor([...d.baixas.map(b => ({ setor: d.setorDe(b.codigo), valor: b.custo })), ...d.semExplicacao.map(p => ({ setor: p.setor, valor: p.valor }))], x => nomeSetor(x.setor), x => x.valor)
      .filter(s => s.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 10)
    const pm = intel.perdaDoMes.value
    const totalBaixas = soma(d.baixas, b => b.custo)
    const totalSem = soma(d.semExplicacao, p => p.valor)
    return [
      blocoIndicadores([
        { rotulo: 'Baixas em 30 dias', valor: real(totalBaixas), detalhe: `${int(d.baixas.length)} produtos baixados`, tom: 'neutro' },
        // Sem fotos diárias do estoque não há como saber o que saiu sem venda: o indicador fica de fora.
        ...(intel.fotos.value.length ? [{ rotulo: 'Saíram sem venda', valor: real(totalSem), detalhe: `${int(d.semExplicacao.length)} itens, sem baixa`, tom: d.semExplicacao.length ? 'ruim' : 'bom' }] : []),
        ...(pm?.confiavel ? [{ rotulo: 'Previsão do mês', valor: real(pm.projetado), detalhe: `30 dias antes: ${real(pm.anteriores30)}`, tom: pm.projetado > pm.anteriores30 * 1.15 ? 'alerta' : 'neutro' }] : []),
        ...(intel.anomaliaPerdas.value ? [{ rotulo: 'Semana atual', valor: real(intel.anomaliaPerdas.value.atual), detalhe: `média: ${real(intel.anomaliaPerdas.value.media)}`, tom: 'ruim' }] : [])
      ]),
      porMotivo.length ? blocoBarras({ titulo: 'Baixas por motivo', subtitulo: d.baixas.length ? 'Últimos 30 dias · valor e produtos' : 'Movimentações lidas do RUB · valor e quantidade', barras: porMotivo.map(m => ({ ...m, tom: 'ruim' })) }) : '',
      perdaSetor.length ? blocoBarras({ titulo: 'Perdas por setor', subtitulo: 'Baixas e saídas sem venda, 30 dias', barras: perdaSetor.map(s => ({ rotulo: s.chave, valor: s.valor, texto: real(s.valor), tom: 'alerta' })) }) : '',
      d.semExplicacao.length ? blocoTabela({ titulo: 'Saíram sem venda (30 dias)', subtitulo: 'Queda de estoque sem venda, sem compra e sem baixa registrada (top 25 por valor)', colunas: [...COL_ITEM, { chave: 'quantidade', titulo: 'Quantidade', alinhamento: 'right', format: v => dec(v, 3) }, { chave: 'vezes', titulo: 'Vezes', alinhamento: 'right' }, { chave: 'ultima', titulo: 'Última', format: v => formatarDataBR(v) }, { chave: 'valor', titulo: 'Valor', alinhamento: 'right', format: v => (v ? real(v) : '—') }], linhas: comSetor([...d.semExplicacao].sort((a, b) => b.valor - a.valor).slice(0, 25)) }) : ''
    ].join('')
  }

  const pessoasHtml = (d) => {
    const a = d.acomp
    if (!a.resolvidos && !a.abertos) return ''
    const tipos = a.porTipo
    const quemBaixa = contarPor(d.baixas.filter(b => b.usuario), b => rotuloUsuario(b.usuario), b => b.custo).sort((x, y) => y.n - x.n).slice(0, 10)
    return [
      blocoIndicadores([
        { rotulo: 'Resolvidos em 30 dias', valor: int(a.resolvidos), tom: 'bom' },
        { rotulo: 'Com responsável', valor: a.comResponsavel === null ? '—' : pct(a.comResponsavel * 100), detalhe: 'identificado nos registros', tom: 'neutro' },
        { rotulo: 'Tempo até resolver', valor: a.mediaDias === null ? '—' : `${dec(a.mediaDias)} d`, detalhe: 'média', tom: 'neutro' },
        { rotulo: 'Ainda abertos', valor: int(a.abertos), tom: a.abertos ? 'alerta' : 'bom' },
        ...(a.semBaixa ? [{ rotulo: 'Saíram sem baixa', valor: int(a.semBaixa), detalhe: 'lotes vencidos', tom: 'ruim' }] : [])
      ]),
      a.porPessoa.length ? blocoTabela({
        titulo: 'Quem resolveu (30 dias)',
        subtitulo: 'Pelo registro de cada caso: leitura na auditoria, baixa ou tarefa encerrada',
        colunas: [
          { chave: 'posicao', titulo: '#', alinhamento: 'right' }, { chave: 'nome', titulo: 'Pessoa' },
          { chave: 'total', titulo: 'Resolvidos', alinhamento: 'right', barra: { max: a.porPessoa[0].total, tom: 'bom' } },
          ...tipos.filter(t => t.resolvidos).map(t => ({ chave: `t_${t.tipo}`, titulo: TIPOS_ACOMPANHAMENTO[t.tipo].rotulo, alinhamento: 'right' })),
          { chave: 'mediaDias', titulo: 'Dias (média)', alinhamento: 'right', format: v => dec(v) }
        ],
        linhas: a.porPessoa.slice(0, 20).map((p, i) => ({ ...p, posicao: i + 1, nome: rotuloUsuario(p.pessoa), ...Object.fromEntries(tipos.map(t => [`t_${t.tipo}`, p.porTipo[t.tipo] || '—'])) }))
      }) : '',
      blocoTabela({
        titulo: 'Por tipo de problema',
        colunas: [{ chave: 'rotulo', titulo: 'Tipo' }, { chave: 'resolvidos', titulo: 'Resolvidos (30 d)', alinhamento: 'right' }, { chave: 'comResponsavel', titulo: 'Com responsável', alinhamento: 'right' }, { chave: 'mediaDias', titulo: 'Dias até resolver', alinhamento: 'right', format: v => (v === null ? '—' : dec(v)) }, { chave: 'abertos', titulo: 'Abertos', alinhamento: 'right' }, { chave: 'maisAntigo', titulo: 'Mais antigo (dias)', alinhamento: 'right' }],
        linhas: tipos
      }),
      quemBaixa.length ? blocoBarras({ titulo: 'Quem registrou baixas (30 dias)', barras: quemBaixa.map(p => ({ rotulo: p.chave, valor: p.n, texto: `${int(p.n)} · ${real(p.valor)}`, tom: 'neutro' })) }) : ''
    ].join('')
  }

  const pendenciasHtml = (d) => {
    const nv = estoque.naoVinculados.value
    const abertos = d.ocorrencias.filter(o => o.estado === 'aberto').sort((a, b) => b.dias - a.dias)
    const tarefasPorPessoa = contarPor(d.tarefasAbertas, o => (o.como.match(/com (.+)$/)?.[1]) || 'Sem responsável').sort((a, b) => b.n - a.n)
    if (!nv.length && !abertos.length && !estoque.nuncaLidos.value.length) return ''
    return [
      blocoIndicadores([
        { rotulo: 'Sem local vinculado', valor: int(nv.length), tom: nv.length ? 'alerta' : 'bom' },
        { rotulo: 'Nunca auditados', valor: int(estoque.nuncaLidos.value.length), detalhe: 'com estoque', tom: estoque.nuncaLidos.value.length ? 'alerta' : 'bom' },
        { rotulo: 'Vínculos a conferir', valor: int(estoque.suspeitos.value.length), tom: estoque.suspeitos.value.length ? 'alerta' : 'bom' },
        { rotulo: 'Tarefas de validade abertas', valor: int(d.tarefasAbertas.length), tom: d.tarefasAbertas.length ? 'alerta' : 'bom' },
        { rotulo: 'Problemas em aberto', valor: int(abertos.length), detalhe: abertos.length ? `o mais antigo há ${int(abertos[0].dias)} dias` : '', tom: abertos.length ? 'alerta' : 'bom' }
      ]),
      tarefasPorPessoa.length ? blocoBarras({ titulo: 'Tarefas de validade abertas por responsável', barras: tarefasPorPessoa.slice(0, 12).map(p => ({ rotulo: p.chave, valor: p.n, texto: int(p.n), tom: 'alerta' })) }) : '',
      // Até 8 de cada tipo, agrupados: um tipo com muitos casos não esconde os outros.
      abertos.length ? blocoTabela({
        titulo: 'Abertos há mais tempo',
        subtitulo: 'Até 8 de cada tipo, do mais antigo para o mais novo',
        colunas: [{ chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'abertaEm', titulo: 'Desde', format: v => formatarDataBR(v) }, { chave: 'dias', titulo: 'Dias', alinhamento: 'right' }, { chave: 'como', titulo: 'Situação' }],
        linhas: contarPor(abertos, o => o.tipo).sort((a, b) => b.n - a.n).flatMap(g => [
          { __grupo: TIPOS_ACOMPANHAMENTO[g.chave]?.rotulo || g.chave, __detalhe: `${int(g.n)} em aberto` },
          ...abertos.filter(o => o.tipo === g.chave).slice(0, 8)
        ])
      }) : '',
      nv.length ? blocoTabela({ titulo: 'Sem local vinculado', subtitulo: 'Com mais estoque primeiro (top 25)', colunas: [...COL_ITEM, { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right', format: v => dec(v, 3) }], linhas: comSetor([...nv].sort((a, b) => (Number(b.estoque) || 0) - (Number(a.estoque) || 0)).slice(0, 25).map(i => ({ ...i, setor: d.setorDe(i.codigo, i.setor) }))) }) : ''
    ].join('')
  }

  // Seções do seletor. `antes`: a capa (vai no começo); `depois`: capítulos das outras áreas.
  const secoes = (opcoes) => {
    let cache = null
    const d = () => (cache ||= dados(opcoes))
    return {
      d,
      antes: [
        { id: 'conclusoes', titulo: 'Em resumo', descricao: 'Cards fixos de auditorias, validades e estoque com os principais números.', gerar: () => capa(d()) }
      ],
      depois: [
        { id: 'estoque', titulo: 'Estoque', descricao: 'Situação atual: falta na gôndola, trânsito, negativo, reincidentes, parados e os que mais custam.', novaPagina: true, gerar: () => estoqueHtml(d()) },
        { id: 'validades', titulo: 'Validades', descricao: 'O que vai vencer, vencidos na lista, aproveitamento dos lotes e os que vencem de novo.', novaPagina: true, gerar: () => validadesHtml(d()) },
        { id: 'perdas', titulo: 'Perdas', descricao: 'Últimos 30 dias: baixas por motivo e setor, saídas sem venda e previsão do mês.', novaPagina: true, gerar: () => perdasHtml(d()) },
        { id: 'pessoas', titulo: 'Quem resolveu', descricao: 'Problemas resolvidos em 30 dias, por pessoa e por tipo, pelos registros do RUB e das auditorias.', novaPagina: true, gerar: () => pessoasHtml(d()) },
        { id: 'pendencias', titulo: 'Pendências', descricao: 'Sem local vinculado, nunca auditados, tarefas abertas e os problemas abertos há mais tempo.', novaPagina: true, gerar: () => pendenciasHtml(d()) }
      ]
    }
  }

  return { dados, secoes }
}

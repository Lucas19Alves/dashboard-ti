import { useAuditoriasStore } from '../stores/auditoriasStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useAnaliseEstoque } from './useAnaliseEstoque'
import { useListasRub } from './useListasRub'
import { useInteligencia } from './useInteligencia'
import { useRelatorio } from './useRelatorio'
import { blocoBarras, blocoDestaques, blocoIndicadores, blocoTabela } from '../utils/print'
import { auditoriasDaSemana, comparar, perdasDaSemana, periodosDaSemana } from '../utils/inteligencia/resumoSemana'
import { formatarData, hojeISO } from '../utils/data'
import { oQueE } from '../utils/glossario'
import { META_PENDENTE_PERCENTUAL } from '../utils/auditoria/metricasAuditoria'
import { numero, reaisInteiros } from '../utils/formato'

// Relatório "Resumo da semana": os últimos 7 dias contra os 7 anteriores, juntando auditorias,
// perdas, validades, estoque, previsões (com a taxa de acerto) e o que saiu do normal.
// Tudo é calculado no navegador com o que já está guardado nele.
const pct = v => (v === null || v === undefined ? '—' : `${numero(v, 1)}%`)
const semSetor = s => String(s || '').replace(/^\d+\s*-\s*/, '')
const NOMES_PREVISAO = { 'vai-faltar': 'Vai faltar em até 3 dias', 'vence-antes': 'Vence antes de vender' }
const nada = texto => `<p class="nota">${texto}</p>`

export const useResumoSemana = () => {
  const auditorias = useAuditoriasStore()
  const vencimentos = useVencimentosStore()
  const estoque = useAnaliseEstoque()
  const rub = useListasRub()
  const ia = useInteligencia()
  const { abrir } = useRelatorio()

  const abrirResumoSemana = () => {
    const hoje = hojeISO()
    const p = periodosDaSemana(hoje)
    const auds = auditoriasDaSemana(auditorias.auditoriasValidas || [], hoje)
    const perdas = perdasDaSemana(rub.baixas.value, hoje)
    const venc = vencimentos.analise || { vencidos: 0, hoje: 0, ate3: 0, total: 0 }
    const e = estoque.resumo.value
    const temRub = rub.baixas.value.length > 0
    const acerto = ia.acerto.value
    const piores = ia.proximaPresenca.value.filter(s => s.acimaDaMeta)
    const perdaSemExplicacao = ia.semExplicacao.value.reduce((s, x) => s + x.valor, 0)

    // Destaques: o que mais importa, em frases curtas.
    const destaques = []
    for (const t of auds) {
      if (t.atual.quantidade) destaques.push({ tom: t.variacao === null ? 'neutro' : t.variacao > 0 ? 'ruim' : 'bom', texto: `${t.tipo}: ${numero(t.atual.quantidade)} auditoria(s), ${pct(t.atual.media)} pendente em média (${comparar(t.atual.media, t.anterior.media, { pontos: true })}); ${numero(t.atual.naMeta)} na meta.` })
      else destaques.push({ tom: 'ruim', texto: `${t.tipo}: nenhuma auditoria nesta semana.` })
    }
    if (temRub) destaques.push({ tom: perdas.atual.custo > perdas.anterior.custo ? 'ruim' : 'bom', texto: `Perdas: ${reaisInteiros(perdas.atual.custo)} em ${numero(perdas.atual.baixas)} baixas (${comparar(perdas.atual.custo, perdas.anterior.custo)}).` })
    if (ia.anomaliaPerdas.value) destaques.push({ tom: 'ruim', texto: `Perdas fora do normal: a média das 3 semanas anteriores foi ${reaisInteiros(ia.anomaliaPerdas.value.media)}.` })
    if (ia.semExplicacao.value.length) destaques.push({ tom: 'ruim', texto: `${numero(ia.semExplicacao.value.length)} itens saíram do estoque sem venda nos últimos 30 dias${perdaSemExplicacao ? ` (~${reaisInteiros(perdaSemExplicacao)})` : ''}.` })
    if (ia.venceAntes.value.length) destaques.push({ tom: 'neutro', texto: `${numero(ia.venceAntes.value.length)} itens vão vencer antes de vender: rebaixar ou expor na frente.` })
    if (ia.vaiFaltar.value.length) destaques.push({ tom: 'neutro', texto: `${numero(ia.vaiFaltar.value.length)} itens vão faltar em até 3 dias: confirmar pedido ou transferência.` })
    if (piores.length) destaques.push({ tom: 'neutro', texto: `Próxima Presença: ${piores.slice(0, 3).map(s => semSetor(s.setor)).join(', ')} devem passar da meta.` })
    for (const a of ia.anomaliasSetor.value.slice(0, 2)) destaques.push({ tom: 'ruim', texto: `${semSetor(a.setor)} fora do normal na última Presença: ${pct(a.atual)} contra ${pct(a.media)} de média.` })

    const colProduto = [{ chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' }, { chave: 'setor', titulo: 'Setor' }]

    abrir({
      id: 'resumo-semana',
      titulo: 'Resumo da semana',
      subtitulo: `${formatarData(p.atual.de)} a ${formatarData(p.atual.ate)}, comparado com ${formatarData(p.anterior.de)} a ${formatarData(p.anterior.ate)}`,
      contexto: [
        { rotulo: 'Semana', valor: `${formatarData(p.atual.de)} a ${formatarData(p.atual.ate)}` },
        { rotulo: 'Meta de pendência', valor: `${META_PENDENTE_PERCENTUAL}%` },
        { rotulo: 'Fotos do estoque usadas', valor: ia.fotos.value.length ? `${numero(ia.fotos.value.length)} (últimos 60 dias)` : 'nenhuma ainda' },
        { rotulo: 'Origem dos dados', valor: 'Calculado neste navegador; nada é enviado para fora.' }
      ],
      indicadores: [
        ...auds.map(t => ({ rotulo: `${t.tipo} (média)`, valor: pct(t.atual.media), detalhe: comparar(t.atual.media, t.anterior.media, { pontos: true }), tom: t.atual.media === null ? 'neutro' : t.atual.media <= META_PENDENTE_PERCENTUAL ? 'bom' : 'ruim' })),
        ...(temRub ? [{ rotulo: 'Perdas da semana', valor: reaisInteiros(perdas.atual.custo), detalhe: comparar(perdas.atual.custo, perdas.anterior.custo), tom: perdas.atual.custo > perdas.anterior.custo ? 'ruim' : 'bom' }] : []),
        { rotulo: 'Vencidos agora', valor: numero(venc.vencidos), detalhe: 'Precisam sair da venda hoje.', tom: venc.vencidos ? 'ruim' : 'bom' }
      ].slice(0, 6),
      secoes: [
        { id: 'destaques', titulo: 'Destaques', descricao: 'O que mudou e o que pede ação, em frases curtas.', padrao: true, gerar: () => blocoDestaques({ titulo: 'Destaques da semana', itens: destaques }) || nada('Sem dados suficientes nesta semana.') },
        { id: 'auditorias', titulo: 'Auditorias', descricao: 'Por tipo: quantidade, pendência média e quantas ficaram na meta, contra a semana anterior.', padrao: true, gerar: () => blocoTabela({ subtitulo: `${oQueE('percentualPendente')} Meta: até ${META_PENDENTE_PERCENTUAL}%. p.p. = pontos percentuais.`, colunas: [
          { chave: 'tipo', titulo: 'Tipo' },
          { chave: 'qtd', titulo: 'Nesta semana', alinhamento: 'right' },
          { chave: 'media', titulo: 'Pendente (média)', alinhamento: 'right' },
          { chave: 'naMeta', titulo: 'Na meta', alinhamento: 'right' },
          { chave: 'anterior', titulo: 'Semana anterior', alinhamento: 'right' },
          { chave: 'variacao', titulo: 'Variação' }
        ], linhas: auds.map(t => ({ tipo: t.tipo, qtd: numero(t.atual.quantidade), media: pct(t.atual.media), naMeta: `${numero(t.atual.naMeta)} de ${numero(t.atual.quantidade)}`, anterior: pct(t.anterior.media), variacao: comparar(t.atual.media, t.anterior.media, { pontos: true }) })) }) || nada('Nenhuma auditoria nas duas semanas.') },
        { id: 'perdas', titulo: 'Perdas (baixas do RUB)', descricao: 'Custo das baixas da semana por motivo.', padrao: true, gerar: () => (temRub
          ? blocoIndicadores([
            { rotulo: 'Nesta semana', valor: reaisInteiros(perdas.atual.custo), detalhe: `${numero(perdas.atual.baixas)} baixas` },
            { rotulo: 'Semana anterior', valor: reaisInteiros(perdas.anterior.custo), detalhe: `${numero(perdas.anterior.baixas)} baixas` },
            ...(ia.perdaDoMes.value.confiavel ? [{ rotulo: 'Previsão do mês', valor: reaisInteiros(ia.perdaDoMes.value.projetado), detalhe: `até hoje ${reaisInteiros(ia.perdaDoMes.value.ate)}` }] : [])
          ]) + (blocoBarras({ titulo: 'Por motivo', barras: perdas.motivos.slice(0, 10).map(m => ({ rotulo: m.motivo, valor: Math.round(m.custo) })), sufixo: '' }) || '')
          : nada('Sem baixas do RUB. Atualize com o RUB para incluir as perdas.')) },
        { id: 'validades', titulo: 'Validades', descricao: 'Situação de hoje e itens que vão vencer antes de vender.', padrao: true, gerar: () => blocoIndicadores([
          { rotulo: 'Vencidos', valor: numero(venc.vencidos), detalhe: oQueE('vencidos'), tom: venc.vencidos ? 'ruim' : 'bom' },
          { rotulo: 'Vencem hoje', valor: numero(venc.hoje), detalhe: 'Último dia: rebaixar e expor na frente.', tom: venc.hoje ? 'alerta' : 'bom' },
          { rotulo: 'Em até 3 dias', valor: numero(venc.ate3), detalhe: oQueE('vencemAte3') },
          { rotulo: 'Vão vencer antes de vender', valor: numero(ia.venceAntes.value.length), detalhe: oQueE('venceAntes'), tom: ia.venceAntes.value.length ? 'alerta' : 'bom' }
        ]) + (blocoTabela({ titulo: 'Vão vencer antes de vender (até 30)', subtitulo: `${oQueE('venceAntes')} Sobra = o que deve restar na data da validade.`, colunas: [...colProduto,
          { chave: 'validade', titulo: 'Validade', format: v => formatarData(v) },
          { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right', format: v => numero(v, 3) },
          { chave: 'venda', titulo: 'Vende/dia', alinhamento: 'right', format: v => numero(v, 1) },
          { chave: 'sobra', titulo: 'Sobra', alinhamento: 'right', format: v => numero(v) }
        ], linhas: ia.venceAntes.value.slice(0, 30) }) || '') },
        { id: 'estoque', titulo: 'Estoque', descricao: 'Problemas abertos hoje, o que vai faltar e o que saiu sem venda.', padrao: true, gerar: () => blocoIndicadores([
          { rotulo: 'Reincidências', valor: numero(e.reincidentes), detalhe: oQueE('reincidencias'), tom: e.reincidentes ? 'alerta' : 'bom' },
          { rotulo: 'Zerados na gôndola', valor: numero(e.semEstoque), detalhe: oQueE('zerados'), tom: e.semEstoque ? 'alerta' : 'bom' },
          { rotulo: 'Parados', valor: numero(e.parados), detalhe: oQueE('parados') },
          { rotulo: 'Sem local', valor: numero(e.naoVinculados), detalhe: oQueE('naoVinculados') }
        ]) + (blocoTabela({ titulo: 'Vão faltar em até 3 dias (até 30)', subtitulo: `${oQueE('vaiFaltar')} Dura = dias até o estoque acabar.`, colunas: [...colProduto,
          { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right', format: v => numero(v, 3) },
          { chave: 'venda', titulo: 'Vende/dia', alinhamento: 'right', format: v => numero(v, 1) },
          { chave: 'cobertura', titulo: 'Dura (dias)', alinhamento: 'right', format: v => numero(v, 1) }
        ], linhas: ia.vaiFaltar.value.slice(0, 30) }) || '') + (blocoTabela({ titulo: 'Saíram do estoque sem venda (30 dias, até 30)', subtitulo: oQueE('saiuSemVenda'), colunas: [
          { chave: 'codigo', titulo: 'Código' }, { chave: 'produto', titulo: 'Produto' },
          { chave: 'quantidade', titulo: 'Quantidade', alinhamento: 'right', format: v => numero(v, 3) },
          { chave: 'valor', titulo: 'Valor', alinhamento: 'right', format: v => (v ? reaisInteiros(v) : '—') },
          { chave: 'ultima', titulo: 'Última', format: v => formatarData(v) }
        ], linhas: ia.semExplicacao.value.slice(0, 30).map(x => ({ ...x, produto: estoque.total.value?.get(x.codigo)?.produto || '' })) }) || '') },
        { id: 'previsoes', titulo: 'Previsões e acerto', descricao: 'Quanto as previsões do painel acertaram até agora e a previsão da próxima Presença por setor.', padrao: true, gerar: () => (blocoTabela({ titulo: 'Taxa de acerto', subtitulo: 'Cada previsão é guardada e conferida nas fotos seguintes do estoque.', colunas: [
          { chave: 'nome', titulo: 'Previsão' },
          { chave: 'conferidas', titulo: 'Conferidas', alinhamento: 'right' },
          { chave: 'acertou', titulo: 'Acertou', alinhamento: 'right' },
          { chave: 'taxa', titulo: 'Acerto', alinhamento: 'right' },
          { chave: 'aguardando', titulo: 'Aguardando', alinhamento: 'right' },
          { chave: 'confianca', titulo: 'Confiança' }
        ], linhas: Object.entries(acerto).map(([tipo, a]) => ({ nome: NOMES_PREVISAO[tipo] || tipo, conferidas: numero(a.conferidas), acertou: numero(a.acertou), taxa: a.taxa === null ? '—' : `${Math.round(a.taxa * 100)}%`, aguardando: numero(a.aguardando), confianca: a.confianca })) }) || nada('Ainda sem previsões conferidas: o acerto aparece depois de alguns dias de fotos do estoque.'))
          + (blocoTabela({ titulo: 'Próxima Presença por setor', colunas: [
            { chave: 'setor', titulo: 'Setor', format: semSetor },
            { chave: 'previsto', titulo: 'Previsto', alinhamento: 'right', format: pct },
            { chave: 'ultimo', titulo: 'Último', alinhamento: 'right', format: pct },
            { chave: 'media', titulo: 'Média', alinhamento: 'right', format: pct },
            { chave: 'tendencia', titulo: 'Tendência' }
          ], linhas: ia.proximaPresenca.value }) || '') }
      ]
    })
  }

  return { abrirResumoSemana }
}

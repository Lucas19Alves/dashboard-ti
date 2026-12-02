// Relatório geral da loja (aba Análise): resumo fixo por assunto (auditorias, validades e estoque).
// Funções puras: a tela junta os dados (auditorias, listas do RUB, validades, perdas) e passa aqui.

const fmt = (v, casas = 0) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: casas })
export const real = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: (Number(v) || 0) >= 1000 ? 0 : 2 })

// Setor sem o código ("01 - MERCEARIA" → "MERCEARIA").
export const nomeSetor = s => String(s || '').replace(/^\s*\d+\s*-\s*/, '').trim() || 'Sem setor'

const SEM = '—'
const qtdValor = x => (x ? `${fmt(x.n)}${x.valor ? ` · ${real(x.valor)}` : ''}` : SEM)
const pct = (v, casas = 1) => (Number.isFinite(v) ? `${fmt(v, casas)}%` : SEM)

// Resumo da capa: três cards fixos, sempre com os mesmos números (só os dados, sem recomendação).
// Assunto sem dados mostra "—" em cada linha.
// auditorias: { total, mediaPendente, taxaMeta, itensAuditados, setores, setoresAcima, meta } | null
// validades: { ate3, venceAntes: { n, valor }, vencidos: { n, valor }, aproveitamento (0 a 1 | null), valorVencido } | null
// estoque: { faltaGondola: { n, valor }, transito: { n, valor }, negativo, reincidentes, perdas30 (R$ | null) } | null
export const resumoPorAssunto = ({ auditorias = null, validades = null, estoque = null } = {}) => {
  const a = auditorias
  const v = validades
  const e = estoque
  return [
    {
      id: 'auditorias',
      assunto: 'Auditorias',
      linhas: [
        { rotulo: 'Auditorias no período', valor: a ? fmt(a.total) : SEM },
        { rotulo: '% pendente médio', valor: a ? `${pct(a.mediaPendente)}${Number.isFinite(a.meta) ? ` (meta ${fmt(a.meta, 1)}%)` : ''}` : SEM },
        { rotulo: 'Fechadas na meta', valor: a ? pct(a.taxaMeta, 0) : SEM },
        { rotulo: 'Itens auditados', valor: a ? fmt(a.itensAuditados) : SEM },
        { rotulo: 'Setores acima da meta', valor: a ? `${fmt(a.setoresAcima)} de ${fmt(a.setores)}` : SEM }
      ]
    },
    {
      id: 'validades',
      assunto: 'Validades',
      linhas: [
        { rotulo: 'Vencem em até 3 dias', valor: v ? fmt(v.ate3) : SEM },
        { rotulo: 'Vão vencer antes de vender', valor: v ? qtdValor(v.venceAntes) : SEM },
        { rotulo: 'Vencidos ainda na lista', valor: v ? qtdValor(v.vencidos) : SEM },
        { rotulo: 'Lotes que saíram antes de vencer', valor: v && Number.isFinite(v.aproveitamento) ? pct(v.aproveitamento * 100, 0) : SEM },
        { rotulo: 'Valor vencido na loja', valor: v ? real(v.valorVencido) : SEM }
      ]
    },
    {
      id: 'estoque',
      assunto: 'Estoque',
      linhas: [
        { rotulo: 'Falta na gôndola com estoque', valor: e ? qtdValor(e.faltaGondola) : SEM },
        { rotulo: 'Parados no trânsito', valor: e ? qtdValor(e.transito) : SEM },
        { rotulo: 'Estoque negativo', valor: e ? fmt(e.negativo) : SEM },
        { rotulo: 'Reincidentes', valor: e ? fmt(e.reincidentes) : SEM },
        { rotulo: 'Perdas em 30 dias', valor: e && Number.isFinite(e.perdas30) ? real(e.perdas30) : SEM }
      ]
    }
  ]
}

// Capítulo de auditorias: um card fixo por tipo (Etiqueta, Presença, Ruptura), sempre com as mesmas linhas.
// porTipo: Map(tipo -> { total, abertas, fechadas, dentroMeta, mediaPendente, ultima: { data, pendente }, setores, setoresAcima })
export const TIPOS_AUDITORIA = ['Etiqueta', 'Presença', 'Ruptura']
const dataBR = iso => String(iso || '').slice(0, 10).split('-').reverse().join('/')
export const cardsPorTipo = (porTipo = new Map(), { tipos = TIPOS_AUDITORIA } = {}) => tipos.map((tipo) => {
  const t = porTipo.get(tipo)
  const tem = Boolean(t?.total)
  return {
    id: tipo,
    assunto: tipo,
    linhas: [
      { rotulo: 'Auditorias', valor: tem ? `${fmt(t.total)}${t.abertas ? ` (${fmt(t.abertas)} aberta${t.abertas > 1 ? 's' : ''})` : ''}` : SEM },
      { rotulo: '% pendente médio', valor: tem ? pct(t.mediaPendente) : SEM },
      { rotulo: 'Fechadas na meta', valor: tem && t.fechadas ? `${fmt(t.dentroMeta)} de ${fmt(t.fechadas)}` : SEM },
      { rotulo: 'Última', valor: tem && t.ultima ? `${dataBR(t.ultima.data)} · ${pct(t.ultima.pendente)}` : SEM },
      { rotulo: 'Setores acima da meta', valor: tem && t.setores ? `${fmt(t.setoresAcima)} de ${fmt(t.setores)}` : SEM }
    ]
  }
})

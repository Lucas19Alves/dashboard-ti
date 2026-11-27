import { metricasAuditoria, META_PENDENTE_PERCENTUAL } from '../auditoria/metricasAuditoria'
import { somarDias } from '../data'

// Resumo da semana: os últimos 7 dias (até hoje) contra os 7 anteriores.
// Só faz contas com o que já está no navegador: auditorias válidas e baixas do RUB.
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0)
const dia = v => String(v || '').slice(0, 10)

export const periodosDaSemana = (hoje) => ({
  atual: { de: somarDias(hoje, -6), ate: hoje },
  anterior: { de: somarDias(hoje, -13), ate: somarDias(hoje, -7) }
})
const dentro = (d, p) => d >= p.de && d <= p.ate

// Por tipo de auditoria: quantas, % pendente médio e quantas na meta, nas duas semanas.
export const auditoriasDaSemana = (auditorias, hoje, meta = META_PENDENTE_PERCENTUAL) => {
  const p = periodosDaSemana(hoje)
  const resumo = (lista) => {
    const pend = lista.map(a => metricasAuditoria(a).percentualPendente)
    return {
      quantidade: lista.length,
      media: pend.length ? pend.reduce((s, v) => s + v, 0) / pend.length : null,
      naMeta: pend.filter(v => v <= meta).length
    }
  }
  const tipos = [...new Set((auditorias || []).map(a => a?.tipo).filter(Boolean))].sort()
  return tipos.map(tipo => {
    const doTipo = auditorias.filter(a => a?.tipo === tipo)
    const atual = resumo(doTipo.filter(a => dentro(dia(a.data), p.atual)))
    const anterior = resumo(doTipo.filter(a => dentro(dia(a.data), p.anterior)))
    const variacao = atual.media !== null && anterior.media !== null ? atual.media - anterior.media : null
    return { tipo, atual, anterior, variacao }
  }).filter(t => t.atual.quantidade || t.anterior.quantidade)
}

// Baixas (perdas) do RUB: total e motivos das duas semanas.
export const perdasDaSemana = (baixas, hoje) => {
  const p = periodosDaSemana(hoje)
  const soma = lista => lista.reduce((s, b) => s + num(b.custo), 0)
  const atual = (baixas || []).filter(b => dentro(dia(b.inicio), p.atual))
  const anterior = (baixas || []).filter(b => dentro(dia(b.inicio), p.anterior))
  const motivos = new Map()
  for (const b of atual) {
    const m = motivos.get(b.motivo) || { motivo: b.motivo || 'Sem motivo', baixas: 0, custo: 0 }
    m.baixas++
    m.custo += num(b.custo)
    motivos.set(b.motivo, m)
  }
  return {
    atual: { baixas: atual.length, custo: soma(atual) },
    anterior: { baixas: anterior.length, custo: soma(anterior) },
    motivos: [...motivos.values()].sort((a, b) => b.custo - a.custo)
  }
}

// Frase curta de comparação ("subiu 1,2 p.p.", "caiu 15%").
export const comparar = (atual, anterior, { pontos = false } = {}) => {
  if (atual === null || anterior === null || atual === undefined || anterior === undefined) return 'sem semana anterior para comparar'
  const d = atual - anterior
  if (pontos) return Math.abs(d) < 0.05 ? 'igual à semana anterior' : `${d > 0 ? 'subiu' : 'caiu'} ${Math.abs(d).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.`
  if (!anterior) return atual ? 'semana anterior sem registro' : 'igual à semana anterior'
  const pct = (d / anterior) * 100
  return Math.abs(pct) < 1 ? 'igual à semana anterior' : `${pct > 0 ? 'subiu' : 'caiu'} ${Math.abs(pct).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`
}

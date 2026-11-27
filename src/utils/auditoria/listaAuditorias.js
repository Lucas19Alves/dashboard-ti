import { formatarDataBR } from '../busca'
import { META_PENDENTE_PERCENTUAL, metricasAuditoria } from './metricasAuditoria'

// Lista de auditorias para os cartões que se expandem (Auditorias, Início...): uma linha por auditoria.
const pct = v => `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`

export const linhasAuditorias = (lista = []) => (lista || []).filter(Boolean).map((a) => {
  const m = metricasAuditoria(a)
  const percentual = Number(m.percentualPendente.toFixed(2))
  return {
    id: a.id,
    data: String(a.data || '').slice(0, 10),
    tipo: a.tipo,
    situacao: a.cancelamento ? 'Cancelada' : a.status === 'fechada' ? 'Fechada' : 'Em andamento',
    origem: a.origem === 'rub' ? 'RUB' : 'Planilha',
    sku: m.total,
    pendentes: m.pendentes,
    percentual,
    meta: a.cancelamento ? '—' : percentual <= META_PENDENTE_PERCENTUAL ? 'Na meta' : 'Fora da meta'
  }
}).sort((x, y) => y.data.localeCompare(x.data) || y.id - x.id)

export const COLUNAS_AUDITORIAS = [
  { chave: 'data', titulo: 'Data', formato: v => formatarDataBR(v) },
  { chave: 'tipo', titulo: 'Tipo' },
  { chave: 'situacao', titulo: 'Situação' },
  { chave: 'sku', titulo: 'SKU', alinhamento: 'right', formato: v => Number(v || 0).toLocaleString('pt-BR') },
  { chave: 'pendentes', titulo: 'Pendentes', alinhamento: 'right', formato: v => Number(v || 0).toLocaleString('pt-BR') },
  { chave: 'percentual', titulo: '% pendente', alinhamento: 'right', formato: pct },
  { chave: 'meta', titulo: 'Meta', badge: v => (v === 'Na meta' ? 'bg-emerald-50 text-emerald-700' : v === 'Fora da meta' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600') },
  { chave: 'origem', titulo: 'Origem' }
]
export const FACETAS_AUDITORIAS = [{ chave: 'tipo', titulo: 'Tipo' }, { chave: 'situacao', titulo: 'Situação' }, { chave: 'meta', titulo: 'Meta' }]

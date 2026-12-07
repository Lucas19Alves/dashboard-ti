import { computed } from 'vue'
import { useRubStore } from '../stores/rubStore'
import { ehPerdaRub, locaisEspeciais, movimentacaoRub, perdasPorMotivo, porGiro, produtoRub, tarefasDeValidadeAbertas } from '../rub/extras'
import { formatarData, formatarDataHora } from '../utils/data'
import { reais } from '../utils/formato'
import { useProdutos } from './useProdutos'
import { ehInsumo } from '../utils/estoque/estoqueTotal'

// Listas que vêm do RUB, já no formato das telas. Cada uma mora num lugar só:
// - Estoque › Problemas: falta na gôndola (estoque só no depósito) e estoque negativo;
// - Estoque › Perdas: todas as baixas (inclusive por vencimento) e os locais fora da venda;
// - Vencimentos: tarefas de validade abertas.
const n = v => Number(v || 0).toLocaleString('pt-BR')
const qtd = (v, r) => `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${r?.unidade ? ` ${r.unidade}` : ''}`

export const COLUNAS_PRODUTO_RUB = [
  { chave: 'codigo', titulo: 'Código' },
  { chave: 'produto', titulo: 'Produto' },
  { chave: 'setor', titulo: 'Setor', tipo: 'categoria', rapido: true },
  { chave: 'fornecedor', titulo: 'Fornecedor', tipo: 'categoria', rapido: true },
  { chave: 'estoque', titulo: 'Estoque', tipo: 'numero', alinhamento: 'right', formato: qtd },
  { chave: 'ranking', titulo: 'Ranking de vendas', tipo: 'numero', alinhamento: 'right', formato: v => (v === null ? '—' : n(v)) },
  { chave: 'diasSemVenda', titulo: 'Dias sem venda', tipo: 'numero', alinhamento: 'right', formato: v => (v === null ? '—' : n(v)) },
  { chave: 'ultimaVenda', titulo: 'Última venda', tipo: 'data', formato: v => (v ? formatarData(v) : '—') }
]
export const COLUNAS_MOVIMENTACAO_RUB = [
  { chave: 'inicio', titulo: 'Data', tipo: 'data', formato: v => formatarData(v) },
  { chave: 'motivo', titulo: 'Motivo', tipo: 'categoria', rapido: true },
  { chave: 'tipo', titulo: 'Tipo', tipo: 'categoria' },
  { chave: 'situacao', titulo: 'Situação', tipo: 'categoria', rapido: true },
  { chave: 'custo', titulo: 'Custo', tipo: 'numero', alinhamento: 'right', formato: reais },
  { chave: 'localOrigem', titulo: 'Local', tipo: 'categoria', rapido: true },
  { chave: 'iniciadaPor', titulo: 'Iniciada por', tipo: 'categoria', rapido: true }
]
export const COLUNAS_TAREFA_RUB = [
  { chave: 'criada', titulo: 'Criada em', formato: v => formatarDataHora(v) },
  { chave: 'situacao', titulo: 'Situação', tipo: 'categoria', rapido: true },
  { chave: 'codigo', titulo: 'Código' },
  { chave: 'produto', titulo: 'Produto' },
  { chave: 'setor', titulo: 'Setor', tipo: 'categoria', rapido: true },
  { chave: 'usuario', titulo: 'Atribuída a' },
  { chave: 'estoque', titulo: 'Estoque', alinhamento: 'right' }
]

export const useListasRub = () => {
  const rub = useRubStore()
  // Cada produto completado pela base única (ex.: dias sem venda calculados pela última venda).
  const { completar } = useProdutos()
  // Insumos (setor OUTROS: tabloides, sacolas, etiquetas...) ficam no depósito mesmo: não são falta na gôndola.
  const faltaGondola = computed(() => porGiro(rub.lista('rupturaExposicao').map(produtoRub).map(completar).filter(p => !ehInsumo(p))))
  const negativo = computed(() => rub.lista('estoqueNegativo').map(produtoRub).map(completar).sort((a, b) => a.estoque - b.estoque))
  const especiais = computed(() => locaisEspeciais(rub.quadros))
  const totalForaDaVenda = computed(() => especiais.value.reduce((t, e) => t + e.produtos, 0))
  const baixas = computed(() => rub.lista('movimentacoes').map(movimentacaoRub).filter(ehPerdaRub))
  const perdasMotivo = computed(() => perdasPorMotivo(rub.lista('movimentacoes')))
  const custoPerdas = computed(() => perdasMotivo.value.reduce((s, p) => s + p.custo, 0))
  const tarefasValidade = computed(() => tarefasDeValidadeAbertas(rub.lista('tarefas')))
  return {
    rub,
    temFaltaGondola: computed(() => Boolean(rub.listas.rupturaExposicao)),
    temNegativo: computed(() => Boolean(rub.listas.estoqueNegativo)),
    temPerdas: computed(() => Boolean(rub.listas.movimentacoes) || especiais.value.length > 0),
    temTarefas: computed(() => Boolean(rub.listas.tarefas)),
    faltaGondola, negativo, especiais, totalForaDaVenda, baixas, perdasMotivo, custoPerdas, tarefasValidade
  }
}

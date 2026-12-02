import { computed, effectScope, ref, shallowRef, toRaw, watch } from 'vue'
import { useAuditoriasStore } from '../stores/auditoriasStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useNaoVinculadosStore } from '../stores/naoVinculadosStore'
import { useEstoqueTotalStore } from '../stores/estoqueTotalStore'
import { LIMIAR_PARADO_DIAS, LIMIAR_REINCIDENCIA_DIAS, MINIMO_REINCIDENCIAS_RUB, reincidenciasDoRub, estoqueParado, indexarEstoque, locaisConhecidos, reincidencias, semEstoqueNoSistema, validadePorCodigo } from '../utils/estoque/problemasEstoque'
import { useRubStore } from '../stores/rubStore'
import { useProdutos } from './useProdutos'
import { cruzarEstoqueTotal, insumosNaPlanilha, nuncaLidosNaPlanilha } from '../utils/estoque/estoqueTotal'
import { indexarHistorico, vinculosSuspeitos } from '../utils/estoque/naoVinculados'

// Campos que a base única atualiza num item de outra lista.
const CAMPOS_ATUAIS = ['estoque', 'unidade', 'diasSemVenda', 'ultimaVenda', 'ultimaCompra']
const pick = p => (p ? Object.fromEntries(CAMPOS_ATUAIS.filter(c => p[c] !== undefined && p[c] !== null && p[c] !== '').map(c => [c, p[c]])) : {})

// Limiares escolhidos na tela, lembrados neste navegador.
const ler = (chave, padrao) => {
  try { return Number(localStorage.getItem(chave)) || padrao } catch { return padrao }
}
export const limiarReincidencia = ref(ler('dashboard_ti_estoque_limiar_reincidencia', LIMIAR_REINCIDENCIA_DIAS))
export const limiarParado = ref(ler('dashboard_ti_estoque_limiar_parado', LIMIAR_PARADO_DIAS))
watch(limiarReincidencia, v => { try { localStorage.setItem('dashboard_ti_estoque_limiar_reincidencia', String(v)) } catch {} })
// Com a lista do RUB: a partir de quantas vezes pendente (o RUB usa "mais que 2").
export const minimoReincidenciasRub = ref(ler('dashboard_ti_estoque_minimo_reincidencias_rub', MINIMO_REINCIDENCIAS_RUB))
watch(minimoReincidenciasRub, v => { try { localStorage.setItem('dashboard_ti_estoque_minimo_reincidencias_rub', String(v)) } catch {} })
watch(limiarParado, v => { try { localStorage.setItem('dashboard_ti_estoque_limiar_parado', String(v)) } catch {} })

// Uma instância só para o app inteiro: Início, Estoque e Não vinculados usam os mesmos cálculos,
// que só refazem quando auditorias, validades, não vinculados ou o estoque total mudam.
let compartilhado = null
export const useAnaliseEstoque = () => {
  if (!compartilhado) compartilhado = effectScope(true).run(criarAnalise)
  return compartilhado
}

const criarAnalise = () => {
  const auditorias = useAuditoriasStore()
  const vencimentos = useVencimentosStore()
  const naoVinculadosStore = useNaoVinculadosStore()
  const estoqueTotalStore = useEstoqueTotalStore()
  const rub = useRubStore()
  // Local de quem não aparece nas auditorias: vínculo do RUB (oficial) e, sem ele, a planilha de validades.
  const locais = computed(() => locaisConhecidos({ vinculosRub: rub.lista('vinculos'), vencimentos: vencimentos.itens }))

  // O índice dos itens percorre todas as auditorias (~1 s com 60 auditorias grandes). Ele usa uma foto das
  // auditorias que só é refeita quando elas param de mudar por um instante e, durante uma atualização pelo
  // RUB, quando a atualização termina: assim importar vários dias não refaz o índice a cada dia (a tela
  // travava). A auditoria importada aparece na hora; as listas do Estoque e os alertas, no fim.
  const foto = () => auditorias.auditoriasValidas.map(a => toRaw(a))
  const fotoAuditorias = shallowRef(foto())
  const ocupado = () => ['conectado', 'recebendo'].includes(rub.coleta?.estado)
  let espera = null
  const agendar = (ms = 600) => {
    clearTimeout(espera)
    espera = setTimeout(() => {
      if (ocupado()) return agendar(2000)
      fotoAuditorias.value = foto()
    }, ms)
  }
  watch(() => auditorias.auditoriasValidas, () => agendar(), { deep: true })
  watch(() => rub.coleta?.estado, () => { if (!ocupado()) agendar(100) })
  const indice = computed(() => indexarEstoque(fotoAuditorias.value))
  const historico = computed(() => indexarHistorico(fotoAuditorias.value))
  // Estoque total: quando existe, é a base das listas (só os itens dele). Cada item vem da base única de
  // produtos: estoque, vendas e compras mais recentes entre o estoque total e as listas do RUB, e dias sem
  // venda calculados pela última venda.
  const produtos = useProdutos()
  const total = computed(() => produtos.doEstoque.value)
  const infoEstoqueTotal = computed(() => estoqueTotalStore.info)

  // Reincidências: a lista do RUB (mesmo número da tela do RUB) quando existe; senão, o cálculo das auditorias.
  const reincidenciasPeloRub = computed(() => Boolean(rub.listas.reincidencias))
  const reincidentes = computed(() => (reincidenciasPeloRub.value
    ? reincidenciasDoRub(rub.lista('reincidencias'), { minimo: minimoReincidenciasRub.value, indice: indice.value, total: total.value, locais: locais.value })
    : reincidencias(indice.value, { limiar: limiarReincidencia.value, total: total.value, locais: locais.value })))
  const semEstoque = computed(() => semEstoqueNoSistema(indice.value, { total: total.value, locais: locais.value }))
  const parados = computed(() => estoqueParado(indice.value, vencimentos.itens, { limiar: limiarParado.value, total: total.value, locais: locais.value }))
  // Não vinculados com estoque e vendas atualizados pela base única (a planilha deles é de um dia só).
  const naoVinculados = computed(() => naoVinculadosStore.itens.filter(i => i.status !== 'resolvido').map(i => ({ ...i, ...pick(produtos.produto(i.codigo)) })))
  const suspeitos = computed(() => vinculosSuspeitos(null, { historico: historico.value }))
  // Insumos (setor OUTROS): ficam numa aba própria, fora das listas de problemas.
  const insumos = computed(() => insumosNaPlanilha({ total: total.value, indice: indice.value }))
  // Itens com estoque, comprados antes da última Presença, que nunca apareceram nas auditorias e não estão
  // na lista de não vinculados (sem os insumos e sem os que chegaram depois da última auditoria).
  const nuncaLidos = computed(() => nuncaLidosNaPlanilha({ total: total.value, indice: indice.value, naoVinculados: naoVinculados.value, locais: locais.value }))
  // Zerados que a planilha mostra com estoque de novo (entrada lançada depois da auditoria).
  const zeradosResolvidos = computed(() => {
    if (!total.value) return 0
    return semEstoqueNoSistema(indice.value).length - semEstoque.value.length
  })

  // Fila única por gravidade: os itens mais graves de todos os tipos.
  const prioridades = computed(() => [...reincidentes.value, ...semEstoque.value, ...parados.value, ...nuncaLidos.value]
    .sort((a, b) => b.gravidade - a.gravidade || (b.dias || 0) - (a.dias || 0)))

  // Lista completa da planilha, cruzada com auditorias e validades.
  const itensEstoque = computed(() => (total.value ? cruzarEstoqueTotal({ total: total.value, indice: indice.value, validades: validadePorCodigo(vencimentos.itens), naoVinculados: naoVinculados.value, locais: locais.value }) : []))
  const problemasPorCodigo = computed(() => {
    const m = new Map()
    for (const l of [...reincidentes.value, ...semEstoque.value, ...parados.value, ...nuncaLidos.value]) m.set(l.codigo, [...(m.get(l.codigo) || []), l])
    return m
  })

  const resumo = computed(() => ({
    reincidentes: reincidentes.value.length,
    semEstoque: semEstoque.value.length,
    parados: parados.value.length,
    nuncaLidos: nuncaLidos.value.length,
    insumos: insumos.value.length,
    saiuDaAuditoria: reincidentes.value.filter(l => l.saiuDaAuditoria).length,
    naoVinculados: naoVinculados.value.length,
    suspeitos: suspeitos.value.length,
    custoReincidentes: reincidentes.value.reduce((s, l) => s + (l.valorEmFalta || 0), 0)
  }))

  // Enquanto os itens chegam em segundo plano, as listas ainda não estão completas.
  const carregando = computed(() => !auditorias.itensCarregados)

  return {
    carregando, indice, total, infoEstoqueTotal, reincidentes, semEstoque, parados, nuncaLidos, insumos, zeradosResolvidos,
    naoVinculados, suspeitos, prioridades, itensEstoque, problemasPorCodigo, resumo, limiarReincidencia, minimoReincidenciasRub, reincidenciasPeloRub, limiarParado, locais
  }
}

import { tratarLinhasEtiqueta, tratarLinhasPresenca } from '../utils/auditoria/processamentoAuditoria'
import { completarLocaisPelaPresenca, presencaBaseDaRuptura, skuDaRuptura } from '../utils/auditoria/rupturaPresenca'

// Planilhas que chegam do RUB entram pelas mesmas regras do upload manual (Auditorias.vue e stores).
// O RUB é a fonte verdadeira: quando o painel já tem a auditoria do mesmo dia e tipo, os dados do RUB
// substituem os dela e a diferença fica registrada como divergência.

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const arquivoDaPlanilha = (bytes, nome) => new File([bytes], nome, { type: TIPO_XLSX })

// Colunas sem as quais a importação ficaria errada: se o RUB mudar, o painel avisa em vez de importar.
export const COLUNAS_ESPERADAS = {
  Presença: ['Código', 'Produto', 'Local', 'Usuário', 'Situação', 'Auditado em', 'Estoque atual', 'Custo Ruptura'],
  Ruptura: ['Código', 'Produto', 'Usuário', 'Situação', 'Auditado em', 'Estoque atual', 'Custo Ruptura'],
  Etiqueta: ['Código', 'Produto', 'Local', 'Usuário', 'Situação', 'Auditado em', 'Estoque atual'],
  estoque: ['Código', 'Nome', 'Estoque'],
  naoVinculados: ['Código', 'Nome', 'Estoque'],
  validades: ['Situação', 'Data de validade', 'Código', 'Produto', 'Estoque atual']
}
// Campos das listas em JSON usados pelas telas.
export const CAMPOS_ESPERADOS = {
  rupturaExposicao: ['CODIGO', 'NOME', 'ESTOQUE_DISPONIVEL'],
  estoqueNegativo: ['CODIGO', 'NOME', 'ESTOQUE_DISPONIVEL'],
  semVenda: ['CODIGO', 'NOME', 'ESTOQUE_DISPONIVEL'],
  locais: ['CODIGO', 'NOME', 'DESCRICAO', 'PEGA', 'ATIVO'],
  vinculos: ['LOCAL', 'CODIGO', 'NOME'],
  usuarios: ['NOME', 'CODIGO'],
  tarefas: ['TAREFA_TIPO', 'TAREFA_SITUACAO', 'DATA_CRIACAO'],
  dispositivos: ['IDENTIFICACAO', 'VIEW_COLUMN_STATUS'],
  movimentacoes: ['CODIGO', 'CUSTO', 'VIEW_COLUMN_SITUACAO', 'DATA_INICIO'],
  foraDaVenda: ['CODIGO', 'LOCAL', 'ULTIMA_ENTRADA'],
  reincidencias: ['CODIGO', 'U0_ID_PRODUTO', 'ESTOQUE_DISPONIVEL'],
  validadeLotes: ['CODIGO', 'DATA_VALIDADE', 'QTD_VALIDADE'],
  papaFila: ['DATA_HORA', 'VIEW_COLUMN_SITUACAO', 'USUARIO', 'TOTAL', 'TOTAL_ITENS'],
  custos: ['CODIGO', 'CUSTO'],
  tarefasAlteradas: ['ID_TAREFA', 'TAREFA_SITUACAO', 'USUARIO_ATRIBUICAO', 'PRODUTO_CODIGO', 'ULTIMA_ALTERACAO'],
  itensMovimentacoes: ['ID_REQUISICAO_AVARIA', 'MOTIVO', 'USERNAME', 'DATA_INICIO', 'SITUACAO_MOV']
}
// Partes da planilha de estoque (faixas com sobreposição): uma linha por código, a primeira que aparece.
export const juntarPorCodigo = (partes) => {
  const porCodigo = new Map()
  for (const linhas of partes || []) {
    for (const linha of linhas || []) {
      const codigo = String(linha?.['Código'] ?? '').trim()
      if (codigo && !porCodigo.has(codigo)) porCodigo.set(codigo, linha)
    }
  }
  return [...porCodigo.values()]
}
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
export const colunasFaltando = (colunas, esperadas) => {
  const tem = new Set((colunas || []).map(semAcento))
  return (esperadas || []).filter(c => !tem.has(semAcento(c)))
}
export const camposFaltando = (linhas, esperados) => {
  if (!linhas?.length) return []
  const tem = new Set(Object.keys(linhas[0]))
  return (esperados || []).filter(c => !tem.has(c))
}

// Linhas da planilha → itens da auditoria, como store.processarExcel* (sem os avisos de tela).
export const itensDaPlanilha = async ({ linhas, tipo, dia, auditorias, aguardarItens }) => {
  let r
  if (tipo === 'Etiqueta') {
    r = tratarLinhasEtiqueta(linhas)
    if (r.redirecionar) r = tratarLinhasPresenca(linhas)
  } else {
    r = tratarLinhasPresenca(linhas, tipo === 'Ruptura' ? { dataAuditoria: dia, tipoAuditoria: 'Ruptura' } : {})
    if (r.redirecionar) r = tratarLinhasEtiqueta(linhas)
  }
  let dados = r.dados || []
  // A planilha de ruptura vem sem local: usa o local do item na presença anterior.
  if (tipo === 'Ruptura') {
    if (aguardarItens) await aguardarItens()
    const base = presencaBaseDaRuptura(dia, auditorias)
    if (base) dados = completarLocaisPelaPresenca(dados, base.dados)
  }
  return dados
}

export const analisarItens = (store, tipo, dados, sku, dia) => {
  if (tipo === 'Etiqueta') return store.analisarDadosEtiqueta(dados, sku)
  if (tipo === 'Ruptura') return store.analisarDadosRuptura(dados, sku, { dataReferencia: dia })
  return store.analisarDadosPresenca(dados, sku)
}

const pct = v => `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
const dataBR = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

// Diferenças entre o painel e o RUB numa auditoria (para a lista de divergências).
export const divergenciasDaAuditoria = ({ grupo, analise, anterior, sku = null }) => {
  const nome = `${grupo.tipo} de ${dataBR(grupo.dia)}`
  const lista = []
  if (grupo.misto) {
    lista.push({ tipo: 'auditoria-mista', chave: grupo.chave, titulo: `${nome}: o RUB tem tipos diferentes no mesmo dia`, detalhe: `O RUB tem ${Object.entries(grupo.tipos).map(([t, n]) => `${n} de ${t}`).join(' e ')} nesse dia. O painel importou tudo como ${grupo.tipo}.` })
  }
  // Aberta no RUB, os números mudam a cada leitura: só confere depois de encerrada.
  if (analise && grupo.encerrada && analise.itensPendentes !== grupo.pendentes) {
    lista.push({
      tipo: 'pendentes',
      chave: grupo.chave,
      titulo: `${nome}: pendentes diferentes do índice do RUB`,
      detalhe: `Painel: ${analise.itensPendentes.toLocaleString('pt-BR')} pendentes (${pct(analise.parcialPercentual)}). RUB: ${grupo.pendentes.toLocaleString('pt-BR')} (${pct(grupo.percentual)}), somando as ${grupo.locais.length} auditorias por local. Confira se a planilha do RUB veio completa.`
    })
  }
  if (anterior && anterior.origem !== 'rub') {
    const antes = anterior.analise?.itensPendentes ?? null
    lista.push({
      tipo: 'substituida',
      chave: grupo.chave,
      titulo: `${nome}: planilha enviada à mão substituída pelo RUB`,
      detalhe: `Antes: ${antes === null ? 'sem análise' : `${antes.toLocaleString('pt-BR')} pendentes`}, SKU ${Number(anterior.sku || 0).toLocaleString('pt-BR')}. Agora (RUB): ${analise.itensPendentes.toLocaleString('pt-BR')} pendentes, SKU ${Number(sku || grupo.base).toLocaleString('pt-BR')}.`
    })
  }
  if (anterior && anterior.status === 'fechada' && !grupo.encerrada && !anterior.cancelamento) {
    lista.push({ tipo: 'reaberta', chave: grupo.chave, titulo: `${nome}: fechada no painel, ainda aberta no RUB`, detalhe: 'O painel voltou a mostrar a auditoria como em andamento, como está no RUB.' })
  }
  return lista
}

// Cria ou atualiza a auditoria do painel com a planilha do RUB. Devolve { auditoria, criada, divergencias }.
export const aplicarAuditoriaRub = async ({ store, grupo, linhas, agora = new Date() }) => {
  const dados = await itensDaPlanilha({ linhas, tipo: grupo.tipo, dia: grupo.dia, auditorias: store.auditoriasValidas, aguardarItens: store.aguardarItens })
  // Ruptura continua a presença: SKU da presença da semana (o RUB usa só os itens que sobraram).
  const sku = grupo.tipo === 'Ruptura' ? skuDaRuptura(grupo.dia, store.auditoriasValidas, grupo.base) : grupo.base
  const analise = analisarItens(store, grupo.tipo, dados, sku, grupo.dia)
  const status = grupo.encerrada ? 'fechada' : 'em_andamento'
  const rub = {
    assinatura: grupo.assinatura,
    auditorias: grupo.locais.length,
    encerradas: grupo.locais.filter(l => l.encerrada).length,
    pendentes: grupo.pendentes,
    base: grupo.base,
    percentual: grupo.percentual,
    ultimaLeitura: grupo.ultimaLeitura,
    atualizadoEm: agora.toISOString()
  }
  // Mais de uma do mesmo dia e tipo: o RUB atualiza a válida mais recente (a que o calendário mostra); uma
  // cancelada só quando é a única. Antes, uma cancelada mais nova recebia os dados e a aberta ficava parada.
  const existentes = store.auditorias
    .filter(a => String(a.data).slice(0, 10) === grupo.dia && a.tipo === grupo.tipo)
    .sort((a, b) => Boolean(a.cancelamento) - Boolean(b.cancelamento) || b.id - a.id)
  const anterior = existentes[0] || null
  const divergencias = divergenciasDaAuditoria({ grupo, analise, anterior, sku })
  const validas = existentes.filter(a => !a.cancelamento)
  if (validas.length > 1) {
    divergencias.push({ tipo: 'duplicada', chave: grupo.chave, titulo: `${grupo.tipo} de ${dataBR(grupo.dia)}: ${validas.length} auditorias válidas no painel`, detalhe: `O RUB atualizou a mais recente (#${anterior.id}). Confira as outras (#${validas.slice(1).map(a => a.id).join(', #')}) e exclua ou cancele as que sobraram.` })
  }
  const campos = { sku, dados, analise, parcial: analise.parcialPercentual, total: analise.totalItens, origem: 'rub', rub }
  if (anterior) {
    // Cancelada no painel continua cancelada (e fechada), mesmo que o RUB mude.
    await store.updateAuditoria(anterior.id, anterior.cancelamento ? campos : { ...campos, status })
    return { auditoria: anterior, criada: false, divergencias }
  }
  const nova = await store.addAuditoria({ data: grupo.dia, tipo: grupo.tipo, status, ...campos })
  return { auditoria: nova, criada: true, divergencias }
}

// Estoque do painel × quadro "Em estoque" do Dashboard do RUB.
export const divergenciaEstoque = (totalPlanilha, quadros) => {
  const linha = (quadros?.Produtos || []).find(l => /^em estoque$/i.test(String(l.DESCRICAO || '').trim()))
  const rub = linha ? Number(String(linha.VALOR).replace(/\D/g, '')) : null
  if (rub === null || !Number.isFinite(rub)) return null
  const diferenca = Math.abs(rub - totalPlanilha)
  // O estoque muda ao longo do dia; até 1% de diferença entre a planilha e o quadro é normal.
  if (diferenca <= Math.max(5, rub * 0.01)) return null
  return { tipo: 'estoque', chave: 'estoque', titulo: 'Estoque total diferente do quadro do RUB', detalhe: `A planilha trouxe ${totalPlanilha.toLocaleString('pt-BR')} produtos com estoque; o quadro "Em estoque" do Dashboard do RUB mostra ${rub.toLocaleString('pt-BR')}.` }
}

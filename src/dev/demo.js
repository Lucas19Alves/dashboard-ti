// Dados fictícios para testar o sistema localmente (só no `npm run dev`, abrindo com ?demo).
// As planilhas são geradas em CSV no mesmo formato do ERP e passam pelo mesmo processamento
// das reais. Apaga os dados deste navegador antes de criar os novos.
import { db } from '../db/appDb'
import { useAuditoriasStore } from '../stores/auditoriasStore'
import { useVencimentosStore } from '../stores/vencimentosStore'
import { useEstoqueTotalStore } from '../stores/estoqueTotalStore'
import { mesclarImportacao, tratarPlanilha } from '../utils/estoque/naoVinculados'
import { configuracoes } from '../composables/useConfiguracoes'

// Aleatório com semente: os mesmos dados a cada carga.
let semente = 20261113
const rnd = () => {
  semente = (semente + 0x6D2B79F5) | 0
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1))
const um = lista => lista[Math.floor(rnd() * lista.length)]
const chance = p => rnd() < p

const SETORES = {
  'MERCEARIA DOCE': ['G08A', 'G08B', 'G08C', 'G08D', 'G09C'],
  'MERCEARIA SALGADA': ['G06B', 'G06C', 'G06D', 'G07A', 'G07B', 'G09A', 'G09B'],
  'LIMPEZA': ['G04A', 'G04C', 'G04D'],
  'BAZAR': ['G04B', 'G05A', 'G05B', 'G05C'],
  'HIGIENE PESSOAL': ['G02A', 'G02B', 'G03A'],
  'BEBIDAS': ['G01A', 'G01B', 'G02C', 'G02D', 'PL01'],
  'BASICOS': ['G10A', 'G10B'],
  'LACTEO E PERECIVEL FRESCO': ['PF01', 'PF02', 'PF03'],
  'PERECIVEL INDUSTRIALIZADO': ['F01', 'F02', 'F03', 'EMP01'],
  'FLV': ['FLV'],
  'ACOUGUE / CARNE EMBALADA': ['ACG01']
}
const NOMES = {
  'MERCEARIA DOCE': ['CHOC', 'BISC RECH', 'BALA', 'ACHOCOLATADO', 'CEREAL MATINAL', 'DOCE LEITE', 'GELATINA', 'PANETTONE'],
  'MERCEARIA SALGADA': ['MOLHO TOM', 'MACARRAO', 'AZEITE', 'MILHO VERDE', 'ATUM', 'BISC SALG', 'MAIONESE', 'TEMPERO'],
  'LIMPEZA': ['DETERGENTE', 'SABAO PO', 'AMACIANTE', 'DESINF', 'ESPONJA', 'AGUA SANIT'],
  'BAZAR': ['POTE PLAST', 'PANO PRATO', 'COPO DESC', 'PILHA', 'LAMPADA', 'VASSOURA'],
  'HIGIENE PESSOAL': ['SH', 'COND', 'SABONETE', 'CR DENTAL', 'DESOD', 'PAPEL HIG'],
  'BEBIDAS': ['REFRIG', 'SUCO', 'AGUA MIN', 'CERVEJA', 'ENERGETICO', 'CHA GELADO'],
  'BASICOS': ['ARROZ', 'FEIJAO', 'ACUCAR', 'FARINHA TRIGO', 'CAFE', 'OLEO SOJA'],
  'LACTEO E PERECIVEL FRESCO': ['IOGURTE', 'QJ MUSSARELA', 'REQ CREM', 'MANTEIGA', 'LEITE FERM'],
  'PERECIVEL INDUSTRIALIZADO': ['SALSICHA', 'LING TOSCANA', 'PIZZA CONG', 'HAMBURGUER', 'NUGGETS'],
  'FLV': ['BANANA PRATA', 'TOMATE', 'BATATA', 'CEBOLA', 'MACA', 'ALFACE'],
  'ACOUGUE / CARNE EMBALADA': ['CAR BOV PATINHO', 'CAR BOV ALCATRA', 'P FGO COXA', 'CAR SU LOMBO']
}
const MARCAS = ['YPE', 'NESTLE', 'PREDILECTA', 'SADIA', 'SEARA', 'PIRACANJUBA', 'CAMIL', 'OMO', 'COLGATE', 'COCA-COLA', 'ITALAC', 'QUALY', 'ORQUIDEA', 'TIROLEZ']
const FORNECEDORES = ['8092 - PIRACANJUBA', '1201 - NESTLE BRASIL', '3310 - BRF', '4410 - JBS SEARA', '5520 - UNILEVER', '6630 - COCA-COLA FEMSA', '7740 - CAMIL ALIMENTOS', '9950 - DIST LOCAL']
const USUARIOS = ['5485398 (GISELE FERREIRA DE NORONHA)', '5512044 (JOAO PEDRO ALVES)', '5498120 (MARIA CLARA SOUZA)', '5530771 (CARLOS EDUARDO LIMA)', '5477310 (ANA BEATRIZ ROCHA)', '5521903 (RAFAEL OLIVEIRA)', '5503318 (PATRICIA GOMES)', '5541276 (LUCAS MENDES)']

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const br = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
const somar = (d, dias) => { const n = new Date(d); n.setDate(n.getDate() + dias); return n }
const csv = (nome, colunas, linhas) => {
  const cel = v => `"${String(v ?? '').replaceAll('"', '""')}"`
  const texto = [colunas.map(cel).join(';'), ...linhas.map(l => colunas.map(c => cel(l[c])).join(';'))].join('\n')
  return new File([texto], `${nome}.csv`, { type: 'text/csv' })
}

// Catálogo: ~500 produtos, cada um com local, setor e classe.
const catalogo = []
let codigo = 100100
for (const [setor, locais] of Object.entries(SETORES)) {
  const raiz = `${10 + Object.keys(SETORES).indexOf(setor)} - ${setor}`
  for (let i = 0; i < locais.length * 12; i++) {
    const tipo = um(NOMES[setor])
    catalogo.push({
      codigo: String(codigo++),
      produto: `${tipo} ${um(MARCAS)} ${int(1, 20) * 50}${um(['G', 'ML', 'G', 'UN'])}`,
      setor: raiz,
      classe: `${raiz.split(' - ')[0]}.${NOMES[setor].indexOf(tipo) + 1} - ${tipo}`,
      local: locais[i % locais.length],
      fornecedor: um(FORNECEDORES),
      custo: (int(300, 4000) / 100).toFixed(2).replace('.', ','),
      // Perfil de estoque: some da gôndola (reincidência), parado (sem venda), zerado no sistema mas na gôndola.
      estoqueBase: int(4, 120),
      perfil: chance(0.035) ? 'some' : chance(0.05) ? 'parado' : chance(0.025) ? 'zerado' : 'normal'
    })
  }
}
// Itens que ficam fisicamente em outro local (viram "lido não pertence" e vínculo suspeito).
const foraDoLugar = new Map(catalogo.filter(() => chance(0.02)).map(p => [p.codigo, um(Object.values(SETORES).flat().filter(l => l !== p.local))]))

const colunasAuditoria = ['Código', 'Produto', 'Classe de Produto Raiz', 'Classe de Produto', 'Fornecedor', 'Local', 'Usuário', 'Situação', 'Auditado em', 'Estoque atual', 'Lido não pertence', 'Dias sem venda', 'Custo Ruptura']

const linhaAuditoria = (p, dia, tipo, qualidade) => {
  const estoque = p.perfil === 'zerado' ? 0 : chance(0.02) ? 0 : Math.max(1, p.estoqueBase + int(-3, 3))
  // Quem "some" quase nunca é achado na Presença/Ruptura; metade deles ainda vende (está no depósito).
  const lido = chance(p.perfil === 'some' ? 0.04 : qualidade)
  const diasSemVenda = p.perfil === 'parado' || (p.perfil === 'some' && Number(p.codigo) % 2) ? int(35, 120) : int(0, 20)
  const hora = `${String(int(8, 19)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00`
  const base = {
    'Código': p.codigo, Produto: p.produto, 'Classe de Produto Raiz': p.setor, 'Classe de Produto': p.classe, Fornecedor: p.fornecedor,
    Local: `${p.local} - ${p.local}`, 'Estoque atual': estoque, 'Lido não pertence': 'Não', 'Dias sem venda': diasSemVenda, 'Custo Ruptura': p.custo
  }
  const usuario = um(USUARIOS)
  if (tipo === 'Etiqueta') {
    const situacao = !lido ? (estoque ? 'Não lido com estoque' : 'Não lido sem estoque') : estoque ? (chance(0.9) ? 'Atualizado' : 'Desatualizado') : 'Lido sem estoque'
    return { ...base, Usuário: lido ? usuario : '', Situação: situacao, 'Auditado em': lido ? `${br(dia)} ${hora}` : '' }
  }
  const situacao = `${lido ? 'Com Prese' : 'Sem Prese'} Encerrada - ${estoque ? 'Com Estoque' : 'Sem Estoque'}`
  return { ...base, Usuário: lido ? usuario : '', Situação: situacao, 'Auditado em': lido ? `${br(dia)} ${hora}` : '' }
}

const planilhaAuditoria = (dia, tipo, qualidade) => {
  // Item fisicamente em outro local não é achado no local vinculado.
  const linhas = catalogo.map(p => linhaAuditoria(p, dia, tipo, foraDoLugar.has(p.codigo) ? 0 : qualidade))
  for (const [cod, local] of foraDoLugar) {
    const p = catalogo.find(x => x.codigo === cod)
    if (chance(0.8)) linhas.push({ ...linhaAuditoria(p, dia, tipo, 1), Local: `${local} - ${local}`, 'Lido não pertence': 'Sim', Usuário: um(USUARIOS) })
  }
  return linhas
}

const criarAuditorias = async (store, hoje) => {
  const segunda = somar(hoje, -((hoje.getDay() + 6) % 7))
  const plano = [[0, 'Etiqueta'], [1, 'Presença'], [2, 'Ruptura'], [3, 'Etiqueta']]
  for (let semana = -7; semana <= 0; semana++) {
    for (const [desloc, tipo] of plano) {
      const dia = somar(segunda, semana * 7 + desloc)
      if (dia > hoje) continue
      const qualidade = Math.min(0.995, 0.9 + (semana + 7) * 0.012 + rnd() * 0.02)
      const arquivo = csv(`${tipo}-${iso(dia)}`, colunasAuditoria, planilhaAuditoria(dia, tipo, tipo === 'Ruptura' ? qualidade + 0.02 : qualidade))
      const data = iso(dia)
      const opts = { dataAuditoria: data, tipoAuditoria: tipo }
      const dados = tipo === 'Etiqueta' ? await store.processarExcelEtiqueta(arquivo)
        : tipo === 'Ruptura' ? await store.processarExcelRuptura(arquivo, opts)
          : await store.processarExcelPresenca(arquivo)
      const sku = catalogo.length
      const analise = tipo === 'Etiqueta' ? store.analisarDadosEtiqueta(dados, sku)
        : tipo === 'Ruptura' ? store.analisarDadosRuptura(dados, sku, { dataReferencia: data })
          : store.analisarDadosPresenca(dados, sku)
      // Como se tivesse vindo do RUB (selo "do RUB" e índice oficial).
      const rub = { auditorias: 12, encerradas: 12, pendentes: analise.itensPendentes, base: sku, percentual: analise.parcialPercentual, atualizadoEm: new Date().toISOString() }
      const nova = await store.addAuditoria({ sku, tipo, data, dados, analise, parcial: analise.parcialPercentual, total: analise.totalItens, origem: 'rub', rub })
      if (semana < 0) await store.updateAuditoria(nova.id, { status: 'fechada' })
    }
  }
}

// Validades com 28 dias de histórico simulado: cada produto tem lotes (validade e quantidade), vende
// todo dia do lote que vence antes (alguns fora de ordem), compra quando o estoque baixa e retira os
// vencidos (às vezes com atraso). Daí saem as fotos diárias do estoque e das validades, as planilhas de
// validades e de estoque total de hoje e os lotes do RUB.
const DIAS_HISTORICO = 28
let lotesDemo = []
const criarVencimentos = async (hoje) => {
  const produtos = catalogo.filter(p => !/BAZAR|LIMPEZA/.test(p.setor) && chance(0.35))
  const fotosEstoque = new Map()
  const fotosValidade = new Map()
  const adicionar = (mapa, data, item) => { if (!mapa.has(data)) mapa.set(data, []); mapa.get(data).push(item) }
  const linhas = []
  const estoqueHoje = []
  const removidos = []
  const quedas = []
  lotesDemo = []
  for (const p of produtos) {
    const venda = p.perfil === 'parado' ? 0 : rnd() * 4
    const foraDeOrdem = chance(0.08)
    const atrasaRetirada = chance(0.3)
    const comQueda = chance(0.06)
    let lotes = [{ v: -DIAS_HISTORICO + int(2, 18), q: int(4, 30), sai: null }, { v: -DIAS_HISTORICO + int(15, 40), q: int(4, 30), sai: null }]
    let compra = -DIAS_HISTORICO - int(1, 10)
    let d = int(0, 3)
    for (let t = -DIAS_HISTORICO + 1; t <= 0; t++) {
      // Vencido fica na lista até ser retirado (no dia seguinte, ou dias depois).
      for (const l of lotes) if (l.v <= t && l.sai === null) l.sai = l.v + (atrasaRetirada ? int(2, 5) : 1)
      for (const l of lotes) if (l.sai !== null && t >= l.sai && l.q > 0) removidos.push({ p, dia: t, q: l.q })
      lotes = lotes.filter(l => l.sai === null || t < l.sai)
      const validos = lotes.filter(l => l.v > t && l.q > 0).sort((a, b) => a.v - b.v)
      if (foraDeOrdem) validos.reverse()
      let s = venda ? Math.round(rnd() * venda * 2) : 0
      const vendeu = s > 0 && validos.length > 0
      for (const l of validos) { const x = Math.min(l.q, s); l.q -= x; s -= x }
      // De vez em quando o estoque cai sem venda (avaria, troca).
      if (comQueda && t === -6 && validos[0]?.q > 2) { validos[0].q -= 2; quedas.push({ p, dia: t }) }
      lotes = lotes.filter(l => l.q > 0)
      d = vendeu ? 0 : d + 1
      if (lotes.reduce((a, l) => a + l.q, 0) < 6 && chance(0.6)) { lotes.push({ v: t + int(6, 30), q: int(10, 40), sai: null }); compra = t }
      const data = iso(somar(hoje, t))
      const e = lotes.reduce((a, l) => a + l.q, 0)
      adicionar(fotosEstoque, data, { c: p.codigo, e, d, u: iso(somar(hoje, compra)), s: p.setor.replace(/^\d+\s*-\s*/, '') })
      for (const l of lotes) adicionar(fotosValidade, data, { c: p.codigo, v: iso(somar(hoje, l.v)), q: l.q, e, k: 1, u: 'UN', s: 'Ativo', st: p.setor, f: p.fornecedor, p: p.produto })
    }
    const e = lotes.reduce((a, l) => a + l.q, 0)
    estoqueHoje.push({ 'Código': p.codigo, Nome: p.produto, Estoque: e, 'Estoque Indisponível': 0, 'Dias sem venda': d, 'Última venda': br(somar(hoje, -d)), 'Última Compra': br(somar(hoje, compra)), 'Classe de Produto': p.classe, 'Classe de Produto Raiz': p.setor, Fornecedor: p.fornecedor })
    for (const l of lotes) {
      linhas.push({
        'Código': p.codigo, Produto: p.produto, Situação: 'Ativo', 'Data de validade': br(somar(hoje, l.v)), 'Estoque atual': e,
        'Classe de Produto Raiz': p.setor, Fornecedor: p.fornecedor, Locais: p.local, Usuário: um(USUARIOS), 'Última compra': br(somar(hoje, compra))
      })
      lotesDemo.push({ CODIGO: p.codigo, DATA_VALIDADE: iso(somar(hoje, l.v)), QTD_VALIDADE: String(l.q), DATA_ENTRADA: iso(somar(hoje, compra)), LOCAL: p.local })
    }
  }
  await useVencimentosStore().processarExcelVencimentos(csv('validades', Object.keys(linhas[0]), linhas))
  const agora = new Date().toISOString()
  await db.estoqueFotos.bulkPut([...fotosEstoque].map(([data, itens]) => ({ id: data, data, importadoEm: agora, arquivo: 'demonstração', total: itens.length })))
  await db.estoqueFotoItens.bulkPut([...fotosEstoque].map(([data, itens]) => ({ id: data, itens })))
  await db.validadeFotos.bulkPut([...fotosValidade].map(([data, itens]) => ({ id: data, data, salvaEm: agora, total: itens.length })))
  await db.validadeFotoItens.bulkPut([...fotosValidade].map(([data, itens]) => ({ id: data, itens })))
  await db.acompanhamento.bulkPut(criarAcompanhamento(hoje, produtos, removidos, quedas))
  // Estoque total de hoje (a mesma simulação): a foto de hoje é refeita pela importação, com os mesmos números.
  await useEstoqueTotalStore().importar(csv('estoque', Object.keys(estoqueHoje[0]), estoqueHoje))
}

// Registros de quem resolveu (tabela `acompanhamento`), no formato do RUB: tarefas de validade, baixas (por
// vencimento dos lotes retirados, por avaria das quedas) e entrada e saída das listas de alerta.
const criarAcompanhamento = (hoje, produtos, removidos, quedas) => {
  const nome = u => u.replace(/^d+s*((.*))$/, '$1')
  const quando = (dias, hora = '10:00') => `${iso(somar(hoje, dias))} ${hora}:00.000`
  const tarefas = []
  const baixas = []
  let req = 52000
  let tarefa = 490000
  const baixa = (p, dias, motivo, qtd) => {
    const u = um(USUARIOS)
    baixas.push({ ID_REQUISICAO_AVARIA: String(req++), MOTIVO: motivo, TIPO_MOV: 'MIP', SITUACAO_MOV: 'Finalizada', DATA_INICIO: quando(dias, `${int(8, 18)}:${int(10, 59)}`), DATA_FIM: quando(dias, '19:00'), USERNAME: u, LOCAL_ORIGEM: 'LJ', CODIGO: p.codigo, QTD: String(qtd), CUSTO: (qtd * (int(150, 3000) / 100)).toFixed(2) })
  }
  const novaTarefa = (p, criada, dias, situacao, usuario) => tarefas.push({ ID_TAREFA: String(tarefa++), TAREFA_TIPO: 'Validade', TIPO: '26', TAREFA_SITUACAO: situacao, PRODUTO_CODIGO: p.codigo, PRODUTO_NOME: p.produto, CLASSE: p.setor, DATA_CRIACAO: quando(criada, '04:00'), ULTIMA_ALTERACAO: quando(dias, `${int(7, 17)}:${int(10, 59)}`), USUARIO_ATRIBUICAO: usuario })
  // Lote vencido retirado: com baixa por vencimento, só com a tarefa encerrada ou sem registro.
  for (const r of removidos) {
    const x = rnd()
    if (x < 0.6) baixa(r.p, r.dia - (chance(0.3) ? 1 : 0), '338: LOJA - VENCIMENTO', r.q)
    else if (x < 0.85) novaTarefa(r.p, r.dia - 1, r.dia, 'Encerrada', nome(um(USUARIOS)))
  }
  for (const q of quedas) if (chance(0.5)) baixa(q.p, q.dia, '334: LOJA - AVARIA OPERACIONAL', 2)
  // Tarefas de validade dos últimos dias, em todas as situações.
  for (const p of produtos.slice(0, 60)) {
    const criada = -int(0, 10)
    const x = rnd()
    const situacao = x < 0.5 ? 'Encerrada' : x < 0.7 ? 'Cancelada Usuário' : x < 0.8 ? 'Cancelada Sistema' : 'Aberta'
    const feita = situacao === 'Aberta' ? criada : Math.min(0, criada + int(0, 2))
    novaTarefa(p, criada, feita, situacao, situacao === 'Cancelada Sistema' || (situacao === 'Aberta' && chance(0.5)) ? '' : nome(um(USUARIOS)))
  }
  // Listas de alerta: quando o item entrou e saiu (estoque negativo resolvido por ajuste com baixa).
  const registro = []
  for (const [tipo, n] of [['negativo', 10], ['faltaGondola', 14], ['transito', 8]]) {
    for (let k = 0; k < n; k++) {
      const p = um(catalogo)
      const abre = -int(2, 20)
      const fecha = chance(0.75) ? Math.min(0, abre + int(1, 5)) : null
      if (tipo === 'negativo' && fecha !== null && chance(0.7)) baixa(p, fecha, '9996: IDENTIFICACAO DE QUANTIDADE/VALOR', int(1, 6))
      registro.push({ id: `${tipo}|${p.codigo}|${abre}`, tipo, codigo: p.codigo, produto: p.produto, detalhe: null, abertaEm: `${iso(somar(hoje, abre))}T08:00:00.000Z`, vistaEm: `${iso(somar(hoje, fecha ?? 0))}T08:00:00.000Z`, fechadaEm: fecha === null ? null : `${iso(somar(hoje, fecha))}T09:00:00.000Z`, antesDoRegistro: false })
    }
  }
  return [{ chave: 'tarefas', valor: tarefas }, { chave: 'baixas', valor: baixas }, { chave: 'registro', valor: registro }]
}

const criarNaoVinculados = async (hoje, auditorias) => {
  const novo = n => {
    const p = um(catalogo)
    return { 'Código': String(900000 + n), Nome: `${p.produto.split(' ')[0]} LANCAMENTO ${um(MARCAS)} ${int(1, 9) * 100}G`, Estoque: int(0, 300), 'Dias sem venda': chance(0.3) ? '' : int(0, 25), 'Classe de Produto': chance(0.85) ? p.classe : '99.1 - NOVA CLASSE', 'Classe de Produto Raiz': p.setor, Fornecedor: p.fornecedor }
  }
  const doCatalogo = p => ({ 'Código': p.codigo, Nome: p.produto, Estoque: int(1, 200), 'Dias sem venda': int(0, 20), 'Classe de Produto': p.classe, 'Classe de Produto Raiz': p.setor, Fornecedor: p.fornecedor })
  const achados = [...foraDoLugar.keys()].slice(0, 4).map(c => doCatalogo(catalogo.find(p => p.codigo === c)))
  const ontem = [...achados, ...Array.from({ length: 10 }, (_, i) => novo(i)), ...catalogo.slice(0, 3).map(doCatalogo)]
  const hojeLista = [...achados.slice(1), ...Array.from({ length: 14 }, (_, i) => novo(i + 4))]
  let itens = mesclarImportacao([], tratarPlanilha(ontem, auditorias), iso(somar(hoje, -3)))
  itens = mesclarImportacao(itens, tratarPlanilha(ontem.slice(0, 12), auditorias), iso(somar(hoje, -1)))
  itens = mesclarImportacao(itens, tratarPlanilha(hojeLista, auditorias), iso(hoje))
  await db.naoVinculados.bulkPut(JSON.parse(JSON.stringify(itens)))
}

// O que a atualização pelo RUB guarda (tabela `rub`), no formato do RUB, para as telas do RUB terem
// conteúdo: auditorias por local, listas, quadros, coletores, avisos e a última atualização.
const LOJA_DEMO = '101'
const criarRub = async (store, hoje) => {
  const agora = new Date()
  const auditorias = store.auditorias.filter(a => !a.cancelamento).sort((a, b) => String(a.data).localeCompare(String(b.data)))
  const ultima = auditorias.at(-1)
  const grupos = auditorias.map((a) => {
    const programa = a.tipo === 'Etiqueta' ? 'etiqueta' : 'presenca'
    const porLocal = a.analise?.porLocal || {}
    const nomes = Object.keys(porLocal).filter(l => l !== 'Não especificado')
    const aberta = a === ultima
    const locais = nomes.map((local, i) => ({ id: `${a.id}${i}`, local, tipo: a.tipo, situacao: aberta && i % 3 === 0 ? 'Em andamento' : 'Encerrada', encerrada: !(aberta && i % 3 === 0), pendentes: porLocal[local].pendentes || 0, base: (porLocal[local].pendentes || 0) + (porLocal[local].lidos || 0), itens: 0 }))
    // Aberta no RUB: o índice do RUB ainda muda (aparece como "Em andamento" nas divergências).
    const pendentes = a.analise.itensPendentes + (aberta ? 3 : 0)
    return { chave: `${programa}|${a.data}`, programa, dia: a.data, tipo: a.tipo, misto: false, tipos: { [a.tipo]: locais.length }, locais, pendentes, base: a.sku, percentual: Number(((pendentes / a.sku) * 100).toFixed(2)), encerrada: !aberta, ultimaLeitura: `${a.data} 11:40:00`, assinatura: 'demo' }
  }).reverse()
  const produto = (p, extra = {}) => ({ CODIGO: p.codigo, NOME: p.produto, ESTOQUE_DISPONIVEL: String(int(4, 90)), ESTOQUE_INDISPONIVEL: '0', DIAS_SEM_VENDA: int(0, 6), ULTIMA_VENDA: iso(somar(hoje, -int(0, 5))), ULTIMA_COMPRA: iso(somar(hoje, -int(3, 30))), T1_CODIGO: p.classe, T5_NOME: p.setor, T3_NOME: p.fornecedor, POSICAO: int(1, 3000), ...extra })
  const sorteio = n => Array.from({ length: n }, () => um(catalogo))
  const motivos = ['3: AVARIA', '3: AVARIA', '7: CONSUMO INTERNO', '5: VENCIMENTO', '5: VENCIMENTO', '9: FURTO IDENTIFICADO']
  const listas = {
    rupturaExposicao: sorteio(23).map(p => produto(p)),
    estoqueNegativo: sorteio(9).map(p => produto(p, { ESTOQUE_DISPONIVEL: String(-int(1, 24)) })),
    semVenda: sorteio(14).map(p => produto(p, { DIAS_SEM_VENDA: int(31, 140) })),
    validadeLotes: lotesDemo,
    movimentacoes: Array.from({ length: 38 }, (_, i) => ({ ID_REQUISICAO_AVARIA: String(70100 + i), CODIGO: um(motivos), VIEW_COLUMN_TIPO: 'Perda', VIEW_COLUMN_SITUACAO: 'Encerrada', CUSTO: (rnd() * 180 + 4).toFixed(2), DATA_INICIO: iso(somar(hoje, -int(0, 29))), USERNAME: um(USUARIOS), LOCAL_ORIGEM: um(Object.values(SETORES).flat()) })),
    tarefas: sorteio(17).map(p => ({ TAREFA_TIPO: 'Validade', TAREFA_SITUACAO: chance(0.7) ? 'Aberta' : 'Em execução', USUARIO_ATRIBUICAO: chance(0.6) ? um(USUARIOS) : '', DATA_CRIACAO: `${iso(somar(hoje, -int(0, 2)))} 0${int(6, 9)}:${int(10, 59)}`, PRODUTO_CODIGO: p.codigo, PRODUTO_NOME: p.produto, CLASSE: p.setor, ESTOQUE: String(int(1, 40)) })),
    dispositivos: Array.from({ length: 14 }, (_, i) => ({ IDENTIFICACAO: `COLETOR ${String(i + 1).padStart(2, '0')}`, VIEW_COLUMN_STATUS: i < 6 ? 'Logado' : i < 13 ? 'Offline' : 'Bloqueado', NOME: i < 6 ? USUARIOS[i] : '', TIPO: 'TC21', VERSAO: '4.12.0', PATRIMONIO: String(880100 + i), T2_NOME: i === 13 ? 'Manutenção' : '' }))
  }
  const quadros = {
    painel_validade: [
      { CONFIRMADAS: 'Não confirmadas', SITUACAO: 'TOTAL - Vencidas', QUANTIDADE: '18' },
      { CONFIRMADAS: 'Não confirmadas', SITUACAO: 'TOTAL - A vencer', QUANTIDADE: '96' },
      { CONFIRMADAS: 'Confirmadas', SITUACAO: 'TOTAL - A vencer', QUANTIDADE: '41' }
    ],
    Produtos: [{ GRUPO: 'Local', DESCRICAO: 'TR - TROCA', VALOR: '12' }, { GRUPO: 'Local', DESCRICAO: 'RS - RESERVA', VALOR: '5' }]
  }
  const etapas = [
    { id: 'auditorias', rotulo: 'Auditorias', status: 'concluido', detalhe: '2 de 2 dias' },
    { id: 'validades', rotulo: 'Validades', status: 'concluido', detalhe: '' },
    { id: 'estoque', rotulo: 'Estoque total', status: 'concluido', detalhe: '' },
    { id: 'naoVinculados', rotulo: 'Não vinculados', status: 'concluido', detalhe: '' },
    { id: 'alertas', rotulo: 'Alertas de estoque', status: 'concluido', detalhe: '' },
    { id: 'perdas', rotulo: 'Perdas', status: 'semAcesso', detalhe: 'seu usuário do RUB não tem acesso' },
    { id: 'coletores', rotulo: 'Coletores', status: 'concluido', detalhe: '' },
    { id: 'tarefas', rotulo: 'Tarefas', status: 'concluido', detalhe: '' }
  ]
  const avisos = [{ tipo: 'acesso', titulo: 'Sem acesso a Movimentações internas (perdas)', detalhe: 'O usuário do RUB usado na atualização não abre essa tela. As perdas mostradas são da última vez em que vieram. Peça o acesso ao responsável ou atualize com outro usuário.', chave: 'acesso|perdas', em: agora.toISOString() }]
  const registros = [
    ['info', { loja: `${LOJA_DEMO} - LOJA DEMONSTRAÇÃO`, lojaNumero: Number(LOJA_DEMO), versaoRub: '8.3.1', origemRub: `http://l0${LOJA_DEMO}-rub01`, ultimaColeta: somar(agora, 0).toISOString(), ultimoResumo: agora.toISOString() }],
    ['grupos', grupos], ['quadros', quadros], ['avisos', avisos],
    ['ultimas', { estoque: agora.toISOString(), cadastros: agora.toISOString(), validades: agora.toISOString() }],
    ['historico', [{ inicio: agora.toISOString(), etapas, fim: agora.toISOString() }]],
    ['divergencias', [{ tipo: 'substituida', chave: grupos.at(-1).chave, titulo: `${grupos.at(-1).tipo} de ${grupos.at(-1).dia.split('-').reverse().join('/')}: planilha enviada à mão substituída pelo RUB`, detalhe: 'Antes: 41 pendentes, SKU 480. Agora (RUB): os números oficiais do RUB.', em: agora.toISOString() }]],
    ...Object.entries(listas).map(([nome, linhas]) => [`lista:${nome}`, { linhas, em: agora.toISOString() }])
  ]
  await db.rub.bulkPut(registros.map(([chave, valor]) => ({ chave, valor: JSON.parse(JSON.stringify(valor)) })))
}

export const carregarDemo = async (pinia) => {
  await Promise.all([db.auditorias.clear(), db.vencimentos.clear(), db.planosAcao.clear(), db.naoVinculados.clear(), db.itensAuditoria.clear(), db.rub.clear(), db.estoqueTotal.clear(), db.config.delete('estoqueTotal'), db.estoqueFotos.clear(), db.estoqueFotoItens.clear(), db.validadeFotos.clear(), db.validadeFotoItens.clear(), db.acompanhamento.clear()])
  const store = useAuditoriasStore(pinia)
  store.auditorias = []
  const hoje = new Date()
  await criarAuditorias(store, hoje)
  // Uma auditoria cancelada, para o histórico mostrar como fica.
  const antiga = [...store.auditorias].sort((a, b) => String(a.data).localeCompare(String(b.data)))[2]
  if (antiga) await store.cancelarAuditoria(antiga.id, 'Falta de equipe')
  await criarVencimentos(hoje)
  await criarNaoVinculados(hoje, store.auditorias)
  await criarRub(store, hoje)
  configuracoes.loja.numero = LOJA_DEMO
  configuracoes.loja.configurado = true
  // Os avisos do processamento das planilhas não interessam na carga do demo.
  setTimeout(() => store.toasts.splice(0), 0)
}

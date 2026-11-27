import { codigoDoItem, localDoItem, numeroEstoque, produtoDoItem, setorDoItem, temEstoque, usuarioDoItem } from './itemAuditoria'
import { isItemLido } from './itemLido'
import { metricasAuditoria } from './metricasAuditoria'
import { analisarSinaisAuditoria } from './sinaisAuditoria'

// Pontos de atenção de uma auditoria, por nível. Junta dois tipos de evidência:
// - Leituras: os sinais de comportamento das leituras (sinaisAuditoria.js), agora com nível e com a
//   recorrência do usuário nas auditorias anteriores;
// - Cruzamentos com o RUB: o que aconteceu de fato com cada produto (venda depois da auditoria,
//   reincidência na Presença do RUB, saldo fora da venda, resultado do RUB para o dia).
// Nenhum ponto prova erro ou fraude: cada um diz o que foi visto, em que números e o que conferir.
//
// Ponto: { id, nivel (4 crítico … 1 baixo), categoria, titulo, resumo, acao, evidencias: [{ rotulo, valor }],
//          usuario?, sinal? (o sinal original, com registros e comparação), itens? (linhas de produto) }

export const NIVEIS = [
  { nivel: 4, chave: 'critico', rotulo: 'Crítico', descricao: 'Conferir hoje: forte indício de leitura errada ou de resultado que não representa a loja.' },
  { nivel: 3, chave: 'alto', rotulo: 'Alto', descricao: 'Conferir nesta semana: padrão fora do normal com volume relevante.' },
  { nivel: 2, chave: 'medio', rotulo: 'Médio', descricao: 'Acompanhar: fora do padrão, mas com volume pequeno ou explicação provável.' },
  { nivel: 1, chave: 'baixo', rotulo: 'Baixo', descricao: 'Para contexto: ajuda a entender o resultado, sem ação imediata.' }
]
export const rotuloNivel = n => NIVEIS.find(x => x.nivel === n)?.rotulo || '—'

const CATEGORIA_LEITURA = 'Leituras do coletor'
const CATEGORIA_RUB = 'Cruzamento com o RUB'
const dia = v => String(v || '').slice(0, 10)
const limitar = n => Math.max(1, Math.min(4, n))
const porVolume = (n, { medio = 5, alto = 30, critico = 150 } = {}) => (n >= critico ? 4 : n >= alto ? 3 : n >= medio ? 2 : 1)
export const chaveUsuario = u => String(u || '').trim().toLowerCase()

// Nível de cada sinal de leitura, pela força do que foi visto (não só pelo tipo).
export const nivelDoSinal = (s) => {
  switch (s.tipo) {
    case 'retomada': return 3
    case 'locais': return s.titulo?.startsWith('Cinco') ? (s.quantidade >= 15 ? 4 : 3) : 2
    case 'ritmo': return s.quantidade >= 80 ? 4 : s.quantidade >= 55 ? 3 : 2
    case 'historico': return 3
    case 'excecoes': return s.quantidade >= 80 ? 3 : 2
    case 'concentracao': return 2
    case 'data': return s.quantidade >= 50 ? 3 : 2
    case 'estoque': return 1
    default: return 2
  }
}
const ACAO_SINAL = {
  retomada: 'Confirmar com o colaborador e a liderança como foi a retomada; conferir por amostragem alguns itens lidos.',
  locais: 'Conferir se o percurso é possível na loja; recontar por amostragem os locais do intervalo.',
  ritmo: 'Conferir se as leituras foram feitas uma a uma (não por lista ou foto da etiqueta).',
  historico: 'Comparar com o que o colaborador costuma fazer e conferir por amostragem.',
  excecoes: 'Ver se o colaborador está lendo produtos de outros locais ou sem estoque; orientar.',
  concentracao: 'Confirmar quem estava na loja nas horas finais e se a divisão do trabalho mudou.',
  data: 'Conferir se a planilha importada é mesmo do dia da auditoria.',
  estoque: 'Conferir o estoque físico desses itens.'
}

// Itens de uma auditoria com o que importa para os cruzamentos.
const itensDaAuditoria = (auditoria) => (Array.isArray(auditoria?.dados) ? auditoria.dados : []).map(item => ({
  codigo: codigoDoItem(item),
  produto: produtoDoItem(item),
  setor: setorDoItem(item),
  local: localDoItem(item),
  usuario: usuarioDoItem(item),
  estoque: numeroEstoque(item?._estoque ?? item?.['Estoque atual'] ?? item?.['Estoque Atual']),
  lido: isItemLido(item),
  comEstoque: temEstoque(item)
})).filter(i => i.codigo)

// produtos: Map código → produto da base única (ultimaVenda, ultimaCompra, foraDaVenda, transito...).
// reincidenciasRub: Map código → vezes pendente (RUB, 6 meses). conferencia: linha de conferenciaAuditorias.
// recorrencia: Map usuário (chave) → { vezes, de } nas auditorias anteriores do mesmo tipo.
export const pontosDeAtencao = ({ auditoria, sinais = [], produtos = null, reincidenciasRub = null, conferencia = null, recorrencia = null } = {}) => {
  const pontos = []
  const diaAud = dia(auditoria?.data)

  // ---------- Leituras do coletor ----------
  sinais.forEach((s, k) => {
    const rec = s.usuario && recorrencia ? recorrencia.get(chaveUsuario(s.usuario)) : null
    const recorrente = rec && rec.vezes >= 2
    pontos.push({
      id: `sinal-${s.tipo}-${k}`,
      nivel: limitar(nivelDoSinal(s) + (recorrente ? 1 : 0)),
      categoria: CATEGORIA_LEITURA,
      titulo: s.titulo,
      resumo: s.resumo,
      acao: ACAO_SINAL[s.tipo] || 'Conferir os registros.',
      usuario: s.usuario || '',
      evidencias: [
        { rotulo: 'Leituras', valor: s.quantidade },
        ...(s.periodo ? [{ rotulo: 'Intervalo', valor: s.periodo }] : []),
        ...(rec ? [{ rotulo: 'Em auditorias anteriores', valor: `sinalizado em ${rec.vezes} de ${rec.de}` }] : [])
      ],
      criterio: s.criterio,
      sinal: s
    })
  })

  // ---------- Cruzamentos com o RUB ----------
  const itens = itensDaAuditoria(auditoria)
  const pendentes = itens.filter(i => !i.lido && i.comEstoque)
  const comProduto = lista => lista.map(i => ({ i, p: produtos?.get(i.codigo) || null }))

  if (produtos?.size && diaAud) {
    // Pendente, mas vendeu no dia ou depois, sem compra no meio: o produto estava na loja.
    const venderam = comProduto(pendentes).filter(({ p }) => p && dia(p.ultimaVenda) >= diaAud && !(dia(p.ultimaCompra) > diaAud))
    if (venderam.length) {
      pontos.push({
        id: 'rub-pendente-vendeu',
        nivel: porVolume(venderam.length, { medio: 5, alto: 40, critico: 200 }),
        categoria: CATEGORIA_RUB,
        titulo: 'Pendentes que venderam depois da auditoria',
        resumo: `${venderam.length} itens ficaram pendentes (não achados), mas o RUB registra venda no dia da auditoria ou depois, sem compra no meio: o produto estava na loja e a leitura falhou.`,
        acao: 'Ver em que locais se concentram e reforçar a leitura neles; conferir se o produto está no local vinculado.',
        evidencias: [
          { rotulo: 'Itens', valor: venderam.length },
          { rotulo: 'Dos pendentes', valor: `${((venderam.length / Math.max(1, pendentes.length)) * 100).toFixed(1).replace('.', ',')}%` },
          { rotulo: 'Locais', valor: new Set(venderam.map(({ i }) => i.local)).size }
        ],
        itens: venderam.map(({ i, p }) => ({ codigo: i.codigo, produto: i.produto, setor: i.setor, local: i.local, estoque: i.estoque, ultimaVenda: dia(p.ultimaVenda) }))
      })
    }

    // Pendência explicada: o estoque está fora da venda (troca, reserva, trânsito...).
    const foraDaVenda = comProduto(pendentes).filter(({ p }) => p && Number(p.foraDaVenda) > 0)
    if (foraDaVenda.length) {
      pontos.push({
        id: 'rub-fora-da-venda',
        nivel: 1,
        categoria: CATEGORIA_RUB,
        titulo: 'Pendentes com estoque fora da venda',
        resumo: `${foraDaVenda.length} pendentes têm estoque em trânsito, troca, reserva ou recall: parte da pendência se explica por isso.`,
        acao: 'Liberar o trânsito e dar destino à troca e à reserva; a pendência desses itens cai junto.',
        evidencias: [{ rotulo: 'Itens', valor: foraDaVenda.length }, { rotulo: 'No trânsito', valor: foraDaVenda.filter(({ p }) => Number(p.transito) > 0).length }],
        itens: foraDaVenda.map(({ i, p }) => ({ codigo: i.codigo, produto: i.produto, setor: i.setor, local: i.local, estoque: i.estoque, foraDaVenda: Number(p.foraDaVenda) || 0, transito: Number(p.transito) || 0 }))
      })
    }
  }

  if (reincidenciasRub?.size) {
    // Pendentes que o RUB marca como reincidentes graves (pendentes em 9+ auditorias em 6 meses).
    const graves = pendentes.map(i => ({ i, vezes: reincidenciasRub.get(i.codigo) || 0 })).filter(x => x.vezes >= 9)
    if (graves.length) {
      const fantasmas = graves.filter(({ i }) => (produtos?.get(i.codigo)?.diasSemVenda ?? 0) >= 60).length
      pontos.push({
        id: 'rub-reincidentes',
        // Reincidente grave já é sério: no mínimo médio.
        nivel: Math.max(2, porVolume(graves.length, { medio: 1, alto: 20, critico: 100 })),
        categoria: CATEGORIA_RUB,
        titulo: 'Pendentes que são reincidentes graves no RUB',
        resumo: `${graves.length} pendentes desta auditoria ficaram pendentes em 9 ou mais auditorias nos últimos 6 meses (tela Reincidências do RUB).${fantasmas ? ` ${fantasmas} deles estão há 60+ dias sem venda: provável estoque que não existe.` : ''}`,
        acao: 'Contar o físico desses itens e ajustar o estoque; os que vendem, procurar no depósito e repor.',
        evidencias: [{ rotulo: 'Itens', valor: graves.length }, { rotulo: 'Sem venda há 60+ dias', valor: fantasmas }],
        itens: graves.map(({ i, vezes }) => ({ codigo: i.codigo, produto: i.produto, setor: i.setor, local: i.local, estoque: i.estoque, vezes, diasSemVenda: produtos?.get(i.codigo)?.diasSemVenda ?? null }))
      })
    }
  }

  if (conferencia && conferencia.situacao === 'Diferente') {
    pontos.push({
      id: 'rub-diferente',
      nivel: 3,
      categoria: CATEGORIA_RUB,
      titulo: 'Resultado diferente do RUB',
      resumo: `O RUB fechou o dia com ${conferencia.rubPendentes} pendentes em ${conferencia.rubBase} itens (${String(conferencia.rubPercentual).replace('.', ',')}%); o painel tem ${conferencia.painelPendentes} em ${conferencia.painelBase}.`,
      acao: 'Atualizar pelo RUB de novo; se continuar diferente, conferir em Análise › Divergências com o RUB.',
      evidencias: [
        { rotulo: 'Pendentes no RUB', valor: conferencia.rubPendentes },
        { rotulo: 'Pendentes no painel', valor: conferencia.painelPendentes },
        { rotulo: 'Locais encerrados', valor: `${conferencia.encerradas} de ${conferencia.locais}` }
      ]
    })
  }

  // Lidos com estoque zerado no sistema: a leitura foi feita, o saldo do sistema está errado.
  const lidosSemEstoque = itens.filter(i => i.lido && !i.comEstoque)
  if (lidosSemEstoque.length) {
    pontos.push({
      id: 'lidos-sem-estoque',
      nivel: porVolume(lidosSemEstoque.length, { medio: 20, alto: 150, critico: 100000 }),
      categoria: 'Estoque do sistema',
      titulo: 'Lidos na gôndola com estoque zerado no sistema',
      resumo: `${lidosSemEstoque.length} itens estavam na gôndola, mas o sistema diz que o estoque é zero: falta lançar entrada ou ajustar. Eles somem das próximas auditorias se não forem corrigidos.`,
      acao: 'Lançar as entradas que faltam ou ajustar o estoque desses itens.',
      evidencias: [{ rotulo: 'Itens', valor: lidosSemEstoque.length }, { rotulo: 'Colaboradores que leram', valor: new Set(lidosSemEstoque.map(i => i.usuario).filter(Boolean)).size }],
      itens: lidosSemEstoque.map(i => ({ codigo: i.codigo, produto: i.produto, setor: i.setor, local: i.local, estoque: i.estoque, usuario: i.usuario }))
    })
  }

  return pontos.sort((a, b) => b.nivel - a.nivel || (b.evidencias[0]?.valor || 0) - (a.evidencias[0]?.valor || 0))
}

export const contarPorNivel = pontos => Object.fromEntries(NIVEIS.map(n => [n.nivel, pontos.filter(p => p.nivel === n.nivel).length]))

// ---------- Histórico ----------
// Para as auditorias anteriores do mesmo tipo (com os itens carregados): % pendente e os sinais de
// leitura por nível, e quem foi sinalizado em cada uma. Calculado uma vez por auditoria (cache).
const cacheHistorico = new Map()
export const resumoDeAtencao = (auditoria) => {
  const chave = `${auditoria.id}|${auditoria.dados?.length || 0}`
  if (cacheHistorico.has(chave)) return cacheHistorico.get(chave)
  const { sinais } = analisarSinaisAuditoria(auditoria.dados, auditoria.data, { tipoAuditoria: auditoria.tipo, historico: [] })
  const niveis = sinais.map(nivelDoSinal)
  const r = {
    id: auditoria.id,
    data: dia(auditoria.data),
    pendente: metricasAuditoria(auditoria).percentualPendente,
    porNivel: Object.fromEntries(NIVEIS.map(n => [n.nivel, niveis.filter(x => x === n.nivel).length])),
    usuarios: [...new Set(sinais.map(s => s.usuario).filter(Boolean))],
    tipos: sinais.map(s => s.titulo)
  }
  cacheHistorico.set(chave, r)
  return r
}
// auditorias: todas as válidas. Devolve as `quantas` mais recentes do tipo, até a atual (inclusive).
export const historicoDeAtencao = (auditorias, atual, { quantas = 12 } = {}) => (auditorias || [])
  .filter(a => a?.tipo === atual?.tipo && Array.isArray(a.dados) && a.dados.length && dia(a.data) <= dia(atual?.data))
  .sort((a, b) => dia(a.data).localeCompare(dia(b.data)) || (a.id || 0) - (b.id || 0))
  .slice(-quantas)
  .map(resumoDeAtencao)

// Quem aparece sinalizado em várias auditorias (sem contar a atual).
export const recorrenciaDeUsuarios = (historico, atualId) => {
  const anteriores = historico.filter(h => h.id !== atualId)
  const mapa = new Map()
  for (const h of anteriores) {
    for (const u of h.usuarios) {
      const k = chaveUsuario(u)
      const r = mapa.get(k) || { usuario: u, vezes: 0, de: anteriores.length, ultima: '' }
      r.vezes++
      if (h.data > r.ultima) r.ultima = h.data
      mapa.set(k, r)
    }
  }
  return mapa
}

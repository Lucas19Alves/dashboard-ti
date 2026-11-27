// Glossário do painel: o que cada indicador quer dizer, numa frase simples, e o que fazer.
// Uma fonte só para cartões, relatórios e listas: o mesmo termo é explicado do mesmo jeito em
// todo lugar, para quem não conhece o painel nem o RUB.
//
// { titulo, oQueE, oQueFazer }  — oQueE cabe num cartão (uma frase curta, sem siglas).
export const GLOSSARIO = {
  // ---------- Estoque ----------
  naoAchados: {
    titulo: 'Não achados',
    oQueE: 'O sistema diz que a loja tem, mas o produto não está na área de venda.',
    oQueFazer: 'Procurar no depósito e abastecer; se não existir, ajustar o estoque.'
  },
  reincidencias: {
    titulo: 'Reincidências',
    oQueE: 'Têm estoque no sistema, mas não são encontrados na gôndola em auditorias seguidas.',
    oQueFazer: 'Procurar no depósito; se não achar, ajustar o estoque.'
  },
  faltaGondola: {
    titulo: 'Falta na gôndola',
    oQueE: 'Têm estoque guardado no depósito, mas nada exposto para venda.',
    oQueFazer: 'Abastecer a gôndola, começando pelos que mais vendem.'
  },
  saldoErrado: {
    titulo: 'Saldo errado',
    oQueE: 'O estoque do sistema não bate com o que existe de verdade na loja.',
    oQueFazer: 'Conferir a quantidade real e corrigir no sistema.'
  },
  zerados: {
    titulo: 'Zerados na gôndola',
    oQueE: 'Estão na gôndola e vendendo, mas o sistema diz que o estoque é zero.',
    oQueFazer: 'Lançar a entrada que faltou ou ajustar; senão o item some da reposição e das próximas auditorias.'
  },
  negativo: {
    titulo: 'Estoque negativo',
    oQueE: 'O sistema mostra estoque abaixo de zero: vendeu mais do que entrou no sistema.',
    oQueFazer: 'Contar o que existe e ajustar; verificar se falta lançar uma nota de entrada.'
  },
  parados: {
    titulo: 'Parados',
    oQueE: 'Têm estoque, mas não vendem há muitos dias.',
    oQueFazer: 'Conferir se estão expostos, com preço e dentro da validade; avaliar uma ação de venda.'
  },
  semLocal: {
    titulo: 'Sem local',
    oQueE: 'Ficam fora das auditorias porque não têm local no sistema ou nunca foram lidos.',
    oQueFazer: 'Vincular cada item ao local onde ele fica na loja.'
  },
  naoVinculados: {
    titulo: 'Não vinculados',
    oQueE: 'Produtos sem local cadastrado no sistema: nenhuma auditoria passa por eles.',
    oQueFazer: 'Vincular ao local certo no RUB; o painel sugere o local pelo histórico.'
  },
  nuncaLidos: {
    titulo: 'Nunca lidos',
    oQueE: 'Têm estoque e local, mas nunca apareceram em nenhuma auditoria.',
    oQueFazer: 'Achar o item na loja e conferir se o local cadastrado está certo.'
  },
  foraDaVenda: {
    titulo: 'Fora da venda',
    oQueE: 'Estoque guardado em locais que não vendem: trânsito, troca, reserva, recall.',
    oQueFazer: 'Dar destino: receber o que está em trânsito, devolver a troca, liberar a reserva.'
  },
  transito: {
    titulo: 'Em trânsito',
    oQueE: 'Mercadoria que deu entrada na loja, mas ainda não foi liberada para a área de venda.',
    oQueFazer: 'Conferir o recebimento e liberar para a loja.'
  },
  perdas: {
    titulo: 'Perdas',
    oQueE: 'Valor das baixas registradas no RUB: avaria, vencimento, furto, consumo interno.',
    oQueFazer: 'Olhar os motivos que mais pesam e agir na causa.'
  },
  // ---------- Validades ----------
  vencidos: {
    titulo: 'Vencidos',
    oQueE: 'Já passaram da data de validade e não podem ficar à venda.',
    oQueFazer: 'Retirar hoje e registrar a perda.'
  },
  vencemHoje: {
    titulo: 'Vencem hoje',
    oQueE: 'Último dia de validade.',
    oQueFazer: 'Rebaixar o preço e expor na frente.'
  },
  vencemAte3: {
    titulo: 'Vencem em até 3 dias',
    oQueE: 'Ainda dá tempo de vender antes de vencer.',
    oQueFazer: 'Planejar a rebaixa e deixar na frente da gôndola.'
  },
  // ---------- Previsões ----------
  vaiFaltar: {
    titulo: 'Vão faltar',
    oQueE: 'Vendem todo dia e o estoque acaba em até 3 dias, pelo ritmo de venda.',
    oQueFazer: 'Confirmar se há pedido ou transferência a caminho.'
  },
  venceAntes: {
    titulo: 'Vão vencer antes de vender',
    oQueE: 'Vendem, mas no ritmo atual não acabam até a data de validade.',
    oQueFazer: 'Rebaixar ou expor na frente agora, enquanto há tempo.'
  },
  saiuSemVenda: {
    titulo: 'Saíram sem venda',
    oQueE: 'O estoque caiu sem venda e sem compra: perda, troca, ajuste ou furto que não aparece nas baixas.',
    oQueFazer: 'Conferir os itens que mais se repetem.'
  },
  // ---------- Auditorias ----------
  percentualPendente: {
    titulo: '% pendente',
    oQueE: 'Parte dos itens da auditoria que não foi encontrada: quanto menor, melhor.',
    oQueFazer: 'Ficar dentro da meta: procurar e repor os pendentes.'
  },
  presenca: {
    titulo: 'Presença',
    oQueE: 'Confere se cada produto com estoque está exposto no seu local.',
    oQueFazer: ''
  },
  ruptura: {
    titulo: 'Ruptura',
    oQueE: 'Continuação da Presença: confere de novo os que ficaram pendentes.',
    oQueFazer: ''
  },
  etiqueta: {
    titulo: 'Etiqueta',
    oQueE: 'Confere se a etiqueta de preço da gôndola está certa e atualizada.',
    oQueFazer: ''
  }
}

// Frase do cartão: o que é + o que fazer.
export const explicar = (chave) => {
  const g = GLOSSARIO[chave]
  return g ? [g.oQueE, g.oQueFazer].filter(Boolean).join(' ') : ''
}
export const oQueE = chave => GLOSSARIO[chave]?.oQueE || ''

// Conversa entre o coletor (public/rub/coletor.js, roda dentro da página do RUB) e o painel.
// O painel decide o que buscar; o coletor só busca no RUB e entrega por postMessage.
//
//   coletor → painel   rub:ola        "estou aqui" (repetido até o painel responder)
//   painel  → coletor  rub:pronto     versão do protocolo e configuração (dias, intervalo)
//   coletor → painel   rub:resumo     lista de auditorias, quadros do Dashboard, loja e versão do RUB
//   painel  → coletor  rub:pedido     o que buscar neste ciclo (planilhas e listas)
//   coletor → painel   rub:buscando   começou a buscar um item do pedido
//   coletor → painel   rub:arquivo    uma planilha (.xlsx) em bytes
//   coletor → painel   rub:dados      uma lista em JSON
//   coletor → painel   rub:falha      um item do pedido que não deu para buscar (motivo: acesso | erro)
//   coletor → painel   rub:fim        terminou o pedido
//   painel  → coletor  rub:progresso  andamento e a lista de etapas com o status de cada uma
//   painel  → coletor  rub:concluido  resumo do ciclo (mostrado no quadro do coletor)
//   painel  → coletor  rub:erro       coleta recusada (outra loja, versão do protocolo...)

// Igual ao PROTOCOLO de public/rub/coletor.js: sobe sempre que o coletor passa a entender pedidos novos.
export const VERSAO_PROTOCOLO = 8
export const CAMINHO_COLETOR = '/rub/coletor.js'
export const NOME_JANELA_PAINEL = 'painel-rub'
export const PARAMETRO_RECEBER = 'rub'
// Avisa as outras abas do painel (mesmo computador) que o RUB atualizou os dados.
export const CANAL_PAINEL = 'painel-dados'

export const MSG = {
  OLA: 'rub:ola',
  PRONTO: 'rub:pronto',
  RESUMO: 'rub:resumo',
  PEDIDO: 'rub:pedido',
  BUSCANDO: 'rub:buscando',
  ARQUIVO: 'rub:arquivo',
  DADOS: 'rub:dados',
  FALHA: 'rub:falha',
  FIM: 'rub:fim',
  PROGRESSO: 'rub:progresso',
  CONCLUIDO: 'rub:concluido',
  ERRO: 'rub:erro'
}

// Configuração mandada ao coletor no rub:pronto.
export const CONFIG_COLETA = {
  diasAuditorias: 14, // auditorias iniciadas nos últimos N dias entram no resumo
  intervaloMinutos: 30, // ciclo da atualização contínua
  diasMovimentacoes: 30,
  diasTarefas: 7,
  diasTarefasAlteradas: 3 // tarefas de validade alteradas (quem encerrou), todo ciclo
}

// Endereços aceitos como RUB: o nome da loja (l0<número>-rub01) ou um IP da rede interna.
const PADRAO_ORIGEM_RUB = /^http:\/\/(l0\d{3,5}-rub\d{2}(\.[a-z0-9.-]+)?|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d+)?$/i
export const origemRubValida = origem => PADRAO_ORIGEM_RUB.test(String(origem || ''))

// "101 - Loja Exemplo (Centro) - SP" → "101"
export const numeroDaLoja = nome => (String(nome || '').match(/^\s*(\d{1,5})\b/) || [])[1] || null

// Endereço do RUB pelo número da loja: l0 + número + -rub01 (loja 101 → l0101-rub01).
export const enderecoRub = numero => {
  const n = String(numero || '').trim()
  return /^\d{1,5}$/.test(n) ? `http://l0${n}-rub01/vue/` : null
}

// Favorito ("Atualizar painel"): abre o painel já no clique (o navegador só deixa abrir janela
// logo após um clique) e carrega o coletor deste mesmo endereço do painel.
export const montarFavorito = (origemPainel) => {
  const origem = String(origemPainel || '').replace(/\/+$/, '')
  if (!/^https?:\/\/[^\s'"\\]+$/.test(origem)) throw new Error('Endereço do painel inválido para o botão de atalho.')
  const codigo = `(()=>{var p='${origem}';var w=window.open(p+'/?${PARAMETRO_RECEBER}=1','${NOME_JANELA_PAINEL}');window.__painelRUB=w;var s=document.createElement('script');s.src=p+'${CAMINHO_COLETOR}?v='+Date.now();s.setAttribute('data-painel',p);document.body.appendChild(s)})()`
  return `javascript:${codigo}`
}

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import UiButton from '../ui/UiButton.vue'
import UiModal from '../ui/UiModal.vue'
import { tutorial } from '../../composables/useTutorial'

// Tutorial página por página: o que cada tela faz e como usar, em passos curtos.
const PASSOS = [
  {
    titulo: 'Bem-vindo ao Dashboard Loja',
    icone: 'fas fa-store',
    resumo: 'O sistema transforma os dados do RUB (auditorias, validades, estoque e itens sem local) em listas, gráficos, relatórios e imagens para o time.',
    itens: [
      ['Menu de cima', 'Início, Auditorias, Análise, Vencimentos e Estoque. No celular, abra pelo botão de três linhas.'],
      ['Cada coisa num lugar', 'Cada número aparece na tela do assunto dele (validades em Vencimentos, estoque em Estoque, tendências na Análise). Toda tela tem até 4 cartões; clique num cartão para ver os itens.'],
      ['Atualização pelo RUB', 'O jeito do dia a dia: abra o RUB, entre e clique em "Atualizar painel" na barra de favoritos. O painel se preenche sozinho (próximo passo do tutorial).'],
      ['Dados no navegador', 'Tudo fica salvo neste navegador, neste computador. Nada vai para a internet. Por isso, deixe o backup automático ligado (último passo do tutorial).'],
      ['Planilhas', 'Ainda dá para enviar planilhas à mão: exporte do RUB em .xlsx ou .csv e arraste para a tela certa. O sistema acha o cabeçalho sozinho.'],
      ['Este tutorial', 'Use Próximo e Anterior. No computador, os tópicos ficam numa lista à esquerda. "Abrir esta página" leva até a tela explicada.']
    ]
  },
  {
    titulo: 'Atualização pelo RUB',
    rota: '/',
    rotaTexto: 'Ver o passo a passo no Início',
    icone: 'fas fa-rotate',
    resumo: 'Um botão na barra de favoritos traz os dados do RUB para o painel. O RUB é a fonte verdadeira; o painel só lê, nada é alterado lá.',
    itens: [
      ['Uma vez por computador', 'Mostre a barra de favoritos (Ctrl + Shift + B) e arraste o botão de atalho "🔄 Atualizar painel" do Início (ou do primeiro acesso) até ela. O 🔄 vira o ícone dele na barra.'],
      ['Todo dia', 'Abra o RUB, entre com o seu usuário e clique em "Atualizar painel". O painel abre numa janela própria.'],
      ['Sozinho a cada 30 minutos', 'Deixe o RUB e o painel abertos: o painel se atualiza sozinho. As outras abas do painel acompanham.'],
      ['Andamento', 'Um quadro no canto da tela mostra cada parte: Auditorias, Estoque, Validades, Não vinculados... com pendente, buscando ou concluído.'],
      ['O que vem', 'Auditorias dos últimos 14 dias, estoque, validades em risco (vencidas e a vencer), não vinculados, falta na gôndola, estoque negativo, sem venda, perdas, tarefas de validade e coletores.'],
      ['Avisos', 'Se o seu usuário do RUB não tem acesso a alguma tela, ou algo falhou, aparece um aviso no Início dizendo o que faltou.'],
      ['Mesmo resultado do RUB', 'O % pendente das auditorias encerradas é igual ao índice do RUB: o painel conta o produto em cada local, como o RUB.']
    ]
  },
  {
    titulo: 'Início',
    rota: '/',
    icone: 'fas fa-home',
    resumo: 'O dia: o que fazer agora, a agenda da semana e a evolução das auditorias. Os números de cada assunto ficam na tela dele.',
    itens: [
      ['Atualizar com o RUB', 'Uma linha com a hora da última atualização e o botão Abrir o RUB. "Como atualizar" abre o passo a passo e o resultado de cada parte.'],
      ['Avisos do RUB', 'O que não veio na última atualização e por quê (ex.: sem acesso a uma tela). Dispense o aviso ou resolva e ele some.'],
      ['O que fazer agora', 'A lista do dia, do mais urgente para o menos: vencidos a retirar, auditorias fora da meta, auditoria do dia, o que vai vencer antes de vender, o que vai faltar, estoque e backup. Clique para ir direto.'],
      ['Resumo da semana', 'Em Mais: relatório desta semana contra a anterior (auditorias, perdas, validades, estoque), as previsões com o acerto e a previsão da próxima Presença.'],
      ['Cartões do dia', 'Última auditoria, validades, não vinculados e reincidências, cada um com o número principal. "Salvar imagem" gera a mesma imagem quadrada da tela de cada um, pronta para o WhatsApp (a da auditoria abre o relatório e baixa sozinha).'],
      ['Agenda da semana', 'Mostra os tipos de auditoria de cada dia e a situação: na meta, fora da meta, em andamento, cancelada ou não criada. Clique para abrir ou criar.'],
      ['Evolução do % pendente', 'As últimas auditorias de cada tipo comparadas com a meta.'],
      ['Onde foi o resto', 'Validades estão em Vencimentos, problemas de estoque em Estoque, as últimas auditorias em Auditorias e o backup em Configurações (engrenagem).']
    ]
  },
  {
    titulo: 'Auditorias: criar e acompanhar',
    rota: '/auditorias',
    icone: 'fas fa-clipboard-check',
    resumo: 'Onde ficam as auditorias de Etiqueta, Presença e Ruptura. Com a atualização pelo RUB elas são criadas e atualizadas sozinhas; também dá para criar com uma planilha.',
    itens: [
      ['Do RUB', 'Auditorias trazidas pelo RUB têm o selo "do RUB", o SKU do RUB e o mesmo % pendente do índice do RUB.'],
      ['Calendário semanal', 'Escolha o dia (setas mudam a semana) e clique em Criar no tipo desejado, ou arraste a planilha.'],
      ['SKU total', 'Informe quantos itens deveriam ser auditados. É a base do % pendente. Pode ser corrigido depois no detalhe.'],
      ['Conferência da planilha', 'Antes de salvar, o sistema mostra o que encontrou e o que vale conferir. Confirme para salvar.'],
      ['Cartões', 'Total, Ativas, Fechadas e Canceladas (o total é a soma das três). Médias e metas ficam na Análise.'],
      ['Em andamento', 'Cada auditoria aberta mostra o % pendente com a barra da meta, quantos itens faltam e, se veio do RUB, a hora da atualização e quantos locais já encerraram. Clique no cartão para abrir; ações no ⋯.'],
      ['Fechar', 'Quando a contagem terminar, feche a auditoria. Ela vai para o histórico.'],
      ['Histórico', 'Uma aba só com todas as auditorias, por mês. Filtre por tipo, situação (inclusive canceladas) ou meta.'],
      ['Ruptura', 'Continua a Presença da mesma semana: o local e o % por setor vêm da Presença.'],
      ['Cancelar', 'No menu ⋯ da auditoria: escolha o motivo (Problema sistêmico, Alinhado com liderança ou Falta de equipe). Ela fica no histórico, mas sai da meta, das médias e das análises. "Desfazer cancelamento" volta a contar.'],
    ]
  },
  {
    titulo: 'Detalhe da auditoria',
    rota: '/auditorias',
    rotaTexto: 'Abra uma auditoria na lista',
    icone: 'fas fa-magnifying-glass-chart',
    resumo: 'Clique numa auditoria para ver tudo sobre ela. As abas ficam no topo e o endereço guarda a aba aberta.',
    itens: [
      ['Visão geral', '% pendente, lidos, pendentes, com problema, caminho até a meta e comparação com a auditoria anterior.'],
      ['Mapa da loja', 'A planta da loja colorida por % pendente ou por leituras. Clique numa área para ver quem leu e os itens.'],
      ['Usuários', 'Pódio, leituras por hora, ritmo de cada pessoa e quem leu cada setor. Clique num nome para abrir a ficha.'],
      ['Plano e escala', 'Ações geradas dos pendentes (a fazer, em andamento, resolvida) e escala sugerida por setor.'],
      ['Dados', 'Parcial por setor e por local e, embaixo, a lista completa dos itens com busca, filtros, CSV e impressão.'],
      ['Relatório', 'Gera o PDF da auditoria ou salva uma imagem quadrada para o WhatsApp.']
    ]
  },
  {
    titulo: 'Mapa da loja',
    rota: '/auditorias',
    rotaTexto: 'Abra uma auditoria e a aba Mapa',
    icone: 'fas fa-map-location-dot',
    resumo: 'O mapa é montado pelos locais da planilha (ex.: G05A é corredor 05, face A).',
    itens: [
      ['Cores', 'Escolha colorir por % pendente, por leituras ou pelas leituras de um usuário.'],
      ['Editar layout', 'Arraste, redimensione, gire e renomeie as áreas. Aumente ou diminua o mapa em cada borda.'],
      ['Locais fora do padrão', 'Aparecem numa lista abaixo do mapa. No modo edição, clique para colocar no mapa.'],
      ['Vale para tudo', 'O layout fica salvo e é usado em todas as auditorias, na Análise e nos Vencimentos.']
    ]
  },
  {
    titulo: 'Análise de auditorias',
    rota: '/auditorias/analise',
    icone: 'fas fa-chart-line',
    resumo: 'Visão de várias auditorias juntas para ver tendências e reincidências.',
    itens: [
      ['Filtros', 'Período (30 dias a 12 meses ou datas), tipo, status e meta. Ficam lembrados neste navegador.'],
      ['Visão geral', 'Quatro indicadores comparados com o período anterior (o de Auditorias mostra também as canceladas, com o motivo), destaques automáticos e gráfico mensal.'],
      ['Setores e Usuários', 'Quantas vezes cada setor passou da meta e o ranking de leituras por pessoa.'],
      ['Mapa, Reincidência e Ruptura em valor', 'Onde os pendentes se repetem e quanto a ruptura custa.'],
      ['Auditorias', 'Lista com busca, CSV e comparação de duas auditorias lado a lado.'],
      ['Relatório PDF', 'Resumo do período, setores, usuários e auditorias em folhas A4 numeradas.']
    ]
  },
  {
    titulo: 'Ficha do colaborador',
    icone: 'fas fa-id-badge',
    resumo: 'Tudo sobre uma pessoa ao longo das auditorias, pronta para usar no feedback.',
    itens: [
      ['Como abrir', 'Clique no nome de um usuário na aba Usuários da auditoria ou da Análise e escolha "Ficha do colaborador".'],
      ['O que mostra', 'Leituras, ritmo, problemas, evolução e as auditorias em que a pessoa participou.'],
      ['Imprimir', 'O botão Relatório gera a ficha em PDF.']
    ]
  },
  {
    titulo: 'Vencimentos',
    rota: '/vencimentos',
    icone: 'fas fa-calendar-alt',
    resumo: 'Controle das validades a partir da planilha do sistema.',
    itens: [
      ['Quantidade da validade', 'Com a atualização pelo RUB, cada linha mostra só a quantidade daquela validade (o lote), não o estoque inteiro do produto. O estoque inteiro aparece na coluna oculta "Estoque do produto".'],
      ['Cartões', 'Vencidos (validade hoje inclusa, como no RUB), em até 3 dias e tarefas de validade abertas. Clique para ver os itens. Quantos itens são monitorados aparece no subtítulo. As validades vêm do RUB do jeito que a loja tira o relatório (vencidas e a vencer).'],
      ['Importar à mão', 'Clique em Nova importação e envie a planilha de validades. A nova substitui a anterior.'],
      ['Visão geral', 'Os cartões e os itens mais urgentes.'],
      ['Explorar', 'Filtre por setor, fornecedor, prazo ou busca. Exporte a lista filtrada em CSV.'],
      ['Análise', 'A tabela por setor e os fornecedores com mais itens críticos.'],
      ['Mapa e ruptura', 'Onde estão os itens perto de vencer e quais vencem no estoque enquanto faltam na gôndola.'],
      ['Perdas', 'As baixas por vencimento ficam em Estoque › Perdas, junto com as outras baixas.'],
      ['Compartilhar', 'Relatório em PDF, CSV da lista filtrada e imagem quadrada para o WhatsApp.']
    ]
  },
  {
    titulo: 'Estoque',
    rota: '/estoque',
    icone: 'fas fa-boxes-stacked',
    resumo: 'Problemas de estoque a partir da planilha de estoque total da loja, cruzada com as auditorias de Presença e Ruptura, as validades e os não vinculados.',
    itens: [
      ['Cartões', 'Quatro, por tipo de ação: Não achados (reincidências e falta na gôndola), Saldo errado (estoque zerado e negativo), Parados e Sem local (não vinculados e nunca lidos). O número é de produtos distintos; clique para ver a divisão e abrir cada lista.'],
      ['Importar estoque total', 'Ou envie à mão o relatório de produtos com estoque do sistema (Código, Nome, Estoque, Dias sem venda...). Ele passa a ser a base: só entram os itens dele, com o estoque e os dias sem venda dele. Importe de novo para atualizar.'],
      ['Visão geral', 'Os quatro cartões e os itens mais graves. "Ver por local, setor ou fornecedor" leva ao Onde agir.'],
      ['Estoque da loja', 'Todos os itens da planilha com local, situação na última auditoria, validade e problemas. Filtre por situação, setor e local e exporte em CSV. As subabas Insumos e Histórico ficam aqui.'],
      ['Histórico', 'Cada planilha importada vira uma foto do estoque. Veja se os parados e o valor parado sobem ou descem, a projeção para as próximas 4 semanas e quantos dias o estoque de cada item dura. Planilhas de dias anteriores também podem ser importadas.'],
      ['Problemas', 'Uma subaba para cada lista: reincidências, falta na gôndola, estoque zerado, estoque negativo, parados, nunca lidos e não vinculados.'],
      ['Reincidências', 'Com a atualização pelo RUB, são os mesmos itens da tela Reincidências do RUB: pendentes (não achados no local) em mais de 2 auditorias nos últimos 6 meses, então o número bate com o RUB. Sem o RUB, o painel conta os itens com estoque sem leitura há 14 dias ou mais. O diagnóstico diz se o item vende, se foi achado em outro local ou se o estoque provavelmente não existe.'],
      ['Estoque zerado', 'Itens lidos na gôndola com estoque zerado no sistema: falta lançar a entrada ou ajustar.'],
      ['Parados', 'Itens com estoque e 30+ dias sem venda, cruzados com as validades.'],
      ['Nunca lidos', 'Itens com estoque, comprados antes da última Presença, que nunca apareceram em nenhuma auditoria. Os que chegaram depois da última auditoria ficam de fora (ainda não houve como ler); os sem local estão em Não vinculados; os que já foram auditados e saíram da Presença entram nas Reincidências.'],
      ['Insumos', 'Itens do setor Outros (sacolas, pallets, tabloides...): não entram em nenhuma lista de problema; a aba serve para acompanhar o estoque e o consumo deles.'],
      ['Filtros das listas', 'Toda tabela do sistema tem a mesma barra: busca, filtros rápidos por coluna, atalhos, Filtros (condições por qualquer coluna), Exibição (ordem, agrupamento e colunas), Mais (CSV e impressão) e paginação.'],
      ['Botões', 'Cada tela tem uma ação principal em destaque; as outras ficam em "⋯ Mais" (Dados, Exportar; Limpar sempre por último). Todas também aparecem na busca rápida (Ctrl+K), em "Nesta tela".'],
      ['Onde agir', 'Os problemas somados por local, setor ou fornecedor. Clique num número para ver os itens. Lista de conferência imprime os itens de cada local, na ordem dos corredores, para conferir na loja.'],
      ['Perdas', 'Todas as baixas dos últimos 30 dias no RUB, por motivo (inclusive vencimento), e os produtos em locais fora da venda (troca, reserva, trânsito...).'],
      ['Dados sempre atuais', 'O mesmo produto chega por vários caminhos (estoque total, listas do RUB). O painel junta tudo e fica com o dado mais recente de cada campo; os dias sem venda são calculados pela última venda.'],
      ['Consultar item', 'A busca fica sempre visível acima das abas: digite o código ou o nome e abra a ficha do produto (Enter abre o primeiro). A ficha mostra onde ele está (sem local, em trânsito, só no depósito, na gôndola, não achado), o que está errado e o que fazer, quanto vende por dia e a linha do tempo com entradas, vendas, quedas, auditorias e validades.'],
    ]
  },
  {
    titulo: 'Previsões e alertas',
    rota: '/estoque',
    icone: 'fas fa-wand-magic-sparkles',
    resumo: 'O painel avisa o que está para acontecer, sempre dizendo em que se baseia. Tudo é calculado neste navegador; nenhum dado sai dele.',
    itens: [
      ['De onde vem', 'Das fotos diárias do estoque (cada atualização pelo RUB guarda uma), das auditorias, das validades e das baixas do RUB. Quanto mais dias de fotos, melhores as previsões.'],
      ['Parado no trânsito', 'Mercadoria recebida (entrou no local Trânsito do RUB) que ainda não foi liberada para a loja. O alerta mostra desde quando e destaca os que estão sem estoque na loja: são vendas perdidas até liberar.'],
      ['Vai faltar', 'Itens que vendem todo dia e cujo estoque acaba em até 3 dias. Confirme pedido ou transferência.'],
      ['Vence antes de vender', 'No ritmo atual de venda, parte do estoque vai vencer sem vender. Rebaixe ou exponha na frente agora.'],
      ['Saiu sem venda', 'O estoque caiu sem venda e sem compra: perda, troca, ajuste ou furto que não aparece nas baixas.'],
      ['Próxima Presença', 'Setores que, pela média e tendência das últimas Presenças, devem passar da meta. Reforce a equipe neles.'],
      ['Fora do normal', 'Setor com pendência muito acima do normal dele, ou perdas da semana bem acima das semanas anteriores.'],
      ['Acerto', 'Cada previsão é guardada e conferida depois. O alerta mostra quanto ela acertou até agora; com poucas conferidas, a confiança aparece como "poucos dados".'],
      ['Onde ver', 'Até 3 alertas no topo de Estoque, Vencimentos e Análise; clique para ver os itens. O Início traz as previsões em "O que fazer agora" e o "Resumo da semana" (em Mais) junta tudo num relatório.']
    ]
  },
  {
    titulo: 'Não vinculados (em Estoque)',
    rota: '/estoque?aba=nao-vinculados',
    icone: 'fas fa-link-slash',
    resumo: 'Itens que chegaram sem local no sistema ficam fora da auditoria. Aqui você vê onde cada um deve ficar.',
    itens: [
      ['Todo dia', 'A atualização pelo RUB traz a lista sozinha (ou envie a planilha do dia). Quem sumiu da lista sai sozinho (conta como vinculado).'],
      ['Local sugerido', 'Vem do histórico das auditorias: onde o item foi lido, onde já esteve vinculado ou onde ficam os itens da mesma classe.'],
      ['Itens', 'Lista do mais importante (vende toda semana) ao menos importante, com estoque e dias sem venda. Clique no nome para ver o item nas auditorias.'],
      ['Por local sugerido', 'Os itens agrupados por local, para conferir um local de cada vez.'],
      ['Vínculos suspeitos', 'Itens com local que foram lidos em outro local em duas ou mais auditorias.'],
      ['Vincular', 'O vínculo é feito no sistema da loja. Depois, use Recalcular se importar auditorias novas.'],
      ['Compartilhar', 'Relatório em PDF, CSV e imagem quadrada para o WhatsApp.']
    ]
  },
  {
    titulo: 'RUB',
    rota: '/rub',
    icone: 'fas fa-server',
    resumo: 'O que vem do RUB e não pertence a uma tela de assunto: coletores, Papa-Fila e a conferência das auditorias com o RUB.',
    itens: [
      ['Coletores', 'Cada coletor do RUB: logado (e por quem), offline ou bloqueado. Bom para ver, antes da auditoria, quantos estão prontos.'],
      ['Papa-Fila', 'Cestas montadas na fila do caixa: o colaborador passa os produtos do carrinho com o coletor e o caixa lê o cartão da cesta. Mostra as finalizadas e o valor adiantado, o % de canceladas, horários e dias de pico e quem atendeu. Tem o próprio período: hoje, 7 dias, 30 dias, tudo ou datas escolhidas; sem cestas nele, abre o último período de uso.'],
      ['Divergências', 'Cada dia de auditoria com o % do RUB e o do painel. "Em andamento" quando o RUB ainda não encerrou; "Diferente" mostra o motivo.']
    ]
  },
  {
    titulo: 'Relatórios, imagens e CSV',
    icone: 'fas fa-file-pdf',
    resumo: 'Todas as telas usam o mesmo jeito de gerar relatório.',
    itens: [
      ['Relatório', 'Abre uma janela para escolher as seções, as colunas, a orientação da folha, observações e campos de assinatura. Depois, "Gerar PDF" e "Salvar como PDF" na impressão.'],
      ['Escolhas lembradas', 'O sistema lembra o que você marcou em cada relatório.'],
      ['Salvar imagem', 'Gera uma imagem quadrada em alta resolução, boa para mandar no grupo.'],
      ['CSV', 'Baixa a lista para abrir no Excel.']
    ]
  },
  {
    titulo: 'Busca rápida e atalhos',
    icone: 'fas fa-magnifying-glass',
    resumo: 'Encontre qualquer coisa sem navegar pelos menus.',
    itens: [
      ['Abrir', 'Ctrl + K (⌘ + K no Mac), a tecla / fora de campos de texto, ou a lupa no menu.'],
      ['O que encontra', 'Páginas, ações (nova auditoria do dia, exportar backup, tema), auditorias por tipo ou data e produtos com validade.'],
      ['Esc', 'Fecha qualquer janela aberta.']
    ]
  },
  {
    titulo: 'Configurações',
    icone: 'fas fa-gear',
    acao: 'configuracoes',
    resumo: 'O botão de engrenagem no menu ajusta o sistema para a sua loja.',
    itens: [
      ['Aparência', 'Tema claro ou escuro e tamanho do texto.'],
      ['Auditoria', 'Número da loja (usado pelo RUB), horário de início e fim das auditorias e a meta de % pendente.'],
      ['Relatórios', 'Orientação padrão da folha, nome da empresa e da unidade no cabeçalho e campos de assinatura.'],
      ['Backup e dados', 'Backup automático numa pasta (ex.: OneDrive), exportar, importar, último backup, espaço usado e proteção do armazenamento.']
    ]
  },
  {
    titulo: 'Backup e segurança',
    acao: 'configuracoes',
    abaConfiguracoes: 'dados',
    rotaTexto: 'Abrir Configurações › Backup e dados',
    icone: 'fas fa-shield-halved',
    resumo: 'Como os dados ficam só neste navegador, o backup é o que protege o histórico.',
    itens: [
      ['Backup automático', 'Configurado no primeiro acesso ou em Configurações › Backup e dados: escolha uma pasta do OneDrive ou da rede e permita editar os arquivos. O painel grava dashboard-loja-backup.json.gz sozinho. Ao reabrir o navegador, clique em "Permitir acesso" se ele pedir.'],
      ['Exportar backup', 'Em Configurações › Backup e dados ou na busca rápida. Gera um arquivo .json.gz com tudo.'],
      ['Importar backup', 'Recupera tudo em outro computador ou depois de limpar o navegador. Substitui os dados atuais.'],
      ['Lembrete', 'O sistema avisa quando há mudanças sem backup ou quando faz 7 dias sem backup.'],
      ['Instalar app', 'Quando o navegador permitir, o botão "Instalar app" abre o sistema em janela própria e funciona sem internet.'],
      ['Documentação', 'Detalhes técnicos de cada função em Sobre → Documentação.']
    ]
  }
]

const router = useRouter()
const atual = ref(0)
const passo = computed(() => PASSOS[atual.value])
const fechar = () => { tutorial.aberto = false }
const ir = (i) => { atual.value = Math.max(0, Math.min(PASSOS.length - 1, i)) }
const abrirPagina = () => {
  if (passo.value.acao === 'configuracoes') {
    fechar()
    window.dispatchEvent(new CustomEvent('abrir-configuracoes', { detail: passo.value.abaConfiguracoes || 'aparencia' }))
    return
  }
  if (!passo.value.rota) return
  router.push(passo.value.rota)
  fechar()
}
</script>

<template>
  <UiModal v-if="tutorial.aberto" title="Tutorial" :subtitle="`Passo ${atual + 1} de ${PASSOS.length}`" width="max-w-4xl" @close="fechar">
    <div class="grid gap-5 md:grid-cols-[13.75rem_minmax(0,1fr)]">
      <nav class="hidden md:block" aria-label="Tópicos do tutorial">
        <ol class="space-y-0.5">
          <li v-for="(p, i) in PASSOS" :key="p.titulo">
            <button
              type="button"
              class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors"
              :class="i === atual ? 'bg-blue-50 font-semibold text-blue-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'"
              :aria-current="i === atual ? 'step' : undefined"
              @click="ir(i)"
            >
              <span class="w-5 shrink-0 text-right text-xs tabular-nums" :class="i < atual ? 'text-blue-600' : 'text-slate-400'">{{ i + 1 }}</span>
              <span class="truncate">{{ p.titulo }}</span>
            </button>
          </li>
        </ol>
      </nav>

      <article class="min-w-0" aria-live="polite">
        <div class="flex items-start gap-3">
          <span class="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white"><i :class="[passo.icone, 'text-lg']" aria-hidden="true"></i></span>
          <div class="min-w-0">
            <h3 class="text-xl font-semibold leading-tight text-slate-900">{{ passo.titulo }}</h3>
            <p class="mt-1 max-w-[70ch] text-sm leading-relaxed text-slate-600">{{ passo.resumo }}</p>
          </div>
        </div>
        <dl class="mt-5 divide-y divide-slate-100 border-y border-slate-100">
          <div v-for="[t, d] in passo.itens" :key="t" class="grid gap-1 py-3 sm:grid-cols-[10.625rem_minmax(0,1fr)] sm:gap-4">
            <dt class="text-sm font-semibold text-slate-900">{{ t }}</dt>
            <dd class="text-sm leading-relaxed text-slate-600">{{ d }}</dd>
          </div>
        </dl>
        <UiButton v-if="passo.rota || passo.acao" variant="secondary" size="sm" class="mt-4" @click="abrirPagina">
          <i :class="passo.icone" aria-hidden="true"></i>{{ passo.rotaTexto || 'Abrir esta página' }}
        </UiButton>
      </article>
    </div>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-3">
        <div class="flex gap-1" aria-hidden="true">
          <span v-for="(p, i) in PASSOS" :key="p.titulo" class="h-1.5 rounded-full transition-all" :class="i === atual ? 'w-5 bg-blue-700' : 'w-1.5 bg-slate-300'"></span>
        </div>
        <div class="flex gap-2">
          <UiButton variant="ghost" size="sm" :disabled="atual === 0" @click="ir(atual - 1)"><i class="fas fa-arrow-left" aria-hidden="true"></i>Anterior</UiButton>
          <UiButton v-if="atual < PASSOS.length - 1" size="sm" @click="ir(atual + 1)">Próximo<i class="fas fa-arrow-right" aria-hidden="true"></i></UiButton>
          <UiButton v-else size="sm" variant="success" @click="fechar"><i class="fas fa-check" aria-hidden="true"></i>Concluir</UiButton>
        </div>
      </div>
    </template>
  </UiModal>
</template>

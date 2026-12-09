# Documentação Técnica - Dashboard Loja

Este documento fornece uma visão detalhada da arquitetura, tecnologias e funcionalidades do projeto **Dashboard Loja**, um painel de controle desenvolvido para otimizar operações de varejo, com foco em auditorias de estoque e controle de validades.

---

## 🚀 1. Visão Geral

O Dashboard Loja é uma aplicação web (SPA) moderna que permite aos gestores de loja:
1. **Realizar Auditorias**: Processar as auditorias do RUB (sozinho, pelo botão "Atualizar painel", ou por planilha) para identificar rupturas, problemas de etiquetas e presença de produtos.
2. **Controlar Vencimentos**: Monitorar datas de validade de produtos para reduzir perdas.
3. **Análise de Dados**: Visualizar métricas de desempenho de auditorias por setor, usuário e fornecedor.
4. **Persistência Local**: Todos os dados são armazenados no navegador do usuário (IndexedDB), garantindo privacidade e funcionamento offline.

---

## 🛠️ 2. Stack Tecnológica

- **Frontend**: [Vue.js 3](https://vuejs.org/) (Composition API)
- **Gerenciamento de Estado**: [Pinia](https://pinia.vuejs.org/)
- **Roteamento**: [Vue Router 4](https://router.vuejs.org/)
- **Estilização**: [Tailwind CSS](https://tailwindcss.com/)
- **Banco de Dados Local**: [Dexie.js](https://dexie.org/) (Wrapper para IndexedDB)
- **Processamento de Planilhas**: [read-excel-file](https://gitlab.com/catamphetamine/read-excel-file) em Web Worker
- **Imagens de relatório**: [html-to-image](https://github.com/bubkoo/html-to-image)
- **Ícones**: [Font Awesome](https://fontawesome.com/)

---

## 📂 3. Estrutura do Projeto

### Arquitetura de Pastas
Cada assunto tem a sua pasta, em componentes e em funções. Regra: tela em `pages/`, pedaço de tela em
`components/<assunto>/`, estado compartilhado em `stores/` ou `composables/`, e conta sem estado (testável)
em `utils/<assunto>/`, com o teste ao lado (`*.test.js`).
```text
src/
├── main.js, App.vue      # entrada e casca do app
├── router/               # rotas (páginas carregadas sob demanda)
├── pages/                # uma por tela: Início, Auditorias, AuditoriaDetalhes, Análise, Vencimentos, Estoque...
├── components/
│   ├── app/              # menu, busca rápida, configurações, primeiro acesso, tutorial, avisos e relatórios
│   ├── auditoria/        # detalhe da auditoria: abas, mapa da loja, plano de ação, escala, relatório
│   ├── analise/          # blocos da Análise de auditorias (reincidência, ruptura em R$, colaboradores)
│   ├── vencimentos/      # imagem, mapa de ruptura e tarefas de validade
│   ├── estoque/          # abas do Estoque, ficha do item, não vinculados
│   ├── inteligencia/     # alertas e previsões de cada tela
│   ├── rub/              # atualização pelo RUB: botão, andamento, avisos, coletores, divergências
│   └── ui/               # peças genéricas: tabela, modal, abas, cartões, menus, gráficos
├── composables/          # estado e lógica reaproveitada entre telas (use*.js)
├── stores/               # Pinia: auditorias, vencimentos, estoque total, não vinculados, RUB
├── db/                   # IndexedDB (Dexie): esquema e planos de ação
├── rub/                  # integração com o RUB: protocolo, receptor, planejamento, importação
├── utils/
│   ├── auditoria/        # processamento das planilhas, métricas, ruptura × presença, mapa, plano de ação
│   ├── colaboradores/    # perfil, ficha, trajeto e nomes dos colaboradores
│   ├── estoque/          # estoque total, problemas, histórico (fotos), não vinculados, validades × ruptura
│   ├── inteligencia/     # previsões, diagnóstico, linha do tempo e resumo da semana
│   ├── backup/           # exportar/importar, formato compactado, pasta automática, lembrete
│   └── *.js              # comuns: datas, busca, CSV, planilha, impressão, filtros de tabela, markdown
├── workers/              # leitura de planilha e backup fora da tela (não travam o app)
├── styles/               # tema escuro gerado (scripts/gerar-tema-escuro.mjs)
└── dev/                  # dados fictícios de demonstração (?demo)
```
- **Qualidade**: `npm run lint` (ESLint: variáveis indefinidas, imports e código sem uso), `npm test` (Vitest) e `npm run build`.

---

## 🧭 3.1 Organização das telas

Regras que valem para o sistema todo (revisão de 27/11/2026):
1. **Cada número aparece num lugar só**: na tela que cuida do assunto. As outras só levam até lá.
2. **No máximo 4 cartões por tela, numa fileira.** Números menores entram na descrição do cartão ou no detalhe que abre ao clicar.
3. **Nada separado por origem**: o que vem do RUB aparece junto com o resto, no lugar do assunto; a origem fica num selo ("do RUB") ou na explicação.
4. **A visão geral mostra o que precisa de ação**; as listas completas ficam nas abas.

| Tela | O que mostra | Cartões |
|---|---|---|
| Início | Avisos do RUB (só quando há), uma linha de atualização pelo RUB, **O que fazer agora**, agenda da semana, evolução do % pendente | nenhum |
| Auditorias | Calendário com as em andamento, **Histórico** (todos os tipos, filtro por tipo/situação/meta) | Total, Ativas, Fechadas, Canceladas |
| Detalhe da auditoria | Visão geral, Mapa, Usuários, Plano e escala, **Dados** (parcial por setor e por local + listas de itens) | os da auditoria |
| Análise | Tendências, setores, usuários, mapa, reincidência, ruptura em valor, auditorias | Auditorias (com as canceladas), Taxa na meta, % pendente médio, Itens auditados |
| Vencimentos | Visão geral (cartões e itens mais urgentes), Explorar, Análise (por setor e fornecedores), Mapa e ruptura | Vencidos (validade hoje inclusa, como no RUB), Até 3 dias, Tarefas de validade abertas |
| Estoque | Visão geral (cartões e mais graves), Estoque da loja, Problemas (uma subaba por lista, inclusive falta na gôndola e estoque negativo), Onde agir, **Perdas**; a busca **Consultar item** fica sempre visível acima das abas | Não achados, Saldo errado, Parados, Sem local (produtos distintos) |
| RUB | **Coletores**, **Papa-Fila** e **Divergências** com o RUB (o que vem do RUB e não é de uma tela de assunto) | — |
| Configurações | Aparência, Auditorias (loja, horário, meta), Relatórios, **Backup e dados** (automático, exportar, importar, espaço) | — |

## 🧠 4. Lógica de Negócio e Módulos

### 4.1 Sistema de Auditorias (`utils/auditoria/processamentoAuditoria.js`, `stores/auditoriasStore.js`)
O sistema processa as planilhas de auditoria do **RUB**, o sistema da loja: trazidas sozinhas pela atualização do RUB (seção 4.14) ou enviadas à mão. A leitura e a análise das planilhas ficam em `utils/auditoria/processamentoAuditoria.js` (funções puras, testadas em `processamentoAuditoria.test.js`); o store só guarda o resultado, persiste e mostra os avisos.

#### Algoritmos de Detecção e Processamento:
- **Detecção Automática de Tipo**: O sistema analisa as primeiras 100 linhas da planilha. Se encontrar termos como "atualizado/desatualizado", classifica como **Etiqueta**. Se encontrar "com/sem presença" em massa, classifica como **Presença**. Se detectar "sem presença + com estoque", prioriza **Ruptura**.
- **Correção de Cabeçalho Agrupado**: Possui um algoritmo robusto para identificar a linha correta do cabeçalho caso a planilha venha com linhas de título ou agrupamentos no topo.
- **Ruptura como continuação da Presença** (`utils/auditoria/rupturaPresenca.js`): a planilha de ruptura traz só os itens que ficaram pendentes e vem sem local. O % por setor parte do resultado final da Presença anterior (mesma semana) e desconta a evolução: pendentes lidos ou fora da lista deixam de ser pendentes; itens que voltaram a faltar ou novos entram como pendentes. O local de cada item vem da Presença. O % geral (sobre o SKU) não muda. Rupturas antigas são recalculadas ao abrir o sistema e quando a Presença base é importada ou atualizada.
- **Contagem igual à do RUB** (regra versão 2, `VERSAO_CONTAGEM`): o RUB tem uma auditoria por local e soma os pendentes de cada uma. O painel conta do mesmo jeito: **um registro por produto em cada local** (`deduplicarPorCodigoELocal` em `utils/auditoria/deduplicar.js`). O mesmo produto pendente em dois locais conta 2; só se junta linha repetida do mesmo produto no mesmo local, com regra fixa (prefere o registro que não é *lido não pertence* e, depois, o pendente), sem depender da ordem da planilha. O número de **produtos distintos pendentes** fica à parte em `analise.produtosPendentes`. Conferido em 26/11/2026 com as planilhas reais: Presença, Ruptura e Etiqueta encerradas dão exatamente o índice do RUB.
- **Etiqueta pela Situação**: se o item tinha estoque *na auditoria* vem da Situação ("Não lidos com estoque", "Lido sem estoque", "Atualizado"...), como na Presença. A coluna "Estoque atual" é o estoque de quando a planilha foi gerada e só vale quando a Situação não diz nada (`estoqueEtiquetaPelaSituacao`). Etiquetas salvas com a regra antiga são recontadas sozinhas ao abrir o painel (`recontarEtiquetasAgora` no store).
- **Ruptura**: para linhas repetidas, prioriza o item auditado no dia da auditoria, evitando contagens anteriores.

#### Classificação de Itens:
- **Lido Corretamente**: Item com presença confirmada.
- **Pendente**: Item sem presença, mas que possui estoque no sistema.
- **Com Problema**: Itens "Lidos sem estoque" ou "Lido não pertence" (fora do local correto).

#### Cancelamento (`components/auditoria/ModalCancelarAuditoria.vue`, `cancelarAuditoria` no store):
- Uma auditoria pode ser marcada como **cancelada** pelo menu "⋯" da lista ou do detalhe. O motivo é obrigatório e só pode ser um destes: **Problema sistêmico**, **Alinhado com liderança** ou **Falta de equipe**.
- A cancelada fica no histórico (fechada, com faixa de aviso e o motivo) e **deixa de contar** em tudo: meta, médias, evolução, agenda, análises, ruptura (a presença cancelada não serve de base), estoque, não vinculados, escala e ficha do colaborador (`auditoriasValidas`).
- "Desfazer cancelamento" volta a contá-la. Se o RUB trouxer a mesma auditoria depois, ela continua cancelada.

### 4.2 Controle de Vencimentos (`vencimentosStore.js`)
Gerencia o ciclo de vida dos produtos na prateleira com base na data de validade.

- **Cálculo de Prazos** (`utils/estoque/prazoValidade.js`), igual ao quadro Validade do RUB:
  - `Vencidos`: validade hoje ou já passada (o dia da validade já conta como vencido); a Situação da linha no RUB, quando diz vencido, manda.
  - `Até 3 dias`: vence de amanhã a daqui 3 dias (o "Em risco" do RUB).
  - `Futuro`: vencimento controlado.
- **Extração de Quantidade**: Algoritmo especializado em limpar strings complexas de estoque (ex: "### 09:51:41 25,502 KG") para obter o valor numérico puro.
- **Datas da planilha**: chegam como meia-noite no horário universal; o dia é lido pelas partes UTC (lido no fuso de Brasília, voltaria um dia). Ao abrir o painel, os prazos são recalculados para o dia atual.
- **Quantidade de cada validade** (`utils/estoque/lotesValidade.js`): a planilha de validades traz o estoque inteiro do produto em cada linha. A atualização pelo RUB lê, para cada produto da lista, o detalhe de lotes (`prodValidade`: quantidade por data de validade) e cada linha passa a mostrar só a quantidade daquela validade (`_estoque`; o estoque inteiro fica em `_estoqueProduto`). O store guarda as linhas como vieram e entrega as telas já com o lote (`itens` é calculado).
- **Histórico das validades** (`utils/estoque/historicoValidades.js`, aba **Histórico** em Vencimentos, `components/vencimentos/AbaHistoricoValidades.vue`): cada dia em que as validades são atualizadas vira uma foto (`fotoDasValidades`: código, validade, quantidade do lote, estoque do produto, situação, setor, fornecedor). A foto do dia é refeita a cada importação e quando chegam os lotes do RUB; a última do dia vale. Juntando as fotos, cada lote (código + validade) vira um ciclo (`ciclosDosLotes`):
  - **ativo**: na lista e ainda na validade; **saiuAntes**: sumiu da lista antes de vencer; **venceu**: chegou à validade com quantidade (a `sobra` é a do dia, o valor vem do custo do produto); vencido que continua na lista depois da data = **retirada pendente**.
  - Sumiu com dias sem foto em volta da validade: **incerto** (não dá para saber se acabou antes ou venceu), fica fora das contas.
  - A quantidade de cada lote no RUB acompanha as vendas (conferido em 25 produtos: a soma dos lotes bate com o estoque do produto, diferença de no máximo 1). Sem os lotes do RUB, a quantidade é o estoque inteiro do produto (`estimado`): a sobra fica maior que a real.
  - A aba é organizada em cartões, cada um abre a sua lista (o mesmo padrão das outras telas): **Como os lotes terminaram** (saíram antes de vencer, venceram, saíram sem baixa, vencidos ainda na lista) e **O que olhar agora** (vão vencer em 30 dias, vencem de novo, saem fora da ordem, validades conferidas com quem conferiu e, quando houver, baixa sem validade cadastrada). Embaixo: perda por semana, vencidos por setor ou fornecedor, todos os lotes e, recolhidas, as fotos (que podem ser apagadas uma a uma). "Vencem de novo" = 2 ou mais lotes vencidos; "fora da ordem" (`foraDaOrdem`) = o lote que vence depois baixou enquanto o que vence antes, ainda na validade, ficou parado (só com a quantidade dos lotes).
  - Fica no IndexedDB (`validadeFotos` e `validadeFotoItens`, versão 11 do banco) e vai no backup. Apagar as validades atuais não apaga o histórico.

### 4.3 Persistência de Dados (`appDb.js`)
Utiliza o **IndexedDB** via Dexie para armazenar grandes volumes de dados.
- **Esquema**:
  - `auditorias`: resumo de cada auditoria (data, tipo, status, SKU e análise calculada).
  - `itensAuditoria`: os itens processados de cada auditoria (`auditoriaId` → `dados`), a maior parte dos dados. Desde a versão 7 do banco ficam separados do resumo; a migração move os itens das auditorias antigas automaticamente.
  - `vencimentos`: Armazena a última lista de vencimentos importada.
  - `estoqueTotal`: a planilha de estoque total mais recente; `estoqueFotos` e `estoqueFotoItens` (versão 9): o histórico do estoque, uma foto por data (seção 4.10).
  - `validadeFotos` e `validadeFotoItens` (versão 11): o histórico das validades, uma foto por dia (seção 4.2).
  - `acompanhamento` (versão 12): tarefas de validade e baixas do RUB acumuladas (120 dias) e o registro de entrada e saída das listas de alerta (seção 4.17). Fora da tabela `rub`: apagar os dados do RUB não apaga esse histórico; vai no backup.
- **Cópia de segurança antes de atualizar o banco** (`db/protecaoMigracao.js`): quando uma versão nova do sistema traz o banco numa versão acima da do navegador, antes de abrir (e migrar) o sistema lê o banco como está, monta um arquivo de backup no formato de sempre e guarda num banco separado (`dashboard_ti_seguranca`, as 2 últimas). Em Configurações › Backup e dados aparece "Cópia automática antes da atualização do banco" com o botão Baixar; o arquivo se importa como qualquer backup.
  - A versão 9 também corrige o `_estoque` guardado nos itens das auditorias: "9.051,374 KG" era lido como 9,051 (ponto de milhar tomado como decimal). A leitura certa fica em `numeroEstoque` (`utils/auditoria/itemAuditoria.js`) e vale também para backups antigos importados.
- **Abertura rápida**: ao abrir, o sistema lê só os resumos e mostra a tela; os itens chegam em segundo plano, em lotes, das auditorias mais recentes para as mais antigas (`itensCarregados` e `aguardarItens()` no store). Abrir uma auditoria pelo link carrega os itens dela na hora (`garantirItens`). Importar ruptura e não vinculados espera os itens chegarem. O backup continua com os itens dentro de cada auditoria.
- **Sincronização de Status**: O status de "fechada/aberta" das auditorias é sincronizado entre o IndexedDB e o LocalStorage para garantir consistência rápida na UI.

### 4.4 Painel inicial, busca rápida e saúde dos dados
- **Agenda da semana**: mostra os tipos planejados para cada dia (Seg–Qui) e o estado de cada auditoria (na meta, fora da meta, em andamento, não criada). Clicar abre a auditoria ou o formulário já preenchido (`/auditorias?data=AAAA-MM-DD&tipo=Etiqueta`).
- **Evolução do % pendente**: série das últimas 10 auditorias por tipo, com a meta de 3% como referência (`utils/auditoria/metricasAuditoria.js`).
- **Busca rápida** (`Ctrl/⌘ + K` ou `/`): páginas, ações (nova auditoria do dia, exportar backup), auditorias por tipo/data/ID e produtos com validade.
- **Vencimentos filtráveis por URL**: `/vencimentos?prazo=vencidos`, `?setor=...`, `?busca=...`; a aba Explorar exporta a lista filtrada em CSV.
- **Saúde dos dados** (Configurações › Backup e dados): último backup, uso do armazenamento do navegador e opção de proteger o IndexedDB contra limpeza automática (`navigator.storage.persist`); o lembrete de backup aparece em "O que fazer agora" no Início.

### 4.5 Desempenho
- `dados` e `analise` das auditorias são guardados com `markRaw` (sem proxies reativos profundos), pois sempre são substituídos por inteiro.
- Deduplicação por código + local em O(n) (`utils/auditoria/deduplicar.js`) e agrupamento por local/setor em passada única na tela de detalhes.
- Bibliotecas em chunks separados (`vendor-vue`, `vendor-db`) e `console.log` removido do build de produção.
- **Carga dos itens ao abrir**: os itens chegam em lotes sem avisar as telas a cada lote (antes, cada lote refazia todas as análises com cada vez mais itens e travava a tela); as telas são avisadas uma vez, no fim. Medido com 60 auditorias de ~15 mil itens: de 9,5 s (6 s de tela travada) para cerca de 2,5 s. A faixa "Carregando os itens das auditorias: X de Y" fica abaixo do menu, com uma barra fina no topo da tela.
- **Índice dos itens** (`useAnaliseEstoque`: índice e histórico das auditorias, ~1 s com 60 auditorias grandes): usa uma foto das auditorias refeita só quando elas param de mudar por um instante e, durante uma atualização pelo RUB, quando ela termina. Importar vários dias refaz o índice uma vez, não a cada dia; a auditoria importada aparece na hora e as listas do Estoque e os alertas, no fim.

### 4.6 Análise de auditorias (`pages/AnaliseAuditorias.vue`, `utils/auditoria/analiseHistorica.js`)
- **Filtros lembrados** neste navegador: período rápido (30 dias a 12 meses, tudo) ou datas, tipo, status e meta. Datas comparadas como texto ISO (sem erro de fuso).
- **Indicadores com comparação** ao período anterior de mesma duração (auditorias, taxa na meta, % pendente médio, itens auditados). Todos derivados do SKU atual.
- **Destaques automáticos**: tendência mensal, variação vs período anterior, melhor mês, tipo com menor taxa na meta e setor reincidente.
- **Gráfico mensal** do % pendente com linha da meta; clicar em um mês filtra e abre a lista daquele mês. Alternativa em tabela.
- **Setores**: consolidado do período, quantas vezes cada setor passou da meta (reincidência), último valor, tendência e mini gráfico das últimas 12 auditorias.
- **Usuários**: ranking por leituras, média por auditoria, % de leituras com problema e última participação.
- **Mapa da loja**: o mesmo mapa do detalhe da auditoria, somando todas as auditorias filtradas (% pendente acumulado, leituras e usuários por área). Rupturas só entram com o filtro de tipo Ruptura, pois repetem os pendentes da presença.
- **Ruptura em valor**: cada auditoria é uma foto do `Custo Ruptura` dos itens sem presença naquele dia. As fotos não são somadas: o mês mostra a média das auditorias do mês (ou a última do mês), os destaques mostram a última auditoria, a média por auditoria e a pior; fornecedores e setores aparecem pela média por auditoria e pelo valor na última. Um tipo por vez (Ruptura final ou Presença inicial), porque a Ruptura repete os pendentes da Presença da mesma semana.
- **Auditorias**: busca, paginação, CSV e **comparação de duas auditorias** (variação geral e por setor).
- **Relatório geral** da loja (PDF em folhas A4 numeradas, "Página X de Y"; `composables/useRelatorioGeral.js`, contas em `utils/relatorio/relatorioGeral.js`). Junta as auditorias (do período e filtros da página) com as outras áreas (estoque e validades na situação atual; perdas e resolvidos nos últimos 30 dias). No seletor, cada capítulo pode ser ligado ou desligado; um capítulo sem dados não aparece.
  - **Em resumo**: três cards fixos, Auditorias, Validades e Estoque, sempre com as mesmas linhas (só os números, sem recomendação; assunto sem dados mostra "—"). Auditorias: quantidade, % pendente médio, fechadas na meta, itens auditados e setores acima da meta. Validades: vencem em até 3 dias, vão vencer antes de vender, vencidos ainda na lista, lotes que saíram antes de vencer e valor vencido. Estoque: falta na gôndola com estoque, parados no trânsito, negativo, reincidentes e perdas em 30 dias. Não há fileira de indicadores no topo.
  - **Auditorias**: um card fixo por tipo (Etiqueta, Presença e Ruptura: auditorias, % pendente médio, fechadas na meta, última e setores acima da meta), gráfico mensal, tabela por tipo e comparação com o período anterior. **Auditorias por setor**, **Auditores**, **Locais reincidentes** e **Ruptura em valor**: como antes.
  - **Estoque**: indicadores das listas e itens com problema por setor.
  - **Validades**: vão vencer antes de vender, vencidos ainda na lista, vencem em até 3 dias, aproveitamento dos lotes, valor vencido por semana e os que vencem de novo.
  - **Perdas**: baixas de 30 dias por motivo e por setor, saídas sem venda (só com fotos diárias do estoque) e previsão do mês.
  - **Quem resolveu**: resolvidos em 30 dias por pessoa e por tipo (mesmas regras da ficha do colaborador), tempo até resolver e quem registrou baixas.
  - **Pendências**: sem local vinculado, nunca auditados, vínculos a conferir, tarefas de validade abertas por responsável e os problemas abertos há mais tempo (até 8 de cada tipo).
  - **Lista das auditorias** (desligada de início): todas do período, com o resumo por mês. Tabelas longas continuam na folha seguinte repetindo o cabeçalho.
- **Papa-Fila** (página RUB, `components/rub/PapaFilaRub.vue`, contas em `utils/papaFila.js`): cestas montadas na fila do caixa (tela Cartão Cesta do RUB, `PAPAFILA_OP_CARTAOCESTA`; o colaborador passa os produtos do carrinho e o caixa lê o cartão da cesta). Indicadores (finalizadas com o valor adiantado, % canceladas, itens e valor por cesta), cestas por hora (pico de fila) e por dia da semana, dia a dia (finalizadas × canceladas) e tabela por colaborador, com aviso de quem cancela bem acima da equipe. Tem o próprio período (hoje, 7 dias, 30 dias, tudo ou datas de/até); sem cestas nele, mostra o último uso e oferece o último período de uso (o Papa-Fila costuma ser usado nos picos, como no fim de ano). Coleta só de leitura a cada 2 h (a tela tem ações de fechar e cancelar cesta, que nunca são chamadas). `/rub?aba=papafila` abre direto (o endereço antigo `/auditorias/analise?aba=papafila` redireciona).
- **Detalhe da auditoria**: card "Caminho até a meta" (quantos itens faltam ler ou a folga) e comparação com a auditoria anterior do mesmo tipo (setores que melhoraram/pioraram).

### 4.7 Interface, listas e relatórios
- **Layout**: largura máxima única (`.ui-container` / `.ui-page`, até 1760px) para aproveitar telas grandes; navbar em cor sólida.
- **Auditorias**: cartão de cada auditoria em andamento com o % pendente e a barra da meta (a mesma do histórico; traço = meta), quantos itens faltam, e, se veio do RUB, a hora da atualização e quantos locais já encerraram; o cartão inteiro abre a auditoria e as ações ficam no ⋯. Uma aba **Histórico** com todas as auditorias (tipo, situação e meta como filtros), agrupada por mês. Médias por tipo ficam na Análise.
- **Aba Usuários** (`components/auditoria/AbaUsuariosAuditoria.vue`): pódio, leituras do time por hora, cartões/tabela/mapa de horas por usuário (ritmo, pico, período ativo, problemas) e "quem leu cada setor" com alerta de dependência de uma só pessoa. Exporta CSV.
- **Modais de lista** (`components/ui/UiListaItens.vue`): usa a tabela padrão (seção 4.12); as facetas viram filtros rápidos. Usado em métricas, itens do local, usuário e vencimentos.
- **Relatório da auditoria** (`components/auditoria/RelatorioAuditoria.vue`): % pendente em destaque, cards (SKU, lidos, pendentes, com problema e desatualizados na Etiqueta), tabela de % pendente por setor, top 10 locais e locais sem leitura; imprime/salva PDF e salva uma imagem quadrada em alta resolução para compartilhar.
- **PDFs visuais** (`utils/print.js`): cabeçalho, indicadores, barras, colunas e tabelas com mini barras em todos os relatórios impressos.
- **Tutorial** (`components/app/ModalTutorial.vue`): botão Tutorial no menu (ou na busca rápida) abre um passo a passo de cada página: Início, Auditorias, detalhe, mapa, Análise, ficha do colaborador, Vencimentos, Estoque, Não vinculados, relatórios, busca, configurações e backup. Cada passo tem "Abrir esta página".
- **Documentação in-app** (`/documentacao`, `utils/markdown.js`): este documento dentro do sistema, com sumário fixo, busca e links para cada seção (`/documentacao#backup-e-seguranca`). Aberta pelo botão Documentação em "Sobre" ou pela busca rápida.

### 4.8 Detalhe da auditoria: navegação e mapa da loja
- **Navegação**: barra de abas fixa (Visão geral, Mapa da loja, Usuários, Plano e escala e Dados, que traz a parcial por setor e por local e as listas de itens; `?aba=estatisticas` abre Dados; a aba Atenção só aparece pelo endereço `?aba=atencao`), com contadores, setas do teclado e resumo compacto (% pendente) ao rolar. A aba fica na URL (`?aba=mapa`).
- **Aba Atenção** (`components/auditoria/AbaAtencaoAuditoria.vue`, regras em `utils/auditoria/atencaoAuditoria.js`): leituras a conferir **por colaborador**, por nível (Crítico, Alto, Médio, Baixo). Nenhum ponto prova irregularidade; cada um traz a comparação com a equipe, os itens e o que fazer. Pontos de produto ficam nas telas de Estoque e Vencimentos.
  - **Comportamento**: os sinais de `utils/auditoria/sinaisAuditoria.js` que dizem respeito a uma pessoa (locais rápidos, volume em um minuto, retomada, pico acima do histórico, exceções, horas finais), com nível pela força do que foi visto.
  - **Encontra itens que a equipe não encontra**: parte das leituras do colaborador que são de itens que ficam pendentes auditoria após auditoria (reincidentes no RUB, 9+ vezes em 6 meses, ou pendentes nas duas auditorias anteriores), contra a taxa da equipe (8+ itens, 4%+ das leituras e 2,5× a equipe).
  - **Leituras que a auditoria seguinte não confirma**: itens que o colaborador leu e que estavam pendentes, com estoque, na auditoria seguinte do mesmo tipo (10+ itens, 8%+ e 2,5× a equipe).
  - **Fora do próprio padrão**: medidas da pessoa nesta auditoria (ritmo por hora ativa, % de leituras com exceção, % de itens que a equipe não encontra) contra a mediana dela nas auditorias anteriores do mesmo tipo (mín. 3): ritmo 2× e +40/h; exceções 2× e +10 p.p.; itens raros 3× e +4 p.p.
  - **Repetição**: o mesmo tipo de sinal na pessoa em 2+ auditorias anteriores (ou sinalizada em 3+) sobe um nível; o ponto mostra "Mesmo padrão em N anteriores".
  - **Painel do colaborador**: lista dos sinalizados (ou de todos, para investigar qualquer pessoa) e, para a escolhida, em quais das últimas auditorias foi sinalizada, a tabela de medidas (nesta, normal dela, equipe, evolução), os pontos com a comparação em barras e o percurso no mapa da loja (`TrajetoUsuario`).
  - **Histórico** (largura toda): colunas empilhadas das últimas 12 auditorias do tipo (crítico na base), com legenda, total, colaboradores sinalizados, dica ao passar o mouse e "Ver em tabela". Escala de uma cor só pelas variáveis do tema (o modo escuro inverte sozinho). Calculado depois de a aba abrir, com cache por auditoria.
- **Mapa da loja** (`components/auditoria/MapaLoja.vue`, `utils/auditoria/mapaLoja.js`): monta a planta a partir dos locais da auditoria.
  - `G05A` = corredor 05, face A. O número é o corredor; cada corredor tem 4 faces de gôndola (A de frente para B, C de frente para D; C/D no fundo e A/B na frente). Corredores numerados da direita para a esquerda e encostados (vizinhos dividem a mesma gôndola).
  - `PL01` paredão de líquida (extrema direita), `F01..` freezers (esquerda), `PF01` paredão de frios, `EMP01` empório de frios, `ACG` açougue, `FLV`.
  - **Planta padrão**: à esquerda, paredões de frios (PF01 no topo, PF02–PF04 na lateral), açougue, IF01/I02, freezers F03–F01, empório, FLV, PAO, IF02/I01/SORV e GELO; no centro, os corredores da direita para a esquerda com PA01 acima e CS01 abaixo; PL01 na extrema direita. Outras áreas conhecidas vão para o primeiro espaço livre.
  - Locais fora do padrão sem lugar na planta ficam numa lista abaixo do mapa; no modo edição, clicar em um deles o adiciona ao mapa e "Remover do mapa" o tira de volta.
  - Cores por % pendente, por leituras ou pelas leituras de um usuário; clique mostra faces, quem leu e os itens.
  - **Editar layout**: arrastar, redimensionar, girar e renomear áreas; aumentar ou diminuir o mapa em cada borda (esquerda, direita, topo, base), sendo que aumentar à esquerda/topo empurra as áreas e diminuir só remove espaço vazio; o layout fica salvo neste navegador, vale para todas as auditorias e vai junto no backup (`configuracoes.mapaLoja`).

### 4.9 Itens não vinculados (`components/estoque/AbaNaoVinculados.vue`, `utils/estoque/naoVinculados.js`)
Itens que chegam na loja sem local no sistema ficam fora da auditoria. A aba **Estoque › Não vinculados** recebe a planilha do dia (Código, Nome, Estoque, Dias sem venda, Classe de Produto, Classe de Produto Raiz, Fornecedor) e cruza com o histórico das auditorias.
- **Sugestão de local**, da evidência mais forte para a mais fraca: local onde o item foi *lido não pertence* (está fisicamente lá), último local em que esteve vinculado, local de pega mais comum dos produtos da mesma classe nos **vínculos do RUB** (a classe de cada código vem do estoque total), local mais comum dos itens da mesma classe nas auditorias. A classe e o setor que faltarem na planilha vêm do estoque total. Pela classe, só sugere com maioria clara: 3 ou mais produtos distintos na classe e 50% ou mais deles no mesmo local (70% ou mais = "Itens parecidos", abaixo = "Palpite fraco"); classe espalhada por vários locais não sugere nada, para não mandar ao lugar errado. Sem nada disso, o local sugerido fica em branco. A classe é comparada sem o código ("35.6.4.2 - INSTANTANEO" = "INSTANTANEO").
- **Prioridade**: vende toda semana (≤ 7 dias sem venda) > com estoque > sem estoque.
- **Nenhum item sem local**: quando não há nenhum não vinculado, o RUB não gera a planilha ("(RUB-002) Relatório não possui dados"). A atualização pelo RUB trata isso como lista vazia e zera a lista (os pendentes contam como vinculados), sem erro. Na importação manual, a planilha só com o cabeçalho também zera, e o botão "Zerar a lista" faz o mesmo sem arquivo.
- **Tratamento**: o vínculo é feito no sistema da loja; aqui fica só o tratamento. A cada importação, quem continua na lista segue pendente e quem saiu deixa a lista (vinculado no sistema; conta em "Saíram da lista hoje"). Fica salvo no IndexedDB (`naoVinculados`) e vai no backup.
- **Por local sugerido**: lista para o repositor conferir local a local.
- **Vínculos suspeitos**: item vinculado num local, mas lido em outro (*lido não pertence*) em 2+ auditorias e não lido no local vinculado depois disso. Ficam de fora itens lidos no próprio local vinculado e itens sem local vinculado conhecido.
- **Relatórios PDF** no mesmo modal dos outros relatórios (seções, colunas, orientação, observações e assinaturas): o geral (indicadores, itens por maior estoque, por local sugerido, por setor, vínculos suspeitos), o da lista filtrada na aba Itens e o dos vínculos suspeitos.
- **Salvar imagem** quadrada para o WhatsApp (não vinculados, recebidos hoje, por setor e os de maior estoque com local sugerido e dias sem venda), CSV da lista filtrada e **Recalcular** as sugestões depois de importar novas auditorias.

### 4.10 Estoque (`pages/Estoque.vue`, `utils/estoque/problemasEstoque.js`, `utils/estoque/estoqueTotal.js`, `composables/useAnaliseEstoque.js`)
A aba **Estoque** reúne os problemas de estoque calculados a partir das auditorias de **Presença e Ruptura** (as que leem a gôndola), das validades e dos não vinculados. Cada código é avaliado pela situação na última vez em que apareceu; só entram itens vistos desde a última Presença (ciclo atual). *Lido não pertence* não conta como leitura: o local vinculado continuou vazio.
- **Estoque total** (`stores/estoqueTotalStore.js`): o relatório de produtos com estoque do sistema (Código, Nome, Estoque, Estoque Indisponível, Dias sem venda, Última venda/compra, Classe de Produto, Classe de Produto Raiz, Ranking de Vendas, Fornecedor, Gerenciado, Peso Variável). Estoque em kg ("26,694 KG") vira número com unidade. Setor, classe e fornecedor perdem o código ("35 - MERCEARIA DOCE" → "MERCEARIA DOCE") para bater com as auditorias. Cada importação substitui a anterior; fica no IndexedDB (`estoqueTotal`, data e arquivo em `config`) e vai no backup. Quando existe, é a base das listas:
  - **Reincidências** só com itens que estão nela com estoque, usando o estoque e os dias sem venda dela; entram também os que já foram auditados e saíram da auditoria (não estão na última Presença), qualquer que seja o tempo sem leitura;
  - **Estoque zerado** perde quem já tem estoque nela (entrada lançada depois da auditoria);
  - **Parados** passam a considerar todos os itens dela, também os que não aparecem nas auditorias;
  - **Itens que nunca apareceram nas auditorias** são separados assim: na lista de não vinculados = **sem local** (aba Não vinculados); comprados no dia da última Presença ou depois = **chegou depois da última auditoria** (não é problema, ainda não houve como ler); os demais (comprados antes ou sem data de compra) = **Nunca lidos** (lista própria);
  - **Insumos** (setor OUTROS: sacolas, pallets, tabloides) não entram na auditoria e ficam fora de todas as listas de problema (reincidência, zerados, parados, sem local); têm uma aba própria, **Insumos**, só para consulta;
  - **Estoque da loja**: todos os itens dela com local, situação na última auditoria, última leitura, validade e problemas, com filtros e CSV.
- **Sem local × local não identificado**: *sem local* é só o item da lista de não vinculados (sem local vinculado no sistema). Qualquer outro item tem local no sistema; quando ele não aparece nas auditorias, vale o **vínculo oficial do RUB** (lista de vínculos de todos os locais ativos, trazida pela atualização a cada 12 h; com mais de um local, o de pega; marcado "(vínculo do RUB)", `locaisConhecidos` em `utils/estoque/problemasEstoque.js`) e, sem ele, o local da planilha de validades (coluna Locais, marcado "(validades)"). Só sem nenhum dos dois o item aparece como **Local não identificado**, em grupo próprio no Onde agir e na lista de conferência, nunca como sem local. Vínculos guardados no formato antigo (só locais de pega) são buscados de novo na próxima atualização.
- **Reincidências iguais às do RUB**: com a atualização pelo RUB, a lista é a da tela **Reincidências** das auditorias de Presença do RUB (botão do mesmo nome; produtos ativos e gerenciados pendentes em mais de 2 auditorias nos últimos 6 meses; Presença e Ruptura contam cada uma). O número do cartão bate com o do RUB; o corte pode subir para "mais de 4" ou "mais de 8". As auditorias do painel só completam cada item (local, onde foi achado, diagnóstico) — `reincidenciasDoRub` em `utils/estoque/problemasEstoque.js`.
- **Reincidências sem o RUB** (cálculo do painel): itens com estoque não lidos há 14+ dias (14/21/30/60, lembrado no navegador). Mostra dias e auditorias seguidas sem leitura, última leitura, o valor em falta (`Custo Ruptura` da última auditoria em que o item não foi achado; é o valor do estoque do item, quantidade × custo, por isso não se soma semana a semana; zera quando o item é lido) e um diagnóstico: achado em outro local, vende mas não é achado (depósito), nunca lido e sem venda (estoque provavelmente inexistente).
- **Estoque zerado**: itens lidos na gôndola com estoque zerado no sistema, com quantas auditorias seguidas.
- **Parados**: itens com estoque e 30+ dias sem venda (30/60/90), cruzados com a menor validade do código.
- **Não vinculados**: a antiga aba (seção 4.9) virou uma aba de Estoque; `/nao-vinculados` redireciona para `/estoque?aba=nao-vinculados`.
- **Onde agir**: problemas abertos somados por local, setor ou fornecedor; clicar num número abre a lista filtrada. **Lista de conferência** (`listaConferencia` em `utils/estoque/problemasEstoque.js`): relatório para imprimir com os itens de cada local (na ordem dos corredores), setor ou fornecedor, uma linha por item com todos os problemas dele, o que fazer, uma caixa ✓ e espaço para anotação. Cada grupo é uma seção do relatório (dá para escolher quais imprimir). Não muda nada nas auditorias.
- **Histórico** (`utils/estoque/historicoEstoque.js`, `components/estoque/AbaHistoricoEstoque.vue`): cada importação da planilha de estoque total guarda uma foto (código, estoque, dias sem venda, última compra e setor) na data da **última venda registrada** na planilha. Os dias sem venda da foto seguem a regra da lista Parados: com a data da última venda, contam dela até a data da foto; sem ela, vale a coluna "Dias sem venda" (o RUB deixa essa coluna vazia para vendas muito antigas). Fotos gravadas antes dessa regra (sem `regra: 2`) ficam como estão, porque não guardaram a data da última venda; a foto da planilha atual é refeita ao abrir o painel. Uma planilha mais antiga que a atual entra só no histórico, sem trocar a atual; dá para importar planilhas antigas para montar a série. A aba mostra, por foto: itens com estoque, parados, sem venda há 90+ dias, valor estimado do estoque e dos parados (custo do cadastro do RUB, lista `custos` trazida a cada 12 h; sem RUB, a estimativa "Custo Ruptura" ÷ estoque das auditorias, que erra quando o estoque mudou desde a auditoria, porque o Custo Ruptura usa o estoque daquele dia e o "Estoque atual" é o de hoje; `composables/useCustos.js`), com variação desde a foto anterior e **projeção em 4 semanas** (tendência linear das últimas até 8 fotos; precisa de 3 fotos em 7+ dias). **Giro estimado**: venda por dia pela queda do estoque entre fotos seguidas sem compra no meio (a última compra não mudou); com isso, quantos dias o estoque dura e quando zera. "Sem giro" = o estoque não caiu em 7+ dias observados. Fotos podem ser apagadas uma a uma; vão no backup.
- **Consultar item**: barra de busca sempre visível acima das abas do Estoque (código ou nome; Enter abre o primeiro resultado, Esc limpa). Abre a ficha do item com etapa, diagnóstico, linha do tempo, auditorias, validades e não vinculado. `?aba=consultar` (endereço antigo e busca rápida) põe o cursor nela.
- Relatório PDF geral e por lista (com agrupamento por local) e CSV.

### 4.11 Início
- **O que fazer agora**: lista única do que está pendente, do mais urgente para o menos: vencidos a retirar, auditorias abertas fora da meta (quantos itens faltam), auditoria do dia não criada, itens que vão vencer antes de vender, reincidências, itens que vão faltar em até 3 dias, estoque zerado, setores que devem passar da meta na próxima Presença, não vinculados e backup.
- **Resumo da semana** (em "Mais" e no Ctrl+K): relatório dos últimos 7 dias contra os 7 anteriores (`composables/useResumoSemana.js`, contas em `utils/inteligencia/resumoSemana.js`): auditorias por tipo, perdas por motivo, validades, estoque, previsões com a taxa de acerto e a previsão da próxima Presença por setor.
- **Quatro cartões pequenos**: última auditoria (% pendente, meta e "Salvar imagem", que abre o relatório dela com `?imagem=1` e baixa a mesma imagem quadrada), validades (vencidos, hoje, até 3 dias e "Salvar imagem" com `ImagemVencimentos`), não vinculados ("Salvar imagem" com `ImagemNaoVinculados`) e reincidências (mesmo número do Estoque, que segue o RUB). O resto de cada assunto fica na tela dele (Vencimentos, Estoque, Auditorias, Análise). O backup fica em Configurações › Backup e dados; o lembrete aparece em "O que fazer agora". A atualização pelo RUB ocupa uma linha (o passo a passo abre em "Como atualizar").

### 4.12 Botões e ações (`components/ui/UiAcoes.vue`, `UiMenu.vue`, `composables/useAcoes.js`)
Todas as telas seguem o mesmo padrão de ações, sem tirar nenhuma função:
- **Uma ação principal** em destaque por tela (ex.: Importar planilha, Nova auditoria, Lista de conferência).
- Poucas **secundárias** como botão; no celular elas também vão para o menu.
- O resto no menu **"⋯ Mais"**, sempre nas mesmas seções: **Ações**, **Dados** (importar, atualizar, recalcular), **Exportar** (relatório, imagem, CSV, imprimir), **Ver**. **Limpar/Apagar** fica sempre por último, em vermelho.
- **Uma linha de botões por página**: as ações da aba aberta sobem para o cabeçalho junto com as da página (`fornecerAcoesDaAba` / `usarAcoesDaAba`). Uma aba usada sozinha mostra os próprios botões.
- Ações de cada item de uma lista (fechar/excluir auditoria, apagar foto) ficam num menu "⋯" na linha.
- **Busca rápida (Ctrl+K)**: toda ação visível na tela aparece em "Nesta tela"; o que saiu da vista se acha pelo nome.
- **Abas em grupos**: no Estoque, *Estoque da loja* (todos os itens, insumos, histórico) e *Problemas* (reincidências, zerado, parados, nunca lidos, não vinculados) têm subabas; os endereços (`?aba=...`) continuam os mesmos.
Para uma ação nova: monte o objeto `{ id, rotulo, icone, executar, nivel?, grupo?, perigo?, confirmar? }` e passe ao `UiAcoes` da tela (ou em `acoes` do `UiTabela`).

### 4.12.1 Cartões que se expandem (`components/ui/StatCard.vue`)
Todo cartão de número é clicável e mostra de onde vem o número: com `itens` + `colunas`, abre a lista dos itens (mesma tabela das outras telas, com busca, filtros e CSV); com `detalhes`, o detalhamento (ex.: quantos por data, cada parte da última atualização); com `explicacao`, o que o número quer dizer; `to` põe o botão para a página completa e `aoClicarItem` faz cada linha abrir o item (ex.: a auditoria). Quem já tem um modal próprio usa `@abrir`. Vale para Auditorias, Análise (indicadores), Vencimentos, Estoque (os 4 cartões abrem a divisão de cada grupo) e Não vinculados, Divergências com o RUB, Coletores, Usuários da auditoria, Ruptura em valor e Ficha do colaborador. As auditorias listadas nos cartões vêm de `utils/auditoria/listaAuditorias.js`.

### 4.13 Tabelas e filtros (`components/ui/UiTabela.vue`, `utils/filtroTabela.js`)
Todas as tabelas e listas de dados usam o mesmo componente, com a mesma barra:
- **Busca geral** em todas as colunas, sem acento e sem diferenciar maiúsculas. Todos os termos precisam aparecer; `"frase exata"` entre aspas e `-palavra` para excluir.
- **Filtros rápidos**: listas das colunas mais usadas (setor, local, fornecedor, situação...), com busca dentro e contagem que já considera os outros filtros. Dá para marcar vários valores.
- **Atalhos**: visões prontas de cada tela (ex.: "Vencidos", "Prioridade alta", "Saíram da auditoria"). Clique de novo para tirar.
- **Filtros (avançado)**: condições por qualquer coluna, todas valendo juntas. O tipo da coluna define as opções: texto (contém, não contém, igual, começa/termina com, vazio), número (=, ≠, >, ≥, <, ≤, entre, vazio), data (em, antes, depois, entre, últimos/próximos N dias, já passou), lista (é / não é um dos valores) e sim/não. Colunas ocultas também filtram (ex.: dias sem venda, validade).
- **Ordenar**: clique no título da coluna (de novo inverte, na terceira volta à ordem padrão); Shift + clique soma um critério. Vazios ficam sempre no fim.
- **Exibição**: um painel só com a ordem (vários critérios, subir/descer), o agrupamento e as colunas visíveis; o número no botão conta o que está fora do padrão.
- **Mais**: CSV e Imprimir (relatório A4) da lista filtrada e ordenada, e as ações próprias da tabela.
- **Paginação** com 10, 25, 50, 100 ou 250 por página.
- Filtros, ordem e página ficam guardados na sessão do navegador por tabela; colunas visíveis e itens por página ficam lembrados no navegador.
- Filtros vindos de outra tela (ex.: clicar num local em "Onde agir") entram como condições e podem ser removidos como as outras.

### 4.14 Atualização pelo RUB (`src/rub/`, `public/rub/coletor.js`, `stores/rubStore.js`)
O painel se preenche sozinho com os dados do RUB (endereço `http://l0<número da loja>-rub01/vue/`). O RUB é a fonte verdadeira. Detalhes técnicos em `docs/integracao-rub.md`; divergências e cruzamentos em `docs/analise-dados-rub.md`.
- **Como funciona**: um botão na barra de favoritos do navegador ("Atualizar painel") roda dentro da página do RUB já logada. Ele abre o painel numa janela própria e conversa com ela por `postMessage` (`rub/protocolo.js`). O painel decide o que pedir (`rub/planejamento.js`); o coletor só **lê** o RUB e nunca chama ações de escrita (encerrar, gerar tarefa, vincular, imprimir, excluir).
- **Contínua**: um clique por dia. Enquanto as duas abas ficam abertas, o painel se atualiza a cada 30 minutos. Auditorias: os dias com auditoria ainda aberta (no RUB ou no painel) em toda atualização (as leituras avançam sem que os números da lista de auditorias mudem); os dias encerrados, só quando mudam (assinatura por dia, com a versão da regra de contagem); validades, não vinculados e alertas (falta na gôndola, estoque negativo, reincidências) em todo ciclo; estoque, itens sem venda, perdas, tarefas, coletores e Papa-Fila a cada 2 h; lotes de validade de todos os produtos a cada 6 h e, no meio, só dos produtos novos; trânsito a cada 6 h; cadastros (locais, usuários, vínculos) a cada 12 h; custo do cadastro dos produtos com estoque (lista `custos`, 5 faixas em paralelo, ~8 s) a cada 12 h, e quem zerou o estoque fica com o último custo conhecido (`juntarCustos`). Tudo também na virada do dia. As outras abas do painel recarregam sozinhas (`BroadcastChannel('painel-dados')`).
- **Rapidez**: o coletor faz até 6 pedidos ao RUB ao mesmo tempo e busca 3 partes em paralelo, na ordem que o painel manda (auditorias, validades e alertas primeiro; lotes, trânsito e vínculos por último). Os dias de auditoria vão numa fila só, do mais antigo ao mais novo. Cada dia vem do Relatório de Itens pedido por Classe de Produto, 6 partes de cada vez (cerca de 7 s em vez de 18 s por dia): a classe do produto não muda durante a leitura e linhas do mesmo produto no mesmo local ficam na mesma parte. A soma das linhas das partes é conferida com o total de itens das auditorias abertas e encerradas do dia; se não bater, vem o relatório inteiro, como antes. Dividir por situação do item não serve: ela muda durante a auditoria e linhas se perdem entre um pedido e outro. O cadastro de cada produto dos lotes fica guardado enquanto a página do RUB estiver aberta (um pedido por produto nos ciclos seguintes). Lista que veio igual à guardada não é gravada de novo nem recalcula as telas; a planilha de validades igual no mesmo dia também não é reimportada.
- **Estoque total em 5 faixas**: a planilha de produtos com estoque vem em 5 faixas de estoque disponível em paralelo ("> de" e "< até", com 1 de sobreposição: juntas cobrem todo estoque > 0, também o fracionado em kg). O painel junta as partes sem repetir código (`juntarPorCodigo`). Conferido no RUB: as faixas trazem exatamente os mesmos produtos da lista inteira, em cerca de 8 s em vez de 23 s. Se uma faixa falhar, busca a planilha inteira.
- **Quem resolveu** (todo ciclo e a cada 2 h): as tarefas de validade alteradas nos últimos 3 dias (`tarefasAlteradas`, filtro pela última alteração, para pegar também as criadas antes e fechadas agora; ~0,5 s) e os produtos de cada movimentação interna dos últimos 30 dias (`itensMovimentacoes`, página `dt_item`: produto, quantidade, custo; ~50 ms por requisição, só as que o painel ainda não tem finalizadas). Ficam na tabela `acompanhamento` (seção 4.17).
- **Movimentações internas sem o filtro padrão da tela**: o filtro "ATIVO" da tela de Movimentações quer dizer "só as em andamento" (aguardando aprovação); com ele o painel via quase nenhuma baixa. O coletor busca todas as dos últimos 30 dias (finalizadas, canceladas e em andamento) e o painel conta como perda só a baixa de verdade (`ehPerdaRub`: sem transferência, transformação, estorno, cancelada e recuperação). Os produtos de cada uma vêm da página `dt_item` com os campos-chave da requisição.
- **Saíram sem venda**: queda maior que 10× o estoque normal do item no período (mediana das fotos) é tratada como atípica (estoque lançado errado e corrigido): fica fora do valor e marcada "Conferir no RUB" (`perdasSemExplicacao`). A parte da queda coberta por uma baixa registrada no RUB entre as duas fotos (avaria, vencimento, consumo, ajuste) também sai: não é perda sem explicação (`registrada`).
- **Validades como no RUB**: validade de hoje já conta como vencida (igual ao quadro "Vencidas" do Dashboard do RUB); "Em até 3 dias" é o "Em risco" do RUB (de amanhã a daqui 3 dias). A situação que o RUB dá à linha manda (`utils/estoque/prazoValidade.js`).
- **Mesmas regras do upload manual**: as planilhas do RUB entram pelas mesmas funções (`rub/importacao.js`). O SKU é a base do RUB. Se o painel já tem a auditoria do dia, os dados do RUB substituem os dela; uma cancelada continua cancelada. Com mais de uma do mesmo dia e tipo, o RUB atualiza a válida mais recente (a que o calendário mostra); a cancelada só recebe os dados quando é a única. Antes, uma cancelada mais nova recebia os dados e a aberta ficava parada.
- **O que traz**: auditorias de Presença, Ruptura e Etiqueta (últimos 14 dias), estoque total, não vinculados (filtro do RUB: não vinculados, ativos, com estoque disponível), **validades em risco** do jeito que a loja tira o relatório (só "Em risco – Vencidos" e "Em risco – A vencer", da primeira data das não confirmadas até a última data do quadro Validade), falta na gôndola com estoque no depósito, estoque negativo, itens sem venda, **reincidências da Presença** (a mesma lista do botão "Reincidências" do RUB), perdas (movimentações), tarefas de validade, coletores, locais, usuários e vínculos.
- **Trânsito e fora da venda** (a cada 6 h): a lista de produtos com estoque indisponível e, para cada um (~800, cerca de 1 min), o saldo por local (`estoqueProduto`: Loja, TS - Trânsito, Troca, Reserva, Recall...) com a última entrada e saída. O RUB não tem tela de recebimento para o usuário da loja: a mercadoria recebida entra no **Trânsito** e depois passa para a Loja, então "recebido e não liberado" = saldo no Trânsito. A quantidade vem em várias embalagens ("PC (1): 12,000 / CX (12): 1,000"; peso em gramas e kg) e o painel usa a unidade de venda (`quantidadeRub` em `rub/extras.js`). A tela "extrato" do produto não é usada: trava até para um produto só.
- **Onde aparece**: Início (avisos e o passo a passo "Atualizar com o RUB"), página **RUB** (Coletores, Papa-Fila e Divergências; `/auditorias/analise?aba=rub` redireciona para `/rub?aba=divergencias`), Auditorias (o selo "do RUB"), Estoque (falta na gôndola, estoque negativo, fora da venda e perdas, na mesma grade dos outros cartões; insumos, setor Outros, ficam fora da falta na gôndola e dos abastecidos), Vencimentos (tarefas de validade abertas e perda por vencimento, idem). Não há seção separada "do RUB" nem número repetido: o "sem venda" do RUB é o mesmo que Estoque parado e as "não confirmadas" repetiam Vencidos e Em risco. Dados de equipe ficam guardados para cálculos, sem tabela.
- **Andamento**: um quadro no canto da tela mostra cada parte (ex.: "Validades: concluído · Auditorias: pendente").
- **Falhas passageiras do RUB** (coletor versão 8): às vezes o RUB recusa um pedido sem motivo de acesso (ex.: "NullPointerException ... this.lst is null" no Relatório de Itens, ou a lista de reincidências que não abre), em geral com o servidor carregado ou telas abertas há muito tempo. Para ficar consistente: (1) a tela de auditorias tem a lista carregada antes do relatório e das reincidências, como na própria tela do RUB (`prepararTela`); (2) o relatório inteiro, se recusado, é pedido de novo numa tela nova; (3) qualquer parte que falhe por erro do RUB (não sessão nem acesso) é tentada de novo uma vez, com telas novas, antes de virar aviso; (4) uma tela que volta sem a definição da página traz todos os campos (antes sobravam só os extras, e a lista de locais aparecia como "mudou"); (5) as telas abrem uma de cada vez (`abrir` em fila): abertas no mesmo instante, o RUB devolvia resposta vazia para algumas e o Estoque total (5 faixas, cada uma com a sua tela de Produtos) aparecia como "sem acesso" sem ser. O que se pede nas telas depois de abertas continua em paralelo.
- **Dia de auditoria sem itens não é dia atualizado**: se o RUB responde "sem dados" para o Relatório de Itens de um dia cujas auditorias somam itens, o coletor pede de novo numa tela nova e, se continuar, avisa a falha; o painel também não aceita a resposta vazia (não marca o dia como atualizado e mostra o aviso), e o dia é buscado de novo na próxima importação. Antes, essa resposta marcava o dia como atualizado e a auditoria ficava parada sem aviso.
- **Planilha sem dados**: o RUB avisa "(RUB-002) Relatório não possui dados" num aviso em janela (`messageDef.message`); o coletor lê esse texto e entrega como planilha vazia (não vinculados zerados, validades sem itens, faixa do estoque sem produtos), não como erro.
- **Avisos**: usuário do RUB sem acesso a alguma tela, parte que falhou, RUB que mudou de formato (coluna esperada que sumiu) e estoque do painel diferente do quadro "Em estoque" do RUB (mais de 1%). Cada aviso some ao dispensar ou quando o problema some (uma parte que falhou e depois conclui tira o próprio aviso). "Pedido desconhecido" do coletor vira a orientação de recarregar a página do RUB.
- **Divergências**: por dia de auditoria, o % do RUB e o do painel ("Bate", "Diferente", "Em andamento" quando o RUB ainda está aberto, "Falta no painel", "Cancelada no painel").
- **Versão do coletor**: `PROTOCOLO` (`public/rub/coletor.js`) e `VERSAO_PROTOCOLO` (`rub/protocolo.js`) sobem juntos sempre que o coletor passa a entender pedidos novos; o painel recusa coletor de outra versão. Clicar no botão de atalho numa aba do RUB que já tem um coletor de versão anterior para o antigo e põe o novo no lugar (coletores anteriores à versão 2 pedem para recarregar a página do RUB).
- **Loja**: o número da loja vem do primeiro acesso (ou de Configurações › Auditorias). Dados de outra loja são recusados.

### 4.15 Primeiro acesso (`components/app/PrimeiroAcesso.vue`)
Num navegador sem dados e ainda não configurado, o sistema abre quatro páginas que não dá para fechar:
1. **Sua loja**: número da loja (mostra o endereço do RUB) e, para quem já usa em outro computador, **Importar backup**.
2. **Aparência**: tema claro ou escuro.
3. **Backup automático**: explica que os dados ficam só neste navegador e guia a escolha de uma pasta do OneDrive ou da rede (`utils/backup/backupPasta.js`), a permissão de editar arquivos e o que acontece depois. Só avança com o backup ativo; em navegador sem gravação em pasta, ou com a opção "Não consigo escolher uma pasta neste computador", orienta o backup à mão pelo Exportar.
4. **Atualização pelo RUB**: mostrar a barra de favoritos (Ctrl + Shift + B), arrastar o botão "Atualizar painel" e o que fazer todo dia.
Quem já tem dados neste navegador não vê o primeiro acesso.

### 4.15.0 Pedido de feedback (`components/app/PedidoFeedback.vue`, `utils/feedback.js`)
Card pequeno embaixo, no centro: "O sistema está sendo útil para você?" com nota de 1 a 5, e "Deixar um comentário" abre nome e comentário. Tudo é opcional; o Enviar só exige uma das três respostas.
- **Quando aparece:** só depois de 3 dias de uso no navegador e 90 segundos com o sistema aberto; depois de mostrado, só volta em 14 dias (45 dias se a pessoa respondeu), e mesmo liberado aparece em metade das visitas. Some sozinho em 20 segundos se ninguém mexer (a barrinha embaixo mostra o tempo; o mouse em cima pausa). Abrir com `?feedback` no endereço mostra na hora, para testar.
- **Envio:** o card manda para `/api/feedback` (função da Vercel em `api/feedback.js`), que envia o e-mail pelo Resend (resend.com, plano grátis). O envio sai do servidor porque redes de empresa bloqueiam serviços de e-mail, mas não o endereço do sistema. Variáveis da Vercel, só no servidor: `RESEND_API_KEY` (chave do Resend) e `FEEDBACK_DESTINO` (e-mail que recebe; sem domínio próprio no Resend, tem de ser o e-mail da conta). No `npm run dev` não existe `/api`, então o card só aparece com `?feedback` e o envio falha.
- O e-mail traz nome, nota, comentário, página, número da loja e data.

### 4.15.1 Base única de produtos (`utils/estoque/produtos.js`, `composables/useProdutos.js`)
O mesmo produto chega por vários caminhos (estoque total, listas de produtos do RUB, saldo fora da venda), cada um coletado numa hora. A base única junta tudo num registro por código e escolhe, campo a campo, o dado mais confiável:
- **última venda / última compra**: a data mais nova entre as fontes;
- **estoque, ranking, setor, fornecedor...**: o da fonte coletada por último que tem o campo;
- **dias sem venda**: calculado pela última venda (sempre atual). Sem a data, o número da fonte mais recente somado aos dias desde a coleta. Assim nenhuma lista fica com "—" quando a última venda é conhecida.
Estoque (todas as listas), listas do RUB, não vinculados e previsões leem dessa base. Os stores continuam guardando cada fonte como veio (nada se perde); a junção é feita na leitura.

### 4.15.2 Glossário (`utils/glossario.js`)
Uma frase do que é e outra do que fazer para cada indicador (não achados, reincidências, zerados na gôndola, negativo, parados, sem local, fora da venda, trânsito, perdas, validades, previsões, % pendente). Cartões, relatórios e o "O que fazer agora" usam o mesmo texto, para quem não conhece o painel nem o RUB.

### 4.16 Previsões e alertas (`utils/inteligencia/inteligencia.js`, `composables/useInteligencia.js`, `components/inteligencia/InsightsTela.vue`)
Regras simples e explicáveis sobre os dados que já estão no navegador; nada é enviado para fora e nenhum serviço externo é usado.
- **Base**: as fotos diárias do estoque (cada atualização pelo RUB guarda uma por dia; dos últimos 60 dias), as auditorias, as validades, os não vinculados e as listas do RUB (baixas, falta na gôndola, negativo, tarefas de validade).
- **Movimento entre duas fotos**: se os dias sem venda não cresceram tudo o que o intervalo permite, houve venda; se a última compra mudou, houve entrada; se o estoque caiu sem venda e sem compra, é uma **saída sem explicação** (perda, troca, ajuste ou furto que não aparece nas baixas).
- **Venda diária**: queda do estoque nos intervalos só com venda. **Cobertura** = estoque ÷ venda diária.
- **Previsões**: vai faltar em até 3 dias; vai vencer antes de vender (validade × venda diária, com a sobra); perda do mês (ritmo das baixas do mês, só com 7+ dias e 5+ baixas); próxima Presença por setor (média e tendência das últimas 4).
- **Taxa de acerto**: cada previsão de "vai faltar" e "vence antes" é guardada (`db.config`, chave `inteligenciaPrevisoes`, até 6000) e conferida nas fotos seguintes: acertou, errou, aguardando ou anulada (quando houve compra no meio). O alerta mostra a taxa e a confiança (poucos dados abaixo de 10 conferidas).
- **Anomalias**: setor com pendência acima da média + 2 desvios das Presenças anteriores; perdas da semana acima de 1,8× a média das 3 semanas anteriores.
- **Trânsito**: itens recebidos e parados no trânsito há 1+ dia (destaque para os sem estoque na loja). Na ficha do item: etapa "Em trânsito (recebido)", problema "Recebido e parado no trânsito" com a data, estoque em troca/reserva/recall e, na linha do tempo, a entrada no trânsito e na loja.
- **Vence antes de vender**: só a validade mais próxima de cada produto, só quem vende, validade em até 30 dias e estoque na mesma unidade da venda (a planilha de validades traz itens de peso em gramas).
- **Onde aparece**: até 3 alertas por tela, sempre com a evidência (Estoque: trânsito, vai faltar, saídas sem explicação, perdas; Vencimentos: vence antes de vender, vence logo e não vende; Análise: próxima Presença e setor fora do normal). O Início leva as previsões para "O que fazer agora".
- **Ficha do item**: etapa (sem local, só no depósito, na gôndola, não achado, sem estoque), diagnóstico de onde o item travou com o que fazer, venda diária e cobertura, e a linha do tempo (`components/estoque/LinhaDoTempoItem.vue`):
  - gráfico do estoque nas fotos diárias com os eventos marcados (num dia sem foto, a marca fica sobre a linha, no estoque estimado entre as fotos vizinhas); filtro por tipo (estoque, auditorias, validades, local e tarefas); "Pela frente" com os lotes que ainda vão vencer; o passado agrupado por mês, com ícone, data e o estoque antes → depois de cada movimento;
  - dias seguidos de venda viram uma linha só ("Vendeu ~X de … a … (N dias, ≈ Y por dia)"), até outro movimento de estoque no meio;
  - queda sem venda com valor em R$; queda maior que 10× o estoque de costume aparece como "Queda fora do normal" (conferir no RUB, fora das perdas);
  - baixas registradas no RUB (motivo, quantidade, quem fez e custo) e as tarefas de validade com quem encerrou ou cancelou e quando;
  - com o histórico das validades, o ciclo de cada lote: quando entrou na lista e com quanto, se acabou antes de vencer, quanto venceu (e a perda), se a retirada atrasou ou está pendente.
- **Crescimento**: as fotos do estoque não são apagadas; cada uma ocupa pouco (código, estoque, dias sem venda, última compra), cerca de 19 MB por ano no backup compactado.

---

### 4.17 Quem resolveu cada problema (`utils/acompanhamento/acompanhamento.js`, `stores/acompanhamentoStore.js`)
O sistema descobre sozinho, pelos registros, se cada problema foi resolvido, quando, como e por quem. Nada é marcado à mão.
- **Lote vencido na lista** (histórico das validades): resolvido quando o lote sai da lista. Quem: a baixa por vencimento do produto (de 3 dias antes da validade até a saída) ou, sem ela, a tarefa de validade encerrada. Sem nenhuma das duas: "Saiu da lista sem baixa registrada" (alerta **vencido sem baixa**: o produto saiu sem registro de perda). Ainda na lista depois de vencer: em aberto (retirada pendente).
- **Tarefa de validade**: encerrada = conferida (quem e a hora); aberta = em aberto. **Tarefa cancelada não conta para nada**: fica fora de todas as contas, listas, pessoas e da linha do tempo.
- **Não achado na gôndola** (Presença/Ruptura): resolvido na primeira auditoria seguinte em que o item é lido; quem leu. Ficar sem estoque também fecha.
- **Falta na gôndola com estoque, estoque negativo e parado no trânsito** (listas do RUB): o painel registra quando o item entrou e saiu de cada lista (`atualizarOcorrencias`; os que já estavam na primeira leitura ficam marcados). Quem: leitura do item em auditoria no período (falta na gôndola) ou movimentação do produto (estoque negativo, ex.: identificação de quantidade).
- **Pessoas**: a mesma pessoa vem com matrícula nas auditorias e só com o nome no RUB; o resumo junta pelo nome (`chavePessoa`). Nomes só em maiúsculas aparecem com a mesma grafia das auditorias (`rotuloUsuario`).
- **Onde aparece** (não há uma tela própria; cada tela mostra a sua parte):
  - **Vencimentos › Histórico**: cartões "Venceram" e "Saíram sem baixa" (como cada lote vencido saiu da lista: com baixa por vencimento, só a tarefa encerrada, sem registro; e por quem), "Validades conferidas" (tarefas encerradas nos últimos 30 dias, por pessoa e o tempo até conferir) e "Baixa sem validade cadastrada".
  - **Estoque**: nas abas Falta na gôndola ("Abastecidos nos últimos 30 dias"), Estoque negativo ("Corrigidos nos últimos 30 dias") e Perdas ("Liberados do trânsito nos últimos 30 dias"): quando cada item entrou e saiu da lista, quantos dias ficou, como e por quem (`components/rub/ResolvidosRub.vue`).
  - **Ficha do colaborador**: "O que resolveu (60 dias)", por tipo de problema.
  - **Ficha do item**: na linha do tempo, a entrada e a saída das listas do RUB, com como e por quem saiu.
  - As ocorrências são calculadas uma vez na inteligência (`useInteligencia().ocorrencias`) e cada tela usa a sua parte (`composables/useAcompanhamento.js`).

## 📖 5. Guia de Uso

### 5.1 Realizando uma Auditoria
1. Acesse a aba **Auditorias**.
2. No **Calendário**, selecione o dia desejado (ou use as setas para navegar entre semanas).
3. Clique no botão **Criar** do tipo desejado (ou arraste o arquivo Excel).
4. Informe o **SKU Total** (quantidade de itens que deveriam ser auditados).
5. O sistema processará o arquivo e abrirá a tela de **Detalhes**.
6. Utilize os filtros de **Setor**, **Local** ou **Usuário** para analisar gargalos na operação.

### 5.1.1 Atualizando pelo RUB (o jeito do dia a dia)
1. Uma vez em cada computador: mostre a barra de favoritos (**Ctrl + Shift + B**) e arraste para ela o botão **Atualizar painel** (primeiro acesso ou Início › Atualizar com o RUB).
2. Todo dia: abra o RUB, entre com o seu usuário e clique em **Atualizar painel** na barra de favoritos.
3. O painel abre numa janela própria e mostra o andamento de cada parte. Deixe as duas abas abertas: ele se atualiza a cada 30 minutos.
4. Se aparecer um aviso no Início (ex.: sem acesso a uma tela do RUB), peça o acesso ao responsável ou use outro usuário.

### 5.1.2 Cancelando uma auditoria
1. Abra o menu **⋯** da auditoria (na lista ou no detalhe) e escolha **Cancelar auditoria**.
2. Escolha o motivo: Problema sistêmico, Alinhado com liderança ou Falta de equipe.
3. A auditoria sai de todos os resultados. Para voltar, use **Desfazer cancelamento** no mesmo menu.

### 5.2 Tratando itens não vinculados
1. Exporte do sistema a planilha de itens sem local e importe em **Estoque › Não vinculados**.
2. Confira o local sugerido de cada item e vincule no sistema da loja.
3. Na importação do dia seguinte, os itens que sumiram da planilha saem da lista.

### 5.3 Gerindo Vencimentos
1. Acesse a aba **Vencimentos**.
2. Importe a planilha de validade do sistema.
3. O Dashboard classificará automaticamente os produtos por urgência.
4. Utilize a visão por **Setor** para imprimir listas de conferência para os repositores.

---

## 🔧 6. Manutenção e Expansão

### Backup e Segurança
- O sistema oferece funcionalidades de **Exportar Backup** e **Importar Backup** (em `utils/backup/backup.js`). A exportação gera um arquivo `.json.gz` na **versão 3**, em formato colunar compacto e sem perda (`utils/backup/backupCompacto.js`), normalmente ~6x menor que o backup versão 2 com os mesmos dados. A importação aceita a versão 3, os backups `.json`/`.json.gz` antigos (versões 1 e 2) e backups regionais com `sessions`, que são migrados automaticamente para auditorias agregadas por loja. Todo conteúdo é validado antes de substituir o banco local. É recomendado fazer backup antes de limpezas de cache do navegador.
- **Backup automático em pasta** (Chrome/Edge, `utils/backup/backupPasta.js`): configurado no primeiro acesso ou em Início › Dados e backup. Grava sempre o mesmo arquivo `dashboard-loja-backup.json.gz` na pasta escolhida, a cada mudança grande e uma vez por dia. Ao reabrir o navegador, ele pode pedir para permitir o acesso à pasta de novo.
- **Formato compacto (versão 3)**: as listas de objetos (itens das auditorias, vencimentos, não vinculados) viram tabelas por coluna. Cada valor entra uma vez num dicionário global e vira um número. Cada coluna é gravada do jeito mais curto: constante, repetições seguidas, cópia da mesma coluna na auditoria anterior (a lista de códigos se repete toda semana), prevista pelo código do produto (nome, classe, fornecedor e local só são gravados quando mudam), diferença numérica para o último valor do produto (estoque, dias sem venda), igual a outra coluna (`Situação`/`_situacao`, `"6"`/`6`) ou data-hora em segundos. A expansão refaz as mesmas previsões na mesma ordem, e `expandir(compactar(x))` é igual a `JSON.parse(JSON.stringify(x))` (testado em `backupCompacto.test.js` e `backupFormato.test.js`).
- Gerar e ler o arquivo rodam num **Web Worker** (`workers/backup.worker.js`), para a tela não travar com muitos dados. Sem suporte a worker, roda na própria página.

### Adicionando Novas Regras
- **Novas Colunas Excel**: Se o layout da planilha do ERP mudar, atualize os arrays `colunasPresenca` ou `colunasEtiqueta` no `auditoriasStore.js` e as regras em `utils/auditoria/processamentoAuditoria.js`.
- **Novas Métricas**: As métricas de desempenho são calculadas na função `analisarDadosPresenca`. Novas fórmulas devem ser inseridas ali para refletir em todos os tipos de auditoria.

---

## 👤 7. Desenvolvedor
**Lucas Alves**
- GitHub: [Lucas19Alves](https://github.com/Lucas19Alves)
- LinkedIn: [lucaas19alves](https://www.linkedin.com/in/lucaas19alves/)
- Portfólio: [Portfolio Lucas Alves](https://portfolio-lucasalves.vercel.app/)

---
*Documentação ampliada e atualizada em 27/11/2026. Manual de uso com imagens: `docs/manual-dashboard-loja.pdf`.*

# Integração automática com o RUB: o que é possível

Levantamento feito em 26/11/2026 numa loja da rede (RUB versão 24.2.24), com uma sessão do RUB aberta no navegador.
Tudo foi testado de verdade e **só com leitura**: nenhuma auditoria, tarefa, etiqueta ou vínculo foi criado ou alterado.

## Conclusão

**Dá para preencher o painel inteiro automaticamente a partir do RUB, com o usuário apenas logado.**
O RUB é um app web que conversa com o servidor por uma API REST em **JSON**. Tudo o que aparece nas telas,
incluindo os itens de cada auditoria, vem em JSON, e as planilhas também podem ser geradas pela mesma API.
Um único script (protótipo em [`scripts/rub-coletor.js`](../scripts/rub-coletor.js)) coletou tudo em **~2,5 minutos**,
e os números bateram com os do próprio RUB.

## Como o RUB funciona por dentro

| Ponto | O que foi visto |
|---|---|
| Endereço | Qualquer um serve: `http://l0<loja>-rub01/vue/` (ex.: `l0101-rub01`) ou o IP. O script usa caminhos relativos, então **não precisa configurar endereço por loja**. |
| API | `POST /rest/program/start/<PROGRAMA>` abre a tela e devolve colunas, filtros e ações; `POST /rest/program/<id>/<página>/data` devolve as linhas em JSON; `POST /rest/program/<id>/<página>/action/<AÇÃO>` executa botões. |
| Login | Cabeçalho `Authorization: Bearer <token>`. O token fica **só na memória da página** e a página o renova num `ping` a cada 5 s, então o script o pega sozinho em até 5 s. O valor no `localStorage` (`jws`) **não** serve. |
| Volume | Um pedido traz quantas linhas quiser (`rowCount`), sem paginação: 11.707 produtos em 23 s. |
| Filtros | Mesmo formato da tela. Operadores: 1 igual, 2 diferente, 3 maior que, 4 menor que, 5 maior ou igual, 6 menor ou igual. Exige a ordenação como texto (`"DATA_HORA_INI desc"`) e a lista de colunas, senão a resposta vem vazia. |
| Planilhas | O botão gera o arquivo e devolve um link `rest/file/<código>/<nome>.xlsx` **de uso único**. Baixar pela API não abre janela de download. |
| CORS | `Access-Control-Allow-Origin: *`, aceitando o cabeçalho de login. |
| CSP | Nenhuma: a página do RUB aceita script carregado de fora (botão de atalho ou extensão). |

## O que o painel usa hoje × de onde vem no RUB

| Dado do painel | Fonte no RUB | Formato | Conferência |
|---|---|---|---|
| **Auditorias de Presença e Ruptura** (itens) | Auditorias de Presença → aba **Todos** de cada auditoria | JSON | 19.014 itens, iguais às 19.014 linhas da planilha |
| **Auditorias de Etiqueta** (itens) | Auditorias de Etiqueta → aba **todos** | JSON | 53 auditorias, 15.757 itens em 3 dias |
| Planilha de itens (formato atual do upload) | Relatório de Itens → **Planilha** (gerada pela API) | .xlsx | Mesmas colunas, incluindo **Custo Ruptura** e **Presença confirmada** |
| **Validades** | Dashboard → quadro Validade → Relatório → **Planilha** | .xlsx | Colunas **idênticas** às que o painel importa (113 itens) |
| **Estoque total** | Produtos, filtro estoque > 0 | JSON | 11.707 = "Em estoque" do RUB |
| **Não vinculados** | Produtos, filtros **Não vinculado + Ativo + Estoque > 0** (os mesmos que a loja usa na tela) | JSON | 0 hoje, igual à tela e ao quadro "Não vinculados" do RUB |

O JSON dos itens tem quase tudo o que a planilha tem (código, produto, situação, usuário, data da leitura, locais,
estoque atual e da leitura, fornecedor, ranking, dias sem venda, última compra). Faltam **Custo Ruptura**
e **Presença confirmada**. Duas saídas: gerar também a planilha de itens (+25 s) ou calcular o custo pelo
`CUSTO` unitário que o cadastro de Produtos já traz.

### Não vinculados (resolvido)
A loja tira a lista na tela **Produtos** com 3 filtros: *Não vinculado* + *Ativo* + *Estoque > 0* (conferido no
pedido que a própria tela envia). Hoje o resultado é **0**, e o RUB mostra o mesmo. As linhas têm as mesmas colunas
que a importação usa (Código, Nome, Estoque, Dias sem venda, Última venda/compra, Classe, Classe raiz, Fornecedor,
Ranking). Os números "96 não vinculados na área de venda" do Dashboard do RUB e "741 com estoque e sem local de pega"
calculados pelos vínculos são outros conceitos; ficam como possíveis alertas extras, não como a lista oficial.

## Dados novos que podem melhorar o painel

Todos foram lidos com sucesso em JSON:

| Dado | Onde | Para que serviria |
|---|---|---|
| **Vínculo produto × local** (15.850) | Locais → produtos de cada local de pega | Mapa real da loja, sugestão de local para não vinculados, achar "lido não pertence" recorrente |
| **Locais** (79, com tipo e setor) | Locais | Mapa da loja e setores sem cadastro manual |
| **Custo unitário, ranking, dias sem venda, última venda/compra** | Produtos | Custo de ruptura em R$, prioridade por giro |
| **Estoque negativo, itens sem venda, ruptura de exposição** | Produtos (filtros prontos) | Novos alertas diários |
| **Estoque por local** (Troca, Reserva, Trânsito, Recall…) | Produtos → extrato / quadro Produtos | Itens parados em troca/trânsito |
| **Validade por produto e local** | Produtos → validade | Detalhe de validade por gôndola |
| **Movimentações internas / MIP** (com motivo e custo, ex.: "LOJA - VENCIMENTO") | Movimentações Internas | Perda em R$ por vencimento cruzada com as validades |
| **Tarefas** (483 mil; 24 mil de Auditoria de Presença) | Tarefas | Quem fez cada auditoria e quando, produtividade, tarefas de validade em aberto |
| **Usuários ativos** (código e nome) | Usuários | Ficha do colaborador com nome oficial; a escala também existe |
| **Números oficiais do Dashboard do RUB** | Dashboard (botão Atualizar de cada quadro) | Conferir se o painel bate com o RUB |
| Dispositivos (coletores: status, usuário, versão) | Dispositivos | Coletor offline ou bloqueado |

## Teste completo do protótipo

Rodado na página logada, com auditorias dos últimos 3 dias e validades dos últimos 30 dias:

| Etapa | Registros | Tempo |
|---|---|---|
| Estoque (produtos com estoque) | 11.707 | 23,4 s |
| Estoque negativo / sem venda / ruptura de exposição | 60 / 61 / 157 | 0,8 s |
| Auditorias + itens em JSON | 107 auditorias, 34.771 itens | 72,0 s |
| Planilha de itens (.xlsx) | 19.014 linhas | 24,7 s |
| Quadros do Dashboard | 4 quadros | 2,3 s |
| Relatório de Validade (.xlsx) | 113 | 0,3 s |
| Locais / usuários / movimentações | 79 / 312 / 1 | 0,3 s |
| Vínculos produto × local | 15.850 | 28,5 s |
| **Total** | | **2 min 38 s** |

Pacote final: 38 MB em JSON, **4 MB compactado** (gzip, 0,7 s).
As auditorias e os vínculos são buscados um por vez. Em paralelo (3 ou 4 de cada vez), o total deve cair para
perto de 1 minuto. No uso diário, só as auditorias novas precisam ser buscadas.

## Como os dados chegam ao painel: opções

Restrição que define tudo: o painel publicado (https, Vercel) **não pode** chamar o RUB direto. O navegador bloqueia
uma página https pedindo dados a um endereço http da rede interna, mesmo com o CORS liberado. Além disso, o painel
guarda os dados no navegador (IndexedDB). Portanto o coletor precisa rodar **dentro da página do RUB** e entregar
o pacote à aba do painel.

| Opção | Como o usuário usa | Prós | Contras |
|---|---|---|---|
| **A. Botão de atalho "Atualizar painel"** (na barra de favoritos) (recomendada) | Loga no RUB e clica no botão de atalho. O botão carrega o coletor hospedado no próprio painel, mostra o progresso e abre o painel já recebendo os dados (`postMessage`). | Nada para instalar; funciona em qualquer loja; atualizar o coletor é só publicar o painel | Criar o favorito uma vez por computador; o painel precisa ser aberto no clique (senão o navegador bloqueia a janela) |
| **B. Favorito + arquivo** | Igual à A, mas baixa um `.json.gz` (4 MB) que é importado no painel | Mais simples de construir; funciona até sem internet no momento | Um passo manual a mais; abre janela de download |
| **C. Extensão do navegador** (própria ou Tampermonkey) | Instala uma vez; atualiza sozinho sempre que o RUB estiver aberto | Totalmente automático com o RUB aberto | Instalação pode ser bloqueada pela política da empresa |
| **D. Coletor agendado sem navegador** (PC da loja) | Um script no Agendador do Windows faz login sozinho e envia para a nuvem (Vercel Blob, como no link por loja) | Sem ninguém abrir nada; base para o painel regional | Precisa guardar usuário/senha de um login do RUB; **login por API ainda não testado**; precisa de um PC sempre ligado |

O fluxo que você imaginou (abre, loga, roda o script e o sistema está preenchido) é exatamente a **opção A**. A **D** é a
evolução natural se um dia quiserem tudo sem ninguém abrir o RUB, e conversa com a ideia do painel regional.

## Segurança e limites

- O coletor **só lê**. As ações de escrita que existem nessas telas e **nunca** são chamadas: Encerrar auditoria,
  Gerar tarefa/etiqueta, Vincular/Desvincular local, Definir local principal, Solicitar validade/vínculo, Cancelar,
  Imprimir etiquetas, Excluir mensagem.
- Usa o login de quem está na tela, com as mesmas permissões. O token **não sai** da página do RUB; só os dados vão para o painel.
- Carga: a coleta completa leva cerca de 2,5 min de consultas. Com apenas as auditorias novas do dia fica bem menor. Vale combinar horários.
- **Confirmar com a TI** se o uso automatizado da API do RUB é permitido.
- Uma atualização do RUB pode mudar nomes de telas ou colunas. O coletor deve conferir as colunas esperadas
  e avisar com clareza quando algo mudar, em vez de importar errado.

## Link do dia: separado

O link do dia (página `/r`, `linkDoDia.js`, `resumoCompartilhado.js`, `ModalLinkDoDia.vue`) ficou **fora** do que vai ao ar,
por proteção de dados. Ele está guardado intacto no ramo local `reserva/link-do-dia-e-rub`. O ramo `integracao-rub`
(a partir da `origin/main`) tem tudo o mais, sem nenhuma referência ao link do dia.

## Implementação (26/11/2026, ramo integracao-rub)

Escolhida a **opção A contínua**: um clique no botão de atalho por dia; depois o coletor continua rodando na aba do RUB e
atualiza o painel a cada 30 minutos enquanto as duas abas estiverem abertas.

### Como funciona
1. **Favorito** (`src/rub/protocolo.js` → `montarFavorito`): abre o painel já no clique (`?rub=1`, janela `painel-rub`) e
   carrega `/rub/coletor.js` do próprio endereço do painel. O botão para arrastar fica no bloco "Atualizar com o RUB" da
   página inicial (`src/components/rub/AtualizarComRub.vue`).
2. **Coletor** (`public/rub/coletor.js`): roda na página do RUB, pega o login da própria página e mostra um quadro com
   "Atualizar agora", "Abrir painel" e "Parar". Só lê; nunca chama ação de escrita.
3. **O painel decide o que buscar** (`src/rub/planejamento.js`): o coletor manda um resumo (auditorias dos últimos 14 dias,
   quadros do Dashboard, loja e versão do RUB); o painel agrupa as auditorias do RUB (uma por local) em dias de auditoria
   (uma por dia e tipo, como no painel) e pede só os dias que mudaram; validades e alertas em todo ciclo; estoque e listas
   que mudam pouco a cada 2 h; lotes e trânsito a cada 6 h (lotes de produtos novos no meio); cadastros a cada 12 h.
   O coletor busca 3 partes ao mesmo tempo (até 4 pedidos ao RUB), as importantes primeiro, e os dias de auditoria em ordem.
4. **Mesma importação das planilhas** (`src/rub/importacao.js`, `src/rub/receptor.js`): itens de auditoria (Relatório de
   Itens), estoque total e não vinculados (planilha da tela Produtos) e validades (Relatório de Validade) chegam como as
   mesmas planilhas do upload manual e passam pelas mesmas funções. As colunas são conferidas antes: se o RUB mudar, o
   painel avisa e não importa.
5. **O RUB prevalece**: a auditoria do mesmo dia e tipo é atualizada com os dados do RUB (SKU = soma de "Com Estoque" das
   auditorias por local; fechada quando todas estão encerradas no RUB). As diferenças ficam em Análise → Divergências
   com o RUB (ver `docs/analise-dados-rub.md` para as causas e a proposta de alinhamento).
6. **Onde aparece** (`src/rub/extras.js` + `src/components/rub/`): Análise → Divergências com o RUB (última aba);
   avisos da atualização na página inicial; Estoque → cartões (falta na gôndola, estoque negativo, sem venda, perdas,
   locais especiais); Vencimentos → cartões (tarefas de validade abertas, perda por vencimento, não confirmadas);
   Auditorias → aba Coletores. Tarefas, usuários, locais e vínculos são guardados sem aparecer em tela.
7. **Validades como a loja tira o relatório**: só "Em risco - Vencidos" e "Em risco - A vencer", do primeiro dia das
   não confirmadas até o último dia do quadro Validade do Dashboard. Relatório pequeno: vem em todo ciclo.
8. **Status de cada item** durante a atualização (Auditorias, Validades, Estoque...: pendente, em andamento, concluído,
   sem acesso, falhou), no quadro do RUB, no aviso de andamento e na página inicial.
9. **Sem acesso**: usuário do RUB que não abre alguma tela recebe o aviso do que não foi atualizado.
10. **Primeiro acesso** (`PrimeiroAcesso.vue`): número da loja, tema e o botão na barra de favoritos, em três páginas que
    não dá para fechar; só aparece num navegador sem dados.
11. **Cancelamento de auditoria** (`cancelarAuditoria` e `reativarAuditoria` no store, `ModalCancelarAuditoria.vue`): só os
    motivos Problema sistêmico, Alinhado com liderança e Falta de equipe; fica no histórico e sai de todos os resultados
    (`auditoriasValidas`); o RUB não desfaz um cancelamento.
12. **Outras abas do painel** abertas no mesmo computador recarregam os dados ao fim de cada atualização.

### Testar localmente
- Rodar `npm run dev` e abrir `http://localhost:5173` no Chrome ou Edge: o botão do bloco "Atualizar com o RUB" já aponta
  para o endereço local. Arrastar para a barra de favoritos, abrir o RUB, entrar e clicar.
- Para navegadores embutidos que abrem janelas novas na mesma aba há o modo de teste `?rubteste` (só no
  `npm run dev`), em que o painel aceita estar num quadro dentro da página do RUB.


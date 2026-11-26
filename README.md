# 📊 Dashboard Loja - Gestão de Auditoria e Vencimentos

O **Dashboard Loja** é uma solução web moderna e robusta desenvolvida para otimizar processos operacionais em lojas de varejo. Focado em **Auditorias de Estoque** e **Controle de Validades**, o projeto transforma os dados do **RUB** (o sistema da loja) em dashboards interativos e acionáveis: com um clique num botão da barra de favoritos, o painel se preenche sozinho e continua se atualizando a cada 30 minutos.

📘 **Manual de uso com imagens e exemplos:** [docs/manual-dashboard-loja.pdf](./docs/manual-dashboard-loja.pdf)

![Vue.js](https://img.shields.io/badge/Vue.js-35495E?style=for-the-badge&logo=vuedotjs&logoColor=4FC08D)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Dexie.js](https://img.shields.io/badge/Dexie.js-IndexedDB-blue?style=for-the-badge)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)

---

## 🚀 Principais Funcionalidades

### 🔄 Atualização pelo RUB
- Botão **Atualizar painel** na barra de favoritos: abre o painel e traz auditorias, estoque, validades em risco, não vinculados, perdas, tarefas e coletores direto do RUB, só lendo (nada é alterado lá).
- Atualização contínua a cada 30 minutos enquanto o RUB e o painel ficam abertos.
- Contagem das auditorias igual ao índice do RUB (produto em cada local) e aba **Divergências com o RUB** na Análise.
- Avisos quando o usuário do RUB não tem acesso a alguma tela.

### 🧭 Primeiro acesso guiado
- Loja, tema, **backup automático** e o botão do RUB configurados em quatro passos, antes de começar.

### 📅 Calendário Semanal de Auditorias
- Navegação horizontal entre semanas.
- Planejamento automático de tipos de auditoria (Etiqueta, Presença, Ruptura).
- Identificação visual de pendências e metas alcançadas por dia.

### 🔍 Auditoria Inteligente
- **Processamento de Planilhas**: Importação e tratamento automático de arquivos Excel/CSV.
- **Detecção de Ruptura**: Algoritmo que cruza dados de falta de presença com estoque positivo no sistema.
- **Análise Multidimensional**: Filtros por Setor, Local, Fornecedor e Usuário.
- **Cancelamento**: auditoria cancelada (Problema sistêmico, Alinhado com liderança ou Falta de equipe) fica no histórico e sai de todos os resultados.

### 🍎 Controle de Vencimentos
- Monitoramento de prazos de validade com classificação por urgência (Vencidos, Hoje, 3 dias, Futuro).
- Visão por Setor para facilitar a conferência física.
- Suporte para impressão de listas de conferência.

### 💾 Persistência e Segurança
- **IndexedDB**: Armazenamento local de alta performance usando Dexie.js.
- **Privacidade**: Todos os dados permanecem no navegador do usuário.
- **Backup compacto e compatível**: formato colunar sem perda (~6x menor) com Gzip, importação dos backups antigos (v1 e v2) do Dashboard Loja e migração automática dos backups regionais baseados em sessões.
- **Modo offline**: Instalação como PWA e acesso ao painel mesmo sem conexão após o primeiro carregamento.

---

## 🛠️ Tecnologias Utilizadas

- **Framework**: [Vue 3 (Composition API)](https://vuejs.org/)
- **Store**: [Pinia](https://pinia.vuejs.org/)
- **Roteamento**: [Vue Router 4](https://router.vuejs.org/)
- **Estilização**: [Tailwind CSS](https://tailwindcss.com/)
- **Banco de Dados**: [Dexie.js](https://dexie.org/)
- **Manipulação de Excel**: [SheetJS (XLSX)](https://sheetjs.com/)
- **Build Tool**: [Vite](https://vitejs.dev/)

---

## 📦 Como Instalar e Rodar

1. **Clone o repositório**
   ```bash
   git clone https://github.com/Lucas19Alves/dashboard-ti.git
   ```

2. **Instale as dependências**
   ```bash
   cd dashboard-ti
   npm install
   ```

3. **Inicie o servidor de desenvolvimento**
   ```bash
   npm run dev
   ```

4. **Acesse no navegador**
   ```
   http://localhost:5173
   ```

5. **Dados de demonstração (opcional)**
   Abra `http://localhost:5173/?demo` para gerar 8 semanas de auditorias, validades e itens não vinculados fictícios (`src/dev/demo.js`). Apaga os dados deste navegador e só funciona no `npm run dev`.

---

## 📖 Documentação Técnica

Para detalhes aprofundados sobre a arquitetura, algoritmos de detecção e manutenção do sistema, consulte a [Documentação Completa](./DOCUMENTATION.md).

---

## 👤 Desenvolvedor

**Lucas Alves**
- [GitHub](https://github.com/Lucas19Alves)
- [LinkedIn](https://www.linkedin.com/in/lucaas19alves/)
- [Portfólio](https://portfolio-lucasalves.vercel.app/)

---
*Desenvolvido para transformar dados em decisões operacionais eficientes.*

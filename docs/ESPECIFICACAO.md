# Especificação Completa — Meu Bolso

> Documento de referência permanente do projeto. Leia junto com `AGENTS.md` e `docs/TAREFAS.md` no início de toda nova conversa.

## MISSÃO
Construir o **"Meu Bolso"**, um sistema web de gestão e planejamento financeiro, em português do Brasil, funcional, com banco de dados real, login e pronto para publicar.

- **Repositório:** https://github.com/saviocsta/gerenciamento-financeiro

---

## REGRAS
- Nada de telas falsas, funções simuladas, trechos omitidos ou "TODO" no que for entregue.
- Valores em centavos (inteiros); fuso `America/Sao_Paulo`.
- Todo cálculo financeiro em código testado; a IA só interpreta resultados.
- Segredos apenas em variáveis de ambiente.
- Não declare algo pronto sem ter executado os testes e conferido no navegador.
- Pergunte antes de apagar arquivos, alterar o banco de produção, instalar serviços pagos ou publicar.

---

## TECNOLOGIAS
- **Stack principal:** Next.js com TypeScript, Tailwind CSS, Supabase (PostgreSQL, Auth, Edge Functions, Storage), Framer Motion, Zod, Recharts, PWA, Vitest, Playwright e Vercel.
- Usar versões estáveis atuais.
- Justificar qualquer troca antes de fazê-la.
- **Bibliotecas auxiliares aprovadas no plano:** `lucide-react` (ícones), `exceljs` (XLSX), `papaparse` (CSV), parser OFX próprio e testado, `jspdf` + `jspdf-autotable` (PDF), `@dnd-kit/core` + `@dnd-kit/sortable` (reordenação acessível) e `cmdk` (paleta de comandos `Ctrl/Cmd+K`).

---

## FUNCIONALIDADES

### Login e conta
- E-mail e senha, Google, confirmação de e-mail, recuperação de senha, sair de todos os dispositivos, perfil, exportar dados e excluir conta.
- Row Level Security (RLS) em todas as tabelas.

### Vários planejamentos
- Planejamentos ilimitados e totalmente independentes (pagamentos, saldo, lançamentos, categorias, metas, parcelas, previsões e chat).
- Criar, renomear, duplicar, arquivar, excluir, escolher cor e ícone, trocar rapidamente e comparar dois lado a lado.

### Pagamentos
- Mensal, quinzenal, semanal ou personalizado.
- Dia fixo, antecipação se não for útil, N-ésimo dia útil com ou sem sábado, adiamento se cair no sábado.
- Feriados nacionais e locais.
- Ajuste por mês, mudança de valores, meses sem salário, 13º, férias, saque-aniversário e renda extra.
- Visão entre pagamentos: saldo inicial, entradas, saídas, sobra e valor disponível por dia.

### Lançamentos
- Únicos, recorrentes e parcelados (até 420), com status pago ou pendente, marcação de obrigatório, observação, busca, filtros, edição em massa, editar ou excluir "só este", "este e os próximos" ou "todos", desfazer, refazer e lixeira.

### Categorias e cartões
- Padrão: Alimentação, Moradia, Transporte, Contas, Cartão de crédito, Empréstimo, Saúde, Lazer, Compras, Educação, Guardado e Outros.
- Criar, renomear, reordenar, mesclar, excluir, cor, ícone e limite mensal com alerta em 80%.
- Cartões com limite, fechamento, vencimento e fatura.

### Planejamento
- Saldo positivo ou negativo passa para o mês seguinte.
- Saldo inicial por data.
- Previsão até qualquer data ou até a última parcela.
- Metas, simulador "e se?", alerta de saldo negativo e visões em painel, lista, calendário e tabela editável.

### IA
- Análise e chat por planejamento, sugestões de economia com valores e categorização que aprende com correções.
- Chave somente no servidor, limite de uso, confirmação antes de alterar dados, sistema funcionando mesmo sem IA e sem recomendar investimentos.

### Importar e exportar
- Importar XLSX, CSV, OFX e backup JSON; reconhecer listas e meses em colunas; mapear colunas; ignorar totais; detectar duplicados; prévia editável; confirmar e desfazer.
- Exportar XLSX, CSV, PDF e JSON por planejamento, período e categoria.

### Teclado
- `←` `→` mês; `↑` `↓` itens; `Enter` abre; `Esc` fecha; `Espaço` seleciona; `N` novo; `E` edita; `Delete` exclui com confirmação; `D` duplica; `O` obrigatório; `1` a `5` abre Início, Lançamentos, Planejar, Relatórios e IA; `P` troca planejamento; `/` busca; `Ctrl/Cmd+K` paleta; `Ctrl/Cmd+Z` desfaz; `Ctrl/Cmd+Shift+Z` refaz; `Ctrl/Cmd+S` salva; `?` mostra atalhos.
- Ignorar atalhos durante digitação, permitir personalizar e desativar.

### Design
- Celular em primeiro lugar, tema claro, escuro e automático, cor personalizável, animações de 150 a 300 ms respeitando movimento reduzido, blocos reorganizáveis, gestos, acessibilidade WCAG AA, estados de carregamento, vazio, erro e sucesso, e tutorial curto.

---

## BANCO, SEGURANÇA E LANÇAMENTO
- Tabelas para perfis (`profiles`), planejamentos (`plans`), pagamentos (`pay_schedules`, `pay_events`), feriados (`holidays`), categorias (`categories`), cartões (`credit_cards`, `credit_card_statements`), lançamentos (`transactions`), recorrências e parcelas (`recurrences`), metas (`goals`), orçamentos (`budgets`), importações (`import_batches`), histórico (`audit_history`) e conversas/regras/uso de IA (`ai_conversations`, `ai_messages`, `ai_categorization_rules`, `ai_usage_logs`), com migrações, índices e chaves estrangeiras.
- LGPD, modelos de privacidade e termos para revisão, validação no servidor, limite de requisições e proteção contra XSS, CSRF, injeção e arquivos maliciosos.
- Nunca pedir senha de banco nem dados completos de cartão.
- Salvamento automático, aviso sem conexão, sincronização, backups, página inicial, 404, ícones e metadados.
- `README.md` e `.env.example`.

---

## TESTES
- Unitários para cálculos (dias úteis, parcelas, saldo e previsão).
- Integração para permissões (um usuário não acessa dados de outro via RLS).
- Ponta a ponta (Playwright).
- Usar o navegador integrado para testar em tamanho de celular e computador e mostrar capturas como evidência.

---

## GIT
- Não sobrescreva o que já existe; nunca use force push nem reescreva o histórico.
- Uma branch por etapa, commits pequenos em português e pull request para aprovação.
- Nunca envie `.env`, chaves, planilhas ou dados pessoais.
- GitHub Actions com lint, testes e build.
- Se faltar autorização no GitHub, explique como resolver; não finja que enviou.

---

## ETAPAS E PUBLICAÇÃO ANTECIPADA
1. Base, banco e login *(inclui primeira versão publicada na Vercel com banco e login funcionando)*
2. Planejamentos
3. Pagamentos, categorias e lançamentos
4. Parcelas, saldo e previsões
5. Importação e exportação
6. IA
7. Teclado, design e animações
8. Segurança, testes, PWA e publicação *(obrigatório concluir antes de divulgar para outras pessoas)*

Ao fim de cada etapa: testar, corrigir, atualizar `docs/TAREFAS.md`, abrir o pull request, gerar prévia na Vercel para validação, informar o que funciona e o que falta e **PARAR até aprovação** (atualizando o site principal somente depois da aprovação).

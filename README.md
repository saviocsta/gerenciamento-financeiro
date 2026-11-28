# Meu Bolso

Sistema web completo de gestão e planejamento financeiro pessoal em português do Brasil, construído com Next.js 16 (App Router), React 19, TypeScript estrito, Tailwind CSS 4 e Supabase (PostgreSQL + Auth + RLS).

## Principais Funcionalidades (Etapas 0 a 8)
- **Autenticação e Conta (`/entrar`, `/cadastro`, `/conta`):** login com e-mail/senha e Google OAuth, recuperação de senha, tema claro/escuro/automático, cor personalizável (contraste WCAG AA automático), movimento reduzido, encerrar todas as sessões, portabilidade JSON e exclusão definitiva.
- **Múltiplos Planejamentos (`/planejamentos`, `/planejamentos/comparar`):** planejamentos 100% independentes (criar, duplicar, arquivar, restaurar, excluir com confirmação, comparar lado a lado).
- **Pagamentos e Dias Úteis (`/pagamentos`, `/inicio`):** feriados nacionais e locais, N-ésimo dia útil com ou sem sábado, antecipação/adiamento, 13º, férias, saque-aniversário, mês sem salário e visão entre pagamentos com valor disponível por dia.
- **Categorias, Cartões e Lançamentos (`/categorias`, `/lancamentos`):** 12 categorias padrão, limites mensais com alerta em 80%, cartões com fatura por competência, lançamentos únicos/recorrentes, edição em massa, desfazer/refazer no banco e lixeira.
- **Parcelas, Metas e Previsões (`/planejar`):** parcelamentos de até 420x em centavos exatos, edição/exclusão em série, rolagem automática de saldo positivo/negativo, gráfico Recharts, simulador "e se?", calendário, tabela editável inline e metas.
- **Relatórios, Importação e Exportação (`/relatorios`):** gráficos por mês e categoria; importação de XLSX, CSV, OFX e backup JSON (detecta lista ou meses em colunas, ignora totais, detecta duplicados, prévia editável e desfazer importação); exportação em XLSX, CSV, PDF e JSON com proteção contra formula injection.
- **Assistente de IA (`/ia`):** chat isolado por planejamento usando apenas resultados pré-calculados pelo motor financeiro, sugestões concretas de economia em R$, categorização que aprende com correções, confirmação explícita antes de alterar dados, bloqueio de recomendações de investimentos e funcionamento 100% sem chave externa.
- **Produtividade, Acessibilidade, Segurança e PWA:** atalhos de teclado personalizáveis (`1–5`, `Ctrl/Cmd+K`, `?`, `N`, `E`, `Delete`, `D`, `O`, `P`, `/`, setas, `Ctrl/Cmd+Z/Shift+Z/S`), blocos reorganizáveis em `/inicio`, tutorial rápido, headers `CSP`/`HSTS`, rate limiting, proteção CSRF, páginas `/privacidade` e `/termos` (modelos LGPD) e PWA instalável com aviso offline.

## Como rodar localmente

1. **Instale as dependências:**
   ```bash
   npm ci
   ```
2. **Configure as variáveis de ambiente:**
   Copie `.env.example` para `.env.local` e preencha as chaves do projeto Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). Opcionalmente configure `GEMINI_API_KEY` ou `OPENAI_API_KEY` (somente no servidor).
3. **Aplique as migrations SQL:**
   Execute os arquivos em `supabase/migrations/` no banco PostgreSQL do Supabase.
4. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```

## Comandos úteis
- `npm run dev` — servidor de desenvolvimento
- `npm run build` — build de produção
- `npm run typecheck` — verificação TypeScript
- `npm run lint` — verificação ESLint
- `npm run test:unit` — testes unitários (Vitest)
- `npm run test:e2e` — testes ponta a ponta (Playwright)

## Documentação
- `AGENTS.md` — regras permanentes de engenharia e Git
- `docs/ESPECIFICACAO.md` — especificação completa
- `docs/TAREFAS.md` — acompanhamento das etapas 0 a 8
- `docs/PRIVACIDADE.md` e `docs/TERMOS.md` — modelos jurídicos LGPD para revisão

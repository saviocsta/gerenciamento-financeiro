# Tarefas e Acompanhamento das Etapas — Meu Bolso

Legenda de status:
- `[ ]` Pendente
- `[~]` Em andamento
- `[x]` Concluído (testado e PR aberto/aprovado)

---

## Etapa 0 — Documentação Base
- **Status:** `[x]` Concluída e mesclada na `main` (PR #1)
- **Branch:** `docs/etapa-0-documentacao-base`
- **Checklist:**
  - [x] Inspecionar repositório, branch, remoto e histórico Git
  - [x] Apresentar plano de implementação e obter aprovação
  - [x] Criar `AGENTS.md` com regras permanentes resumidas
  - [x] Criar `docs/ESPECIFICACAO.md` com a especificação completa
  - [x] Criar `docs/TAREFAS.md` com acompanhamento das etapas
  - [x] Merge do PR #1 após aprovação

---

## Etapa 1 — Base, Banco, Login e Publicação Antecipada
- **Status:** `[x]` Concluída e mesclada na `main` (PR #2)
- **Branch:** `feat/etapa-1-base-banco-login`
- **Ambiente publicado (Vercel):** https://meu-bolso-sigma-five.vercel.app
- **Banco de dados (Supabase):** projeto `meu-bolso` (`sa-east-1`, São Paulo)
- **Checklist:**
  - [x] Instalar Node.js LTS (`v26.13.1`) e inicializar Next.js 16 + TypeScript + Tailwind CSS + Zod + Vitest + Playwright
  - [x] Configurar `.env.example`, `README.md` inicial e GitHub Actions (`ci.yml` com typecheck, lint, testes e build — verde)
  - [x] Criar e aplicar migration inicial do Supabase (`profiles`, schema privado `private`, triggers e RLS — 0 alertas nos Advisors)
  - [x] Implementar autenticação completa (e-mail/senha, Google OAuth, confirmação de e-mail, recuperação/redefinição de senha, sair deste dispositivo e sair de todos os dispositivos)
  - [x] Implementar página de perfil (nome, tema, cor, movimento reduzido, atalhos), exportação dos dados da conta (JSON) e exclusão definitiva de conta
  - [x] Criar página inicial pública, manifest PWA inicial e página 404 personalizada
  - [x] Executar testes unitários (16/16), teste real de isolamento RLS no PostgreSQL (6/6) e verificação visual no navegador em computador e celular
  - [x] Publicar primeira versão funcional na Vercel com Supabase conectado e abrir PR para aprovação
  - [x] Configurações nos painéis concluídas: `SUPABASE_SERVICE_ROLE_KEY` na Vercel, URLs de redirecionamento e provedor Google OAuth ativados no Supabase
  - [x] Merge do PR #2 após aprovação

---

## Etapa 2 — Vários Planejamentos
- **Status:** `[x]` Concluída, mesclada na `main` (PR #3) e publicada em produção
- **Branch:** `feat/etapa-2-planejamentos`
- **Checklist:**
  - [x] Migration de `plans` e `profiles.active_plan_id` com isolamento total por `user_id`, RLS e trigger de posse (6/6 testes reais no PostgreSQL)
  - [x] Criar, editar/renomear, duplicar, arquivar/restaurar, excluir com confirmação, escolher cor e ícone, e definir saldo inicial por data
  - [x] Seletor rápido de planejamento no cabeçalho (desktop e celular)
  - [x] Comparador lado a lado de dois planejamentos com cálculo determinístico de diferença em centavos
  - [x] Exportação da conta (`/api/account/export`) atualizada para incluir os planejamentos
  - [x] Testes unitários (22/22), isolamento RLS e verificação visual na prévia da Vercel em computador e celular + PR aberto
  - [x] Merge do PR #3 e atualização da produção após aprovação

---

## Etapa 3 — Pagamentos, Categorias, Cartões e Lançamentos
- **Status:** `[x]` Concluída e mesclada na `main` (PR #4)
- **Branch:** `feat/etapa-3-pagamentos-categorias-lancamentos`
- **Checklist:**
  - [x] Migration das 8 tabelas (`holidays`, `pay_schedules`, `pay_events`, `categories`, `credit_cards`, `recurrences`, `transactions`, `audit_history`) com RLS estrito e seed automático das 12 categorias padrão (5/5 testes RLS reais no PostgreSQL)
  - [x] Motor de dias úteis (`business-days.ts`) com feriados nacionais (fixos + móveis) e locais, sábado útil/não útil, antecipação e adiamento (coberto por testes unitários)
  - [x] Agenda de pagamentos (mensal, quinzenal, semanal, personalizado; ajustes mensais, mês sem salário, 13º, férias, saque-aniversário e renda extra)
  - [x] Visão entre pagamentos (saldo inicial, entradas, saídas, sobra e valor disponível por dia) em `/inicio` e `/pagamentos`
  - [x] 12 categorias padrão + CRUD completo (criar, renomear, reordenar, mesclar, excluir, cor, ícone, limite mensal com alerta em 80%)
  - [x] Cartões de crédito (limite, fechamento, vencimento e fatura por competência)
  - [x] Lançamentos únicos e recorrentes (pago/pendente, obrigatório, observação, busca, filtros, edição em massa, desfazer/refazer no banco e lixeira)
  - [x] Testes unitários (32/32), isolamento RLS e verificação visual na prévia da Vercel em computador e celular + PR #4 mesclado

---

## Etapa 4 — Parcelas, Saldo, Metas e Previsões
- **Status:** `[x]` Concluída (PR #5)
- **Branch:** `feat/etapa-4-parcelas-saldo-previsoes`
- **Checklist:**
  - [x] Migration de `goals` e `scenarios` com RLS estrito
  - [x] Parcelamentos (até 420 parcelas) com divisão exata em centavos (`installments.ts`)
  - [x] Edição e exclusão em série ("só este", "este e os próximos" ou "todos")
  - [x] Rolagem automática de saldo positivo ou negativo para o mês seguinte e saldo inicial por data
  - [x] Previsão até qualquer data ou até a última parcela com gráfico Recharts e alerta de saldo negativo
  - [x] Metas financeiras com progresso/aportes e simulador "e se?"
  - [x] Visões completas em painel (`/inicio`), lista (`/lancamentos`), calendário e tabela editável (`/planejar`)
  - [x] Testes unitários (37/37) + CI + PR mesclado

---

## Etapa 5 — Importação e Exportação
- **Status:** `[x]` Concluída (PR #6)
- **Branch:** `feat/etapa-5-importacao-exportacao`
- **Checklist:**
  - [x] Migration de `import_batches` e colunas `import_batch_id` / `dedup_hash` com RLS estrito
  - [x] Importação de XLSX, CSV, OFX e backup JSON com limite de 5 MB e validação de assinatura
  - [x] Reconhecimento de listas e meses em colunas, mapeamento de colunas e remoção automática de linhas de total
  - [x] Detecção de duplicados, prévia editável inline, confirmação e desfazer importação
  - [x] Exportação em XLSX, CSV, PDF e JSON filtrável por planejamento, período e categoria + proteção contra injeção de fórmulas
  - [x] Gráficos de receitas/despesas e categorias em `/relatorios` + testes unitários + CI + PR mesclado

---

## Etapa 6 — Inteligência Artificial
- **Status:** `[x]` Concluída (PR #7)
- **Branch:** `feat/etapa-6-ia`
- **Checklist:**
  - [x] Migration de `ai_conversations`, `ai_messages`, `ai_categorization_rules` e `ai_usage_logs` com RLS estrito
  - [x] Análise e chat isolados por planejamento usando somente resultados pré-calculados em centavos pelo motor financeiro
  - [x] Sugestões concretas de economia com valores reais em R$ e categorização inteligente que aprende com correções
  - [x] Chaves de IA apenas no servidor (`GEMINI_API_KEY` / `OPENAI_API_KEY`), limite mensal por usuário e bloqueio determinístico de recomendações de investimento
  - [x] Confirmação explícita do usuário antes de alterar dados e funcionamento 100% completo sem IA externa configurada
  - [x] Testes unitários + CI + PR mesclado

---

## Etapa 7 — Teclado, Design e Animações
- **Status:** `[x]` Concluída (PR #8)
- **Branch:** `feat/etapa-7-teclado-design-animacoes`
- **Checklist:**
  - [x] Atalhos completos (`← →`, `↑ ↓`, `Enter`, `Esc`, `Espaço`, `N`, `E`, `Delete`, `D`, `O`, `1–5`, `P`, `/`, `Ctrl/Cmd+K`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl/Cmd+S`, `?`)
  - [x] Ignorar atalhos em campos de texto + personalização persistida no perfil e desativação global
  - [x] Tema claro, escuro e automático + cor personalizável com contraste WCAG AA automático
  - [x] Animações sutis (200 ms) respeitando movimento reduzido e blocos reorganizáveis em `/inicio` (`@dnd-kit`)
  - [x] Estados de carregamento (`loading.tsx`), erro (`error.tsx`), vazio/sucesso e tutorial curto interativo
  - [x] Testes unitários + CI + PR mesclado

---

## Etapa 8 — Segurança, Testes, PWA e Publicação Final
- **Status:** `[x]` Concluída (PR #9)
- **Branch:** `feat/etapa-8-seguranca-pwa-lancamento`
- **Checklist:**
  - [x] Endurecimento de segurança: headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`), rate limiting por janela deslizante, proteção CSRF same-origin, validação rigorosa de arquivos e 4 índices FK (0 alertas de Performance/RLS nos Supabase Advisors)
  - [x] Modelos de Política de Privacidade (LGPD) e Termos de Uso (`docs/PRIVACIDADE.md`, `docs/TERMOS.md`, `/privacidade`, `/termos`) + links no cadastro, rodapé e tela Conta
  - [x] PWA completo: manifest com ícones SVG/maskable e atalhos, Service Worker seguro (`/sw.js`), aviso offline/reconexão com sincronização automática e metadados OpenGraph/Apple Web App
  - [x] Suíte completa de testes (52 testes unitários + RLS real no PostgreSQL + E2E desktop e celular) com evidências
  - [x] Publicação completa na Vercel para revisão final do usuário

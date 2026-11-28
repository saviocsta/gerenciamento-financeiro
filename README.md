# Meu Bolso

Sistema web de gestão e planejamento financeiro pessoal em português do Brasil, construído com Next.js, TypeScript, Tailwind CSS e Supabase (PostgreSQL + Auth + RLS).

## Princípios do Projeto
- **Precisão monetária:** todos os valores em centavos (inteiros), sem ponto flutuante.
- **Fuso horário:** `America/Sao_Paulo` em todas as datas e projeções.
- **Segurança e privacidade:** Row Level Security (RLS) obrigatório em todas as tabelas, validação no servidor com Zod e segredos exclusivamente em variáveis de ambiente.
- **Cálculos determinísticos:** toda regra financeira vive em código puro testado (`src/lib/finance/`).

## Tecnologias
- Next.js (App Router) + React + TypeScript estrito
- Tailwind CSS + Framer Motion + Lucide Icons
- Supabase (PostgreSQL, Auth, Edge Functions e Storage)
- Zod, Vitest, Testing Library e Playwright
- Deploy contínuo na Vercel + CI via GitHub Actions

## Como rodar localmente

1. **Instale as dependências:**
   ```bash
   npm ci
   ```
2. **Configure as variáveis de ambiente:**
   Copie `.env.example` para `.env.local` e preencha com as chaves do seu projeto Supabase:
   ```bash
   cp .env.example .env.local
   ```
3. **Aplique as migrations SQL no Supabase:**
   Execute os arquivos em `supabase/migrations/` no banco PostgreSQL do projeto.
4. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
   Acesse [http://localhost:3000](http://localhost:3000).

## Comandos úteis

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento Next.js |
| `npm run build` | Build de produção |
| `npm run typecheck` | Verificação de tipos TypeScript |
| `npm run lint` | Verificação ESLint |
| `npm run test:unit` | Testes unitários (Vitest) |
| `npm run test:integration` | Testes de integração e isolamento RLS (requer Supabase configurado) |
| `npm run test:e2e` | Testes ponta a ponta (Playwright em desktop e celular) |

## Documentação interna
- `AGENTS.md` — regras permanentes de engenharia e Git
- `docs/ESPECIFICACAO.md` — especificação completa do sistema
- `docs/TAREFAS.md` — acompanhamento de cada etapa (Etapa 0 a Etapa 8)

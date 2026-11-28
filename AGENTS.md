# AGENTS.md — Regras Permanentes do Projeto Meu Bolso

> **Obrigatório em toda nova conversa:** antes de agir, leia `AGENTS.md`, `docs/ESPECIFICACAO.md` e `docs/TAREFAS.md`.

## Regras de Engenharia e Produto
- **Idioma:** toda a interface, documentação, commits, PRs e comunicação devem estar em **português do Brasil (pt-BR)**.
- **Zero simulações ou atalhos:** nada de telas falsas, funções simuladas, trechos omitidos ou comentários `TODO` no que for entregue.
- **Precisão financeira:** todos os valores monetários devem ser armazenados e calculados em **centavos (inteiros)**; fuso horário padrão **`America/Sao_Paulo`**.
- **Cálculo determinístico:** todo cálculo financeiro deve viver em código testado (`src/lib/finance/`); a IA apenas interpreta resultados já calculados, nunca calcula sozinha, nunca recomenda investimentos e exige confirmação antes de alterar dados.
- **Segredos e segurança:** segredos apenas em variáveis de ambiente; Row Level Security (RLS) obrigatório em todas as tabelas; validação no servidor; nunca pedir senha de banco nem dados completos de cartão.
- **Definição de pronto:** não declarar nada pronto sem executar os testes (unitários, integração e E2E conforme a etapa) e conferir visualmente no navegador (celular e computador) com capturas de evidência.
- **Aprovação prévia obrigatória:** sempre perguntar antes de apagar arquivos, alterar o banco de produção, instalar serviços pagos ou publicar/atualizar o ambiente principal.

## Regras de Git e Fluxo de Entregas
- **Integridade do histórico:** não sobrescreva o que já existe; nunca use `force push` nem reescreva o histórico.
- **Branches e PRs:** uma branch por etapa, commits pequenos e claros em português, e Pull Request aberto para aprovação antes do merge na `main`.
- **Higiene de repositório:** nunca commitar `.env`, chaves, segredos, planilhas ou dados pessoais.
- **CI/CD:** manter GitHub Actions validando lint, testes e build; gerar prévia na Vercel a cada etapa e atualizar o site principal somente após aprovação.
- **Transparência no GitHub:** se faltar autorização/escopo no GitHub, explicar exatamente como resolver — nunca fingir que enviou.
- **Ritmo por etapa:** ao fim de cada etapa, testar, corrigir, atualizar `docs/TAREFAS.md`, abrir o PR, informar o que funciona e o que falta e **PARAR até aprovação explícita**.

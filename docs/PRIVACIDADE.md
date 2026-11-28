# Política de Privacidade — Meu Bolso

> **Aviso importante:** Este documento é um **modelo inicial elaborado para revisão jurídica** antes da divulgação pública do aplicativo em escala comercial.

**Última atualização:** 28 de novembro de 2026

## 1. Quem somos e qual a finalidade do Meu Bolso
O **Meu Bolso** é uma aplicação web de organização e planejamento financeiro pessoal em português do Brasil. Tratamos seus dados pessoais estritamente para viabilizar o funcionamento da plataforma, em conformidade com a Lei Geral de Proteção de Dados Pessoais (**LGPD — Lei nº 13.709/2018**).

## 2. Quais dados coletamos
- **Dados de identificação e conta:** nome, endereço de e-mail e identificador de autenticação (e-mail/senha ou login via Google OAuth).
- **Preferências da interface:** tema (claro, escuro ou automático), cor de destaque, preferência de movimento reduzido, ordem dos blocos do painel e atalhos de teclado.
- **Dados financeiros inseridos voluntariamente por você:** planejamentos, saldo inicial, regras de pagamento, categorias, limites mensais, cartões (apenas nome, limite, dia de fechamento, vencimento e últimos 4 dígitos opcionais), lançamentos, parcelas, metas e arquivos importados.
- **Histórico de interações com o Assistente IA:** mensagens e regras de categorização aprendidas, isoladas por planejamento.

### O que NUNCA solicitamos
- Senhas bancárias ou credenciais de internet banking.
- Número completo de cartão de crédito, código de segurança (CVV) ou senha de cartão.

## 3. Como protegemos seus dados
- **Isolamento no banco de dados (Row Level Security — RLS):** cada usuário acessa exclusivamente os seus próprios registros no PostgreSQL.
- **Criptografia em trânsito (HTTPS/TLS)** e cabeçalhos de segurança (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`).
- **Segredos apenas no servidor:** chaves administrativas e eventuais chaves de IA jamais são expostas ao navegador.
- **Minimização e validação:** todas as entradas e arquivos importados são validados no servidor antes da gravação.

## 4. Seus direitos segundo a LGPD (Art. 18)
Você pode exercer seus direitos diretamente dentro da tela **Conta** (`/conta`):
1. **Acesso e correção:** visualizar e atualizar seus dados a qualquer momento.
2. **Portabilidade:** exportar uma cópia completa dos seus dados em formato estruturado JSON (`/api/account/export`), além de relatórios em XLSX, CSV e PDF.
3. **Controle de sessões:** encerrar a sessão no dispositivo atual ou em todos os dispositivos simultaneamente.
4. **Eliminação definitiva:** excluir permanentemente sua conta e todos os dados vinculados mediante confirmação explícita, revogando todas as sessões ativas.

## 5. Inteligência Artificial e limites de responsabilidade
O assistente de IA do Meu Bolso funciona sobre números previamente calculados pelo motor financeiro determinístico do seu planejamento ativo. Quando configurado um provedor externo no servidor, apenas resumos agregados do planejamento ativo são enviados para geração de texto. O Meu Bolso **não presta consultoria nem faz recomendações de investimentos**.

## 6. Contato do encarregado de dados
Para dúvidas sobre privacidade, segurança ou exercício de direitos previstos na LGPD, utilize o canal de contato informado pelo controlador do serviço antes da publicação pública.

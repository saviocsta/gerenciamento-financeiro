-- Fase 2: Contas bancárias, faturas de cartão de crédito, teto pessoal,
-- formas de pagamento, transferências entre contas e pagamento de fatura sem duplicidade.
--
-- Regras aplicadas:
-- - Todos os valores monetários em centavos inteiros (bigint)
-- - Datas civis em DATE no fuso America/Sao_Paulo
-- - RLS obrigatório em todas as tabelas com verificação de posse (user_id + plan_id)
-- - Índices em todas as chaves estrangeiras e colunas de filtragem frequente
-- - Compatível 100% com dados legados (colunas novas em transactions e credit_cards são opcionais ou com default seguro)

-- 1. CONTAS BANCÁRIAS / CARTEIRAS
CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  color text NOT NULL DEFAULT '#0F766E' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  initial_balance_cents bigint NOT NULL DEFAULT 0,
  balance_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.accounts IS
  'Contas bancárias e carteiras do planejamento com saldo válido a partir de balance_date (sem somar lançamentos anteriores).';

CREATE INDEX IF NOT EXISTS idx_accounts_plan_active_order
  ON public.accounts (plan_id, is_active, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_accounts_user_id
  ON public.accounts (user_id);

-- 2. TETO PESSOAL OPCIONAL EM CARTÕES DE CRÉDITO
ALTER TABLE public.credit_cards
  ADD COLUMN IF NOT EXISTS personal_limit_cents bigint
  CHECK (personal_limit_cents IS NULL OR personal_limit_cents >= 0);

-- 3. FATURAS DE CARTÃO DE CRÉDITO (status aberta/fechada/paga/atrasada + pagamento total ou parcial)
CREATE TABLE IF NOT EXISTS public.credit_card_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  credit_card_id uuid NOT NULL REFERENCES public.credit_cards(id) ON DELETE CASCADE,
  statement_month text NOT NULL CHECK (statement_month ~ '^\d{4}-\d{2}$'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'paid', 'overdue')),
  paid_amount_cents bigint NOT NULL DEFAULT 0 CHECK (paid_amount_cents >= 0),
  paid_at date,
  paid_account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_credit_card_statements_card_month UNIQUE (credit_card_id, statement_month)
);

COMMENT ON TABLE public.credit_card_statements IS
  'Controle de faturas mensais de cartão de crédito, pagamentos totais/parciais e conta utilizada na quitação.';

CREATE INDEX IF NOT EXISTS idx_cc_statements_plan_month
  ON public.credit_card_statements (plan_id, statement_month);
CREATE INDEX IF NOT EXISTS idx_cc_statements_card_id
  ON public.credit_card_statements (credit_card_id);
CREATE INDEX IF NOT EXISTS idx_cc_statements_paid_account_id
  ON public.credit_card_statements (paid_account_id);
CREATE INDEX IF NOT EXISTS idx_cc_statements_user_id
  ON public.credit_card_statements (user_id);

-- 4. COLUNAS DE CONTA, FORMA DE PAGAMENTO, TRANSFERÊNCIA E PAGAMENTO DE FATURA EM LANÇAMENTOS
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'other'
    CHECK (payment_method IN ('pix', 'debit', 'credit', 'cash', 'transfer', 'boleto', 'other')),
  ADD COLUMN IF NOT EXISTS transfer_group_id uuid,
  ADD COLUMN IF NOT EXISTS statement_payment_id uuid REFERENCES public.credit_card_statements(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_account_id
  ON public.transactions (account_id)
  WHERE account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_transfer_group_id
  ON public.transactions (transfer_group_id)
  WHERE transfer_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_statement_payment_id
  ON public.transactions (statement_payment_id)
  WHERE statement_payment_id IS NOT NULL;

-- 5. PRIVILÉGIOS E RLS PARA AS NOVAS TABELAS
REVOKE ALL ON TABLE
  public.accounts,
  public.credit_card_statements
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.accounts,
  public.credit_card_statements
TO authenticated;

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_card_statements ENABLE ROW LEVEL SECURITY;

-- Policies: accounts
CREATE POLICY "accounts_select_own" ON public.accounts FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "accounts_insert_own" ON public.accounts FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );

CREATE POLICY "accounts_update_own" ON public.accounts FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );

CREATE POLICY "accounts_delete_own" ON public.accounts FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: credit_card_statements
CREATE POLICY "credit_card_statements_select_own" ON public.credit_card_statements FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "credit_card_statements_insert_own" ON public.credit_card_statements FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
    AND EXISTS (SELECT 1 FROM public.credit_cards c WHERE c.id = credit_card_id AND c.user_id = (select auth.uid()) AND c.plan_id = plan_id)
  );

CREATE POLICY "credit_card_statements_update_own" ON public.credit_card_statements FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
    AND EXISTS (SELECT 1 FROM public.credit_cards c WHERE c.id = credit_card_id AND c.user_id = (select auth.uid()) AND c.plan_id = plan_id)
  );

CREATE POLICY "credit_card_statements_delete_own" ON public.credit_card_statements FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- 6. TRIGGERS updated_at
CREATE TRIGGER trg_accounts_set_updated_at
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_credit_card_statements_set_updated_at
  BEFORE UPDATE ON public.credit_card_statements
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

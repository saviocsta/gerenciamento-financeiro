-- Etapa 3: Pagamentos, Feriados, Categorias (12 padrão), Cartões, Recorrências, Lançamentos e Histórico (Desfazer/Refazer)
-- Regras aplicadas:
-- - Todos os valores monetários em centavos inteiros (bigint)
-- - Datas civis em DATE com padrão America/Sao_Paulo
-- - RLS obrigatório em todas as tabelas com verificação de posse do usuário e do plan_id
-- - Trigger automático criando as 12 categorias padrão em todo novo planejamento (+ backfill nos existentes)

-- 1. FERIADOS (locais/estaduais/municipais/personalizados por usuário ou planejamento)
CREATE TABLE IF NOT EXISTS public.holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.plans(id) ON DELETE CASCADE,
  date date NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  scope text NOT NULL DEFAULT 'municipal' CHECK (scope IN ('national', 'state', 'municipal', 'custom')),
  is_recurring_annual boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_holidays_user_date ON public.holidays (user_id, date);
CREATE INDEX IF NOT EXISTS idx_holidays_plan_id ON public.holidays (plan_id);

-- 2. REGRAS DE PAGAMENTO (salário / recorrência de entradas)
CREATE TABLE IF NOT EXISTS public.pay_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly', 'biweekly', 'weekly', 'custom')),
  rule_type text NOT NULL DEFAULT 'nth_business_day' CHECK (rule_type IN ('fixed_day', 'nth_business_day', 'custom_dates')),
  day_value integer NOT NULL DEFAULT 5 CHECK (day_value BETWEEN 1 AND 31),
  second_day_value integer CHECK (second_day_value IS NULL OR second_day_value BETWEEN 1 AND 31),
  custom_days integer[] NOT NULL DEFAULT '{}',
  count_saturday boolean NOT NULL DEFAULT false,
  anticipate_non_business_day boolean NOT NULL DEFAULT true,
  postpone_if_saturday boolean NOT NULL DEFAULT false,
  default_amount_cents bigint NOT NULL DEFAULT 0 CHECK (default_amount_cents >= 0),
  is_active boolean NOT NULL DEFAULT true,
  effective_from date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date),
  effective_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pay_schedules_plan_active ON public.pay_schedules (plan_id, is_active);
CREATE INDEX IF NOT EXISTS idx_pay_schedules_user_id ON public.pay_schedules (user_id);

-- 3. EVENTOS / AJUSTES DE PAGAMENTO POR MÊS (13º, férias, saque-aniversário, renda extra, mês sem salário, ajuste de valor/data)
CREATE TABLE IF NOT EXISTS public.pay_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  pay_schedule_id uuid REFERENCES public.pay_schedules(id) ON DELETE SET NULL,
  reference_month text NOT NULL CHECK (reference_month ~ '^\d{4}-\d{2}$'),
  event_type text NOT NULL DEFAULT 'salary' CHECK (
    event_type IN ('salary', 'thirteenth', 'vacation', 'fgts_birthday', 'extra', 'no_salary')
  ),
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 100),
  scheduled_date date NOT NULL,
  adjusted_date date NOT NULL,
  amount_cents bigint NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  status text NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'received')),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pay_events_plan_date ON public.pay_events (plan_id, adjusted_date);
CREATE INDEX IF NOT EXISTS idx_pay_events_schedule_id ON public.pay_events (pay_schedule_id);
CREATE INDEX IF NOT EXISTS idx_pay_events_user_id ON public.pay_events (user_id);

-- 4. CATEGORIAS (12 padrão + customizadas, limite mensal e alerta 80%)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  kind text NOT NULL DEFAULT 'expense' CHECK (kind IN ('expense', 'income', 'savings')),
  color text NOT NULL DEFAULT '#0F766E' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text NOT NULL DEFAULT 'tag',
  monthly_limit_cents bigint CHECK (monthly_limit_cents IS NULL OR monthly_limit_cents >= 0),
  alert_threshold_pct integer NOT NULL DEFAULT 80 CHECK (alert_threshold_pct BETWEEN 1 AND 100),
  sort_order integer NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_plan_order ON public.categories (plan_id, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON public.categories (user_id);

-- 5. CARTÕES DE CRÉDITO (nunca número completo, validade ou CVV)
CREATE TABLE IF NOT EXISTS public.credit_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  color text NOT NULL DEFAULT '#1D4ED8' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  limit_cents bigint NOT NULL DEFAULT 0 CHECK (limit_cents >= 0),
  closing_day integer NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day integer NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  last4 text CHECK (last4 IS NULL OR last4 ~ '^[0-9]{4}$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credit_cards_plan_active ON public.credit_cards (plan_id, is_active);
CREATE INDEX IF NOT EXISTS idx_credit_cards_user_id ON public.credit_cards (user_id);

-- 6. RECORRÊNCIAS (e base preparada para parcelamentos da Etapa 4)
CREATE TABLE IF NOT EXISTS public.recurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'recurring' CHECK (kind IN ('recurring', 'installment')),
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly', 'biweekly', 'weekly', 'yearly')),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 160),
  type text NOT NULL CHECK (type IN ('income', 'expense', 'savings')),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  total_installments integer CHECK (total_installments IS NULL OR total_installments BETWEEN 1 AND 420),
  start_date date NOT NULL,
  end_date date,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  credit_card_id uuid REFERENCES public.credit_cards(id) ON DELETE SET NULL,
  is_mandatory boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recurrences_plan_start ON public.recurrences (plan_id, start_date);
CREATE INDEX IF NOT EXISTS idx_recurrences_category_id ON public.recurrences (category_id);
CREATE INDEX IF NOT EXISTS idx_recurrences_credit_card_id ON public.recurrences (credit_card_id);
CREATE INDEX IF NOT EXISTS idx_recurrences_user_id ON public.recurrences (user_id);

-- 7. LANÇAMENTOS (únicos, recorrentes, preparados para parcelas, com lixeira soft-delete)
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  credit_card_id uuid REFERENCES public.credit_cards(id) ON DELETE SET NULL,
  recurrence_id uuid REFERENCES public.recurrences(id) ON DELETE SET NULL,
  installment_number integer CHECK (installment_number IS NULL OR installment_number BETWEEN 1 AND 420),
  installment_total integer CHECK (installment_total IS NULL OR installment_total BETWEEN 1 AND 420),
  statement_month text CHECK (statement_month IS NULL OR statement_month ~ '^\d{4}-\d{2}$'),
  type text NOT NULL CHECK (type IN ('income', 'expense', 'savings')),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 160),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'pending')),
  is_mandatory boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_plan_active_date
  ON public.transactions (plan_id, date)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_plan_deleted
  ON public.transactions (plan_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_transactions_category_id
  ON public.transactions (category_id);
CREATE INDEX IF NOT EXISTS idx_transactions_card_statement
  ON public.transactions (credit_card_id, statement_month);
CREATE INDEX IF NOT EXISTS idx_transactions_recurrence_id
  ON public.transactions (recurrence_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id
  ON public.transactions (user_id);

-- 8. HISTÓRICO DE AUDITORIA (Desfazer / Refazer persistente por planejamento)
CREATE TABLE IF NOT EXISTS public.audit_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL,
  action_type text NOT NULL CHECK (
    action_type IN ('create', 'update', 'soft_delete', 'restore', 'bulk_update', 'bulk_delete')
  ),
  entity_type text NOT NULL CHECK (entity_type IN ('transaction')),
  entity_id uuid NOT NULL,
  before_state jsonb,
  after_state jsonb,
  undone_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_history_plan_created
  ON public.audit_history (plan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_history_user_id
  ON public.audit_history (user_id);

-- PRIVILÉGIOS E RLS EM TODAS AS 8 TABELAS
REVOKE ALL ON TABLE
  public.holidays,
  public.pay_schedules,
  public.pay_events,
  public.categories,
  public.credit_cards,
  public.recurrences,
  public.transactions,
  public.audit_history
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.holidays,
  public.pay_schedules,
  public.pay_events,
  public.categories,
  public.credit_cards,
  public.recurrences,
  public.transactions,
  public.audit_history
TO authenticated;

ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_history ENABLE ROW LEVEL SECURITY;

-- Policies: holidays (plan_id opcional; quando preenchido, exige posse do plano)
CREATE POLICY "holidays_select_own" ON public.holidays FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "holidays_insert_own" ON public.holidays FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND (plan_id IS NULL OR EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())))
  );
CREATE POLICY "holidays_update_own" ON public.holidays FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND (plan_id IS NULL OR EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())))
  );
CREATE POLICY "holidays_delete_own" ON public.holidays FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: pay_schedules
CREATE POLICY "pay_schedules_select_own" ON public.pay_schedules FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "pay_schedules_insert_own" ON public.pay_schedules FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "pay_schedules_update_own" ON public.pay_schedules FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "pay_schedules_delete_own" ON public.pay_schedules FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: pay_events
CREATE POLICY "pay_events_select_own" ON public.pay_events FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "pay_events_insert_own" ON public.pay_events FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "pay_events_update_own" ON public.pay_events FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "pay_events_delete_own" ON public.pay_events FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: categories
CREATE POLICY "categories_select_own" ON public.categories FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "categories_insert_own" ON public.categories FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "categories_update_own" ON public.categories FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "categories_delete_own" ON public.categories FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: credit_cards
CREATE POLICY "credit_cards_select_own" ON public.credit_cards FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "credit_cards_insert_own" ON public.credit_cards FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "credit_cards_update_own" ON public.credit_cards FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "credit_cards_delete_own" ON public.credit_cards FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: recurrences
CREATE POLICY "recurrences_select_own" ON public.recurrences FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "recurrences_insert_own" ON public.recurrences FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "recurrences_update_own" ON public.recurrences FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "recurrences_delete_own" ON public.recurrences FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: transactions
CREATE POLICY "transactions_select_own" ON public.transactions FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "transactions_insert_own" ON public.transactions FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "transactions_update_own" ON public.transactions FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "transactions_delete_own" ON public.transactions FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Policies: audit_history
CREATE POLICY "audit_history_select_own" ON public.audit_history FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "audit_history_insert_own" ON public.audit_history FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "audit_history_update_own" ON public.audit_history FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "audit_history_delete_own" ON public.audit_history FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Triggers updated_at
CREATE TRIGGER trg_holidays_set_updated_at BEFORE UPDATE ON public.holidays FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_pay_schedules_set_updated_at BEFORE UPDATE ON public.pay_schedules FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_pay_events_set_updated_at BEFORE UPDATE ON public.pay_events FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_categories_set_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_credit_cards_set_updated_at BEFORE UPDATE ON public.credit_cards FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_recurrences_set_updated_at BEFORE UPDATE ON public.recurrences FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_transactions_set_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Seed automático das 12 categorias padrão em todo novo planejamento
CREATE OR REPLACE FUNCTION private.seed_default_categories_for_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.categories (user_id, plan_id, name, kind, color, icon, sort_order, is_default)
  VALUES
    (NEW.user_id, NEW.id, 'Alimentação', 'expense', '#EA580C', 'utensils', 0, true),
    (NEW.user_id, NEW.id, 'Moradia', 'expense', '#2563EB', 'home', 1, true),
    (NEW.user_id, NEW.id, 'Transporte', 'expense', '#0891B2', 'car', 2, true),
    (NEW.user_id, NEW.id, 'Contas', 'expense', '#CA8A04', 'receipt', 3, true),
    (NEW.user_id, NEW.id, 'Cartão de crédito', 'expense', '#7C3AED', 'credit-card', 4, true),
    (NEW.user_id, NEW.id, 'Empréstimo', 'expense', '#DC2626', 'landmark', 5, true),
    (NEW.user_id, NEW.id, 'Saúde', 'expense', '#E11D48', 'heart-pulse', 6, true),
    (NEW.user_id, NEW.id, 'Lazer', 'expense', '#DB2777', 'gamepad-2', 7, true),
    (NEW.user_id, NEW.id, 'Compras', 'expense', '#9333EA', 'shopping-bag', 8, true),
    (NEW.user_id, NEW.id, 'Educação', 'expense', '#4F46E5', 'graduation-cap', 9, true),
    (NEW.user_id, NEW.id, 'Guardado', 'savings', '#059669', 'piggy-bank', 10, true),
    (NEW.user_id, NEW.id, 'Outros', 'expense', '#475569', 'tag', 11, true);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.seed_default_categories_for_plan() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_plans_seed_default_categories
  AFTER INSERT ON public.plans
  FOR EACH ROW
  EXECUTE FUNCTION private.seed_default_categories_for_plan();

-- Backfill das 12 categorias padrão para planejamentos já existentes que ainda não possuem categorias
INSERT INTO public.categories (user_id, plan_id, name, kind, color, icon, sort_order, is_default)
SELECT
  p.user_id,
  p.id,
  d.name,
  d.kind,
  d.color,
  d.icon,
  d.sort_order,
  true
FROM public.plans p
CROSS JOIN (
  VALUES
    ('Alimentação', 'expense', '#EA580C', 'utensils', 0),
    ('Moradia', 'expense', '#2563EB', 'home', 1),
    ('Transporte', 'expense', '#0891B2', 'car', 2),
    ('Contas', 'expense', '#CA8A04', 'receipt', 3),
    ('Cartão de crédito', 'expense', '#7C3AED', 'credit-card', 4),
    ('Empréstimo', 'expense', '#DC2626', 'landmark', 5),
    ('Saúde', 'expense', '#E11D48', 'heart-pulse', 6),
    ('Lazer', 'expense', '#DB2777', 'gamepad-2', 7),
    ('Compras', 'expense', '#9333EA', 'shopping-bag', 8),
    ('Educação', 'expense', '#4F46E5', 'graduation-cap', 9),
    ('Guardado', 'savings', '#059669', 'piggy-bank', 10),
    ('Outros', 'expense', '#475569', 'tag', 11)
) AS d(name, kind, color, icon, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.categories c WHERE c.plan_id = p.id
);

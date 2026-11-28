-- Etapa 2: Tabela de planejamentos independentes (plans) com RLS e planejamento ativo no perfil
-- Regras aplicadas:
-- - Valores monetários em centavos inteiros (bigint)
-- - Fuso padrão America/Sao_Paulo para data civil inicial
-- - RLS estrito TO authenticated com (select auth.uid()) = user_id e USING + WITH CHECK em UPDATE
-- - Trigger de integridade garantindo que profiles.active_plan_id pertença ao mesmo usuário

CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  color text NOT NULL DEFAULT '#0F766E' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text NOT NULL DEFAULT 'wallet' CHECK (
    icon IN (
      'wallet',
      'home',
      'briefcase',
      'plane',
      'heart',
      'car',
      'graduation-cap',
      'piggy-bank',
      'sparkles',
      'shopping-bag',
      'building',
      'target'
    )
  ),
  initial_balance_cents bigint NOT NULL DEFAULT 0,
  initial_balance_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date),
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.plans IS 'Planejamentos financeiros independentes de cada usuário no Meu Bolso.';

CREATE INDEX IF NOT EXISTS idx_plans_user_archived_order
  ON public.plans (user_id, is_archived, sort_order, created_at);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_active_plan_id
  ON public.profiles (active_plan_id);

REVOKE ALL ON TABLE public.plans FROM PUBLIC;
REVOKE ALL ON TABLE public.plans FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plans TO authenticated;

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plans_select_own"
  ON public.plans
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "plans_insert_own"
  ON public.plans
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "plans_update_own"
  ON public.plans
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "plans_delete_own"
  ON public.plans
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE TRIGGER trg_plans_set_updated_at
  BEFORE UPDATE ON public.plans
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

-- Impede que um usuário vincule active_plan_id de um planejamento que não lhe pertence
CREATE OR REPLACE FUNCTION private.check_profile_active_plan_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.active_plan_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.plans p
      WHERE p.id = NEW.active_plan_id
        AND p.user_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Planejamento ativo inválido para este usuário.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_check_active_plan_owner
  BEFORE INSERT OR UPDATE OF active_plan_id ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.check_profile_active_plan_owner();

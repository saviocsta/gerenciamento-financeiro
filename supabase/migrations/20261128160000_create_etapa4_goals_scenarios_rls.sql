-- Etapa 4: Tabelas de metas (goals) e cenários "e se?" (scenarios) com RLS estrito

CREATE TABLE IF NOT EXISTS public.goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  target_cents bigint NOT NULL CHECK (target_cents > 0),
  current_cents bigint NOT NULL DEFAULT 0 CHECK (current_cents >= 0),
  monthly_contribution_cents bigint NOT NULL DEFAULT 0 CHECK (monthly_contribution_cents >= 0),
  target_date date,
  color text NOT NULL DEFAULT '#0F766E' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_goals_plan_status ON public.goals (plan_id, status);
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON public.goals (user_id);

CREATE TABLE IF NOT EXISTS public.scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  adjustments jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scenarios_plan_id ON public.scenarios (plan_id);
CREATE INDEX IF NOT EXISTS idx_scenarios_user_id ON public.scenarios (user_id);

REVOKE ALL ON TABLE public.goals, public.scenarios FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.goals, public.scenarios TO authenticated;

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenarios ENABLE ROW LEVEL SECURITY;

CREATE POLICY "goals_select_own" ON public.goals FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "goals_insert_own" ON public.goals FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "goals_update_own" ON public.goals FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "goals_delete_own" ON public.goals FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "scenarios_select_own" ON public.scenarios FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "scenarios_insert_own" ON public.scenarios FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "scenarios_update_own" ON public.scenarios FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid()))
  );
CREATE POLICY "scenarios_delete_own" ON public.scenarios FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE TRIGGER trg_goals_set_updated_at BEFORE UPDATE ON public.goals FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_scenarios_set_updated_at BEFORE UPDATE ON public.scenarios FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

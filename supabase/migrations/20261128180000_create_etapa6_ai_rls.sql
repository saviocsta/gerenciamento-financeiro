-- Etapa 6: Inteligencia Artificial isolada por planejamento com RLS estrito

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Assistente do planejamento',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, plan_id)
);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  proposed_action jsonb,
  action_status text CHECK (action_status IS NULL OR action_status IN ('pending', 'confirmed', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_categorization_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  pattern text NOT NULL,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  hits integer NOT NULL DEFAULT 1 CHECK (hits >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, pattern)
);

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, month)
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_plan ON public.ai_conversations (plan_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conv_created ON public.ai_messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_messages_plan ON public.ai_messages (plan_id);
CREATE INDEX IF NOT EXISTS idx_ai_cat_rules_plan ON public.ai_categorization_rules (plan_id, hits DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_month ON public.ai_usage_logs (user_id, month);

ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_categorization_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ai_conversations, public.ai_messages, public.ai_categorization_rules, public.ai_usage_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_conversations, public.ai_messages, public.ai_categorization_rules, public.ai_usage_logs TO authenticated;

CREATE POLICY ai_conversations_select_own ON public.ai_conversations FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY ai_conversations_insert_own ON public.ai_conversations FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_conversations_update_own ON public.ai_conversations FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_conversations_delete_own ON public.ai_conversations FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

CREATE POLICY ai_messages_select_own ON public.ai_messages FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY ai_messages_insert_own ON public.ai_messages FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_messages_update_own ON public.ai_messages FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_messages_delete_own ON public.ai_messages FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

CREATE POLICY ai_cat_rules_select_own ON public.ai_categorization_rules FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY ai_cat_rules_insert_own ON public.ai_categorization_rules FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_cat_rules_update_own ON public.ai_categorization_rules FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_cat_rules_delete_own ON public.ai_categorization_rules FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

CREATE POLICY ai_usage_logs_select_own ON public.ai_usage_logs FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY ai_usage_logs_insert_own ON public.ai_usage_logs FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_usage_logs_update_own ON public.ai_usage_logs FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = plan_id AND p.user_id = (select auth.uid())));
CREATE POLICY ai_usage_logs_delete_own ON public.ai_usage_logs FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

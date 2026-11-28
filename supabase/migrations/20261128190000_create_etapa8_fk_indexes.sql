-- Etapa 8: Indices de cobertura para chaves estrangeiras (Performance Advisor = 0 alertas)

CREATE INDEX IF NOT EXISTS idx_ai_cat_rules_category_id
  ON public.ai_categorization_rules (category_id);

CREATE INDEX IF NOT EXISTS idx_ai_cat_rules_user_id
  ON public.ai_categorization_rules (user_id);

CREATE INDEX IF NOT EXISTS idx_ai_messages_user_id
  ON public.ai_messages (user_id);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_plan_id
  ON public.ai_usage_logs (plan_id);

-- Etapa 5: Importacao de planilhas/extratos (lotes + deduplicacao) com RLS estrito

CREATE TABLE IF NOT EXISTS public.import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  format text NOT NULL CHECK (format IN ('xlsx', 'csv', 'ofx', 'json')),
  file_name text NOT NULL,
  imported_count integer NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  skipped_count integer NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  duplicate_count integer NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'undone')),
  mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_import_batches_plan_created
  ON public.import_batches (plan_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_import_batches_user_id
  ON public.import_batches (user_id);

ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.import_batches FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.import_batches TO authenticated;

CREATE POLICY import_batches_select_own ON public.import_batches
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY import_batches_insert_own ON public.import_batches
  FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.plans p
      WHERE p.id = plan_id AND p.user_id = (select auth.uid())
    )
  );

CREATE POLICY import_batches_update_own ON public.import_batches
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.plans p
      WHERE p.id = plan_id AND p.user_id = (select auth.uid())
    )
  );

CREATE POLICY import_batches_delete_own ON public.import_batches
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS dedup_hash text;

CREATE INDEX IF NOT EXISTS idx_transactions_plan_dedup_hash
  ON public.transactions (plan_id, dedup_hash)
  WHERE dedup_hash IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_import_batch_id
  ON public.transactions (import_batch_id)
  WHERE import_batch_id IS NOT NULL;

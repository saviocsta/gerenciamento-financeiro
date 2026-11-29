-- Suporte a multiplos emprestimos consignados CLT no salario,
-- cada um com nome, valor mensal (ou 1a/2a quinzena), mes de inicio e mes de termino.

ALTER TABLE public.pay_schedules
  ADD COLUMN IF NOT EXISTS clt_loans jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(clt_loans) = 'array');

-- Migra automaticamente eventuais emprestimos unicos ja cadastrados para o novo formato de lista
UPDATE public.pay_schedules
SET clt_loans = jsonb_build_array(
  jsonb_build_object(
    'id', 'legacy-' || id::text,
    'label', 'Empréstimo CLT',
    'totalCents', clt_loan_total_cents,
    'q1Cents', clt_loan_q1_cents,
    'q2Cents', clt_loan_q2_cents,
    'startMonth', NULL,
    'endMonth', clt_loan_end_month
  )
)
WHERE has_clt_loan = true
  AND clt_loan_total_cents > 0
  AND clt_loans = '[]'::jsonb;

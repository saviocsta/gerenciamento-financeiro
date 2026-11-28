-- Melhoria UX: Salario bruto CLT -> liquido, descontos da empresa e emprestimo consignado CLT (1a e 2a quinzena)

ALTER TABLE public.pay_schedules
  ADD COLUMN IF NOT EXISTS gross_amount_cents bigint CHECK (gross_amount_cents IS NULL OR gross_amount_cents >= 0),
  ADD COLUMN IF NOT EXISTS is_clt boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dependents_count integer NOT NULL DEFAULT 0 CHECK (dependents_count >= 0 AND dependents_count <= 20),
  ADD COLUMN IF NOT EXISTS inss_cents bigint NOT NULL DEFAULT 0 CHECK (inss_cents >= 0),
  ADD COLUMN IF NOT EXISTS irrf_cents bigint NOT NULL DEFAULT 0 CHECK (irrf_cents >= 0),
  ADD COLUMN IF NOT EXISTS company_discounts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS has_clt_loan boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS clt_loan_total_cents bigint NOT NULL DEFAULT 0 CHECK (clt_loan_total_cents >= 0),
  ADD COLUMN IF NOT EXISTS clt_loan_q1_cents bigint NOT NULL DEFAULT 0 CHECK (clt_loan_q1_cents >= 0),
  ADD COLUMN IF NOT EXISTS clt_loan_q2_cents bigint NOT NULL DEFAULT 0 CHECK (clt_loan_q2_cents >= 0),
  ADD COLUMN IF NOT EXISTS q1_net_cents bigint CHECK (q1_net_cents IS NULL OR q1_net_cents >= 0),
  ADD COLUMN IF NOT EXISTS q2_net_cents bigint CHECK (q2_net_cents IS NULL OR q2_net_cents >= 0);

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS is_clt_payroll_loan boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payroll_loan_q1_cents bigint NOT NULL DEFAULT 0 CHECK (payroll_loan_q1_cents >= 0),
  ADD COLUMN IF NOT EXISTS payroll_loan_q2_cents bigint NOT NULL DEFAULT 0 CHECK (payroll_loan_q2_cents >= 0);

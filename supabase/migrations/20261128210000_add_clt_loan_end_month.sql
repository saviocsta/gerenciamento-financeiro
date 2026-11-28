-- Prazo final (mes/ano) do emprestimo consignado CLT no salario

ALTER TABLE public.pay_schedules
  ADD COLUMN IF NOT EXISTS clt_loan_end_month text
  CHECK (clt_loan_end_month IS NULL OR clt_loan_end_month ~ '^\d{4}-\d{2}$');

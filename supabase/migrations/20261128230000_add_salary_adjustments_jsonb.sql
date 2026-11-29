-- Suporte a alteracoes/aumentos de salario a partir de um mes especifico (ex.: dissidio, promocao)

ALTER TABLE public.pay_schedules
  ADD COLUMN IF NOT EXISTS salary_adjustments jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(salary_adjustments) = 'array');

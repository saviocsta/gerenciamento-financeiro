/**
 * Regras determinísticas de categorias e alerta de limite mensal (padrão 80%).
 */

import { assertSafeCents, type Cents } from "./money";

export const CATEGORY_ICON_OPTIONS = [
  { id: "utensils", label: "Alimentação" },
  { id: "home", label: "Moradia" },
  { id: "car", label: "Transporte" },
  { id: "receipt", label: "Contas" },
  { id: "credit-card", label: "Cartão" },
  { id: "landmark", label: "Empréstimo" },
  { id: "heart-pulse", label: "Saúde" },
  { id: "gamepad-2", label: "Lazer" },
  { id: "shopping-bag", label: "Compras" },
  { id: "graduation-cap", label: "Educação" },
  { id: "piggy-bank", label: "Guardado" },
  { id: "tag", label: "Outros" },
  { id: "briefcase", label: "Salário" },
  { id: "sparkles", label: "Extra" },
] as const;

export type CategoryBudgetAlertLevel =
  | "no_limit"
  | "ok"
  | "warning_80"
  | "exceeded";

export interface CategoryBudgetStatus {
  spentCents: Cents;
  monthlyLimitCents: Cents | null;
  remainingCents: Cents | null;
  usagePct: number | null;
  alertThresholdPct: number;
  level: CategoryBudgetAlertLevel;
}

export function computeCategoryBudgetStatus(params: {
  spentCents: Cents;
  monthlyLimitCents: Cents | null;
  alertThresholdPct?: number;
}): CategoryBudgetStatus {
  const spent = assertSafeCents(params.spentCents);
  const threshold = params.alertThresholdPct ?? 80;

  if (params.monthlyLimitCents === null || params.monthlyLimitCents <= 0) {
    return {
      spentCents: spent,
      monthlyLimitCents: params.monthlyLimitCents,
      remainingCents: null,
      usagePct: null,
      alertThresholdPct: threshold,
      level: "no_limit",
    };
  }

  const limit = assertSafeCents(params.monthlyLimitCents);
  const remaining = assertSafeCents(limit - spent);
  const usagePct = Math.round((spent / limit) * 100);

  let level: CategoryBudgetAlertLevel = "ok";
  if (spent >= limit) {
    level = "exceeded";
  } else if (usagePct >= threshold) {
    level = "warning_80";
  }

  return {
    spentCents: spent,
    monthlyLimitCents: limit,
    remainingCents: remaining,
    usagePct,
    alertThresholdPct: threshold,
    level,
  };
}

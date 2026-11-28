/**
 * Regras determinísticas de domínio para múltiplos planejamentos independentes.
 * Todos os valores monetários em centavos inteiros.
 */

import type { PlanIconId, PlanRow } from "@/lib/supabase/types";
import { assertSafeCents, type Cents } from "./money";

export const PLAN_ICON_OPTIONS: readonly {
  id: PlanIconId;
  label: string;
}[] = [
  { id: "wallet", label: "Carteira" },
  { id: "home", label: "Casa" },
  { id: "briefcase", label: "Trabalho" },
  { id: "plane", label: "Viagem" },
  { id: "heart", label: "Família" },
  { id: "car", label: "Veículo" },
  { id: "graduation-cap", label: "Estudos" },
  { id: "piggy-bank", label: "Reserva" },
  { id: "sparkles", label: "Projeto" },
  { id: "shopping-bag", label: "Compras" },
  { id: "building", label: "Empresa" },
  { id: "target", label: "Metas" },
] as const;

export const PLAN_COLOR_OPTIONS: readonly {
  hex: string;
  label: string;
}[] = [
  { hex: "#0F766E", label: "Esmeralda" },
  { hex: "#1D4ED8", label: "Azul" },
  { hex: "#4338CA", label: "Índigo" },
  { hex: "#7C3AED", label: "Violeta" },
  { hex: "#BE185D", label: "Rosa" },
  { hex: "#B91C1C", label: "Carmim" },
  { hex: "#C2410C", label: "Terracota" },
  { hex: "#B45309", label: "Âmbar" },
  { hex: "#15803D", label: "Verde" },
  { hex: "#334155", label: "Grafite" },
] as const;

/**
 * Gera um nome único e amigável em pt-BR para duplicação de planejamento,
 * respeitando o limite máximo de 80 caracteres.
 */
export function buildDuplicatePlanName(
  originalName: string,
  existingNames: readonly string[],
): string {
  const normalizedSet = new Set(
    existingNames.map((item) => item.trim().toLocaleLowerCase("pt-BR")),
  );
  const baseName = originalName
    .trim()
    .replace(/\s*\(cópia(?:\s+\d+)?\)$/i, "")
    .trim() || "Planejamento";

  const makeCandidate = (suffix: string) => {
    const maxBaseLength = 80 - suffix.length;
    const clippedBase = baseName.slice(0, Math.max(1, maxBaseLength)).trimEnd();
    return `${clippedBase}${suffix}`;
  };

  const firstCandidate = makeCandidate(" (cópia)");
  if (!normalizedSet.has(firstCandidate.toLocaleLowerCase("pt-BR"))) {
    return firstCandidate;
  }

  for (let index = 2; index <= 999; index += 1) {
    const candidate = makeCandidate(` (cópia ${index})`);
    if (!normalizedSet.has(candidate.toLocaleLowerCase("pt-BR"))) {
      return candidate;
    }
  }

  return makeCandidate(` (${Date.now().toString().slice(-4)})`);
}

/**
 * Seleciona qual planejamento deve estar ativo considerando a preferência salva no perfil.
 * Se o planejamento salvo estiver arquivado ou ausente, escolhe o primeiro ativo disponível.
 */
export function resolveActivePlan(
  plans: readonly PlanRow[],
  preferredPlanId: string | null | undefined,
): PlanRow | null {
  const activePlans = plans.filter((plan) => !plan.is_archived);
  if (activePlans.length === 0) {
    return null;
  }

  if (preferredPlanId) {
    const match = activePlans.find((plan) => plan.id === preferredPlanId);
    if (match) {
      return match;
    }
  }

  return activePlans[0] ?? null;
}

export interface PlanComparisonMetrics {
  planA: PlanRow;
  planB: PlanRow;
  initialBalanceDiffCents: Cents;
  higherInitialBalance: "A" | "B" | "equal";
  absoluteDiffCents: Cents;
  daysBetweenInitialDates: number;
  bothActive: boolean;
}

/**
 * Compara dois planejamentos independentes de forma determinística em centavos inteiros.
 */
export function comparePlans(
  planA: PlanRow,
  planB: PlanRow,
): PlanComparisonMetrics {
  const balanceA = assertSafeCents(Number(planA.initial_balance_cents));
  const balanceB = assertSafeCents(Number(planB.initial_balance_cents));
  const diff = assertSafeCents(balanceA - balanceB);

  const higherInitialBalance =
    diff > 0 ? "A" : diff < 0 ? "B" : "equal";

  const dateA = Date.parse(`${planA.initial_balance_date}T12:00:00Z`);
  const dateB = Date.parse(`${planB.initial_balance_date}T12:00:00Z`);
  const daysBetweenInitialDates =
    Number.isFinite(dateA) && Number.isFinite(dateB)
      ? Math.round(Math.abs(dateA - dateB) / 86_400_000)
      : 0;

  return {
    planA,
    planB,
    initialBalanceDiffCents: diff,
    higherInitialBalance,
    absoluteDiffCents: Math.abs(diff),
    daysBetweenInitialDates,
    bothActive: !planA.is_archived && !planB.is_archived,
  };
}

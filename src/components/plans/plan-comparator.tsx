"use client";

import {
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Scale,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { setActivePlanAction } from "@/app/actions/plans";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDateTimeSaoPaulo, formatIsoDateBr } from "@/lib/finance/dates";
import { formatCentsToBrl } from "@/lib/finance/money";
import { comparePlans } from "@/lib/finance/plans";
import type { PlanRow } from "@/lib/supabase/types";
import { PlanBadge } from "./plan-icon";

interface PlanComparatorProps {
  plans: PlanRow[];
  activePlanId: string | null;
  initialPlanAId?: string;
  initialPlanBId?: string;
}

export function PlanComparator({
  plans,
  activePlanId,
  initialPlanAId,
  initialPlanBId,
}: PlanComparatorProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);

  const defaultA =
    plans.find((p) => p.id === initialPlanAId)?.id ?? plans[0]?.id ?? "";
  const defaultB =
    plans.find((p) => p.id === initialPlanBId && p.id !== defaultA)?.id ??
    plans.find((p) => p.id !== defaultA)?.id ??
    "";

  const [planAId, setPlanAId] = useState(defaultA);
  const [planBId, setPlanBId] = useState(defaultB);

  const planA = useMemo(
    () => plans.find((p) => p.id === planAId) ?? null,
    [plans, planAId],
  );
  const planB = useMemo(
    () => plans.find((p) => p.id === planBId) ?? null,
    [plans, planBId],
  );

  const comparison = useMemo(() => {
    if (!planA || !planB) return null;
    return comparePlans(planA, planB);
  }, [planA, planB]);

  function syncUrl(nextA: string, nextB: string) {
    const params = new URLSearchParams();
    if (nextA) params.set("a", nextA);
    if (nextB) params.set("b", nextB);
    router.replace(`/planejamentos/comparar?${params.toString()}`, {
      scroll: false,
    });
  }

  function handleChangeA(nextA: string) {
    let nextB = planBId;
    if (nextA === nextB) {
      nextB = planAId;
    }
    setPlanAId(nextA);
    setPlanBId(nextB);
    syncUrl(nextA, nextB);
  }

  function handleChangeB(nextB: string) {
    let nextA = planAId;
    if (nextB === nextA) {
      nextA = planBId;
    }
    setPlanAId(nextA);
    setPlanBId(nextB);
    syncUrl(nextA, nextB);
  }

  function handleSwap() {
    setPlanAId(planBId);
    setPlanBId(planAId);
    syncUrl(planBId, planAId);
  }

  function handleActivate(plan: PlanRow) {
    setNotice(null);
    startTransition(async () => {
      const result = await setActivePlanAction(plan.id);
      if (result.message) {
        setNotice(result.message);
      }
    });
  }

  if (plans.length < 2) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <Scale
          className="mx-auto h-8 w-8 text-[var(--accent)]"
          aria-hidden="true"
        />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          Crie pelo menos 2 planejamentos para comparar
        </h2>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Você pode criar um novo planejamento do zero ou duplicar um existente
          para simular cenários independentes lado a lado.
        </p>
        <Link
          href="/planejamentos?novo=1"
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm hover:opacity-95"
        >
          Criar planejamento
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && <Alert variant="success">{notice}</Alert>}

      {/* Seletores A e B */}
      <div className="grid items-end gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-[1fr_auto_1fr] sm:p-5">
        <div className="space-y-1.5">
          <label
            htmlFor="compare-plan-a"
            className="block text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
          >
            Planejamento A
          </label>
          <select
            id="compare-plan-a"
            value={planAId}
            onChange={(event) => handleChangeA(event.target.value)}
            className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm font-semibold text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
          >
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
                {plan.is_archived ? " (Arquivado)" : ""}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleSwap}
          aria-label="Inverter planejamento A e B"
          className="w-full sm:w-auto"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          <span className="sm:hidden">Inverter</span>
        </Button>

        <div className="space-y-1.5">
          <label
            htmlFor="compare-plan-b"
            className="block text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
          >
            Planejamento B
          </label>
          <select
            id="compare-plan-b"
            value={planBId}
            onChange={(event) => handleChangeB(event.target.value)}
            className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm font-semibold text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
          >
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
                {plan.is_archived ? " (Arquivado)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Resumo determinístico da diferença */}
      {comparison && (
        <section
          aria-label="Resumo comparativo"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                Diferença de saldo inicial (A − B)
              </p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--fg)]">
                {comparison.initialBalanceDiffCents > 0 ? "+" : ""}
                {formatCentsToBrl(comparison.initialBalanceDiffCents)}
              </p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                {comparison.higherInitialBalance === "equal"
                  ? "Os dois planejamentos começam exatamente com o mesmo saldo inicial."
                  : comparison.higherInitialBalance === "A"
                    ? `"${comparison.planA.name}" começa ${formatCentsToBrl(comparison.absoluteDiffCents)} acima de "${comparison.planB.name}".`
                    : `"${comparison.planB.name}" começa ${formatCentsToBrl(comparison.absoluteDiffCents)} acima de "${comparison.planA.name}".`}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg)] px-4 py-3 text-xs text-[var(--fg-muted)]">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                Intervalo entre datas base
              </div>
              <p className="mt-1 tabular-nums">
                {comparison.daysBetweenInitialDates === 0
                  ? "Mesma data inicial"
                  : `${comparison.daysBetweenInitialDates} dia(s) de diferença`}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Cartões lado a lado */}
      {planA && planB && (
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { label: "Planejamento A", plan: planA },
            { label: "Planejamento B", plan: planB },
          ].map(({ label, plan }) => {
            const isCurrent = plan.id === activePlanId && !plan.is_archived;
            return (
              <article
                key={plan.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                      {label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        plan.is_archived
                          ? "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {plan.is_archived ? "Arquivado" : "Ativo"}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <PlanBadge icon={plan.icon} color={plan.color} size="lg" />
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-bold text-[var(--fg)]">
                        {plan.name}
                      </h2>
                      <p className="line-clamp-2 text-xs text-[var(--fg-muted)]">
                        {plan.description || "Sem descrição"}
                      </p>
                    </div>
                  </div>

                  <dl className="mt-5 divide-y divide-[var(--border)] text-sm">
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="text-[var(--fg-muted)]">Saldo inicial</dt>
                      <dd
                        className={`font-bold tabular-nums ${
                          plan.initial_balance_cents < 0
                            ? "text-[var(--danger)]"
                            : "text-[var(--fg)]"
                        }`}
                      >
                        {formatCentsToBrl(plan.initial_balance_cents)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="text-[var(--fg-muted)]">Data do saldo inicial</dt>
                      <dd className="font-semibold tabular-nums text-[var(--fg)]">
                        {formatIsoDateBr(plan.initial_balance_date)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="text-[var(--fg-muted)]">Criado em</dt>
                      <dd className="text-xs tabular-nums text-[var(--fg-muted)]">
                        {formatDateTimeSaoPaulo(plan.created_at)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="text-[var(--fg-muted)]">Isolamento</dt>
                      <dd className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)]">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        100% independente
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 border-t border-[var(--border)] pt-4">
                  {isCurrent ? (
                    <span className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Planejamento selecionado no momento
                    </span>
                  ) : plan.is_archived ? (
                    <Link
                      href="/planejamentos"
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                    >
                      Restaurar em Planejamentos
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      fullWidth
                      disabled={isPending}
                      onClick={() => handleActivate(plan)}
                    >
                      Ativar este planejamento
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

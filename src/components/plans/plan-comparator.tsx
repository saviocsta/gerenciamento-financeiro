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
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDateTimeSaoPaulo, formatIsoDateBr } from "@/lib/finance/dates";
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
  const { formatMoney } = usePrivacy();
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
      <div className="rounded-[24px] border-[0.5px] border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <Scale
          className="mx-auto h-8 w-8 text-[var(--accent)]"
          aria-hidden="true"
        />
        <h2 className="mt-3 text-[16px] font-medium text-[var(--fg)]">
          Crie pelo menos 2 planejamentos para comparar
        </h2>
        <p className="mt-1 text-[14px] font-normal text-[var(--fg-muted)]">
          Você pode criar um novo planejamento do zero ou duplicar um existente
          para simular cenários independentes lado a lado.
        </p>
        <Link
          href="/planejamentos?novo=1"
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--fab-bg)] px-5 py-2.5 text-[14px] font-medium text-[var(--fab-fg)] transition-opacity hover:opacity-95"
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
      <div className="grid items-end gap-3 rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-[1fr_auto_1fr] sm:p-5">
        <div className="space-y-1.5">
          <label
            htmlFor="compare-plan-a"
            className="block text-[12px] font-medium uppercase tracking-wider text-[var(--fg-muted)]"
          >
            Planejamento A
          </label>
          <select
            id="compare-plan-a"
            value={planAId}
            onChange={(event) => handleChangeA(event.target.value)}
            className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-medium text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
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
          className="h-[46px] w-full rounded-full border-[0.5px] border-[var(--border)] font-medium sm:w-auto"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          <span className="sm:hidden">Inverter</span>
        </Button>

        <div className="space-y-1.5">
          <label
            htmlFor="compare-plan-b"
            className="block text-[12px] font-medium uppercase tracking-wider text-[var(--fg-muted)]"
          >
            Planejamento B
          </label>
          <select
            id="compare-plan-b"
            value={planBId}
            onChange={(event) => handleChangeB(event.target.value)}
            className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-medium text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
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
          className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[12px] font-medium uppercase tracking-wider text-[var(--accent)]">
                Diferença de saldo inicial (A − B)
              </p>
              <p className="mt-1 text-[26px] font-medium leading-tight tabular-nums text-[var(--fg)]">
                {formatMoney(comparison.initialBalanceDiffCents, { signed: true })}
              </p>
              <p className="mt-1 text-[12px] font-normal text-[var(--fg-muted)]">
                {comparison.higherInitialBalance === "equal"
                  ? "Os dois planejamentos começam exatamente com o mesmo saldo inicial."
                  : comparison.higherInitialBalance === "A"
                    ? `"${comparison.planA.name}" começa ${formatMoney(comparison.absoluteDiffCents)} acima de "${comparison.planB.name}".`
                    : `"${comparison.planB.name}" começa ${formatMoney(comparison.absoluteDiffCents)} acima de "${comparison.planA.name}".`}
              </p>
            </div>
            <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-[12px] font-normal text-[var(--fg-muted)]">
              <div className="flex items-center gap-1.5 font-medium text-[var(--fg)]">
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
                className="flex flex-col justify-between rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
                      {label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                        plan.is_archived
                          ? "bg-[var(--bg)] text-[var(--fg-muted)]"
                          : "bg-[var(--active-surface)] text-[var(--success)]"
                      }`}
                    >
                      {plan.is_archived ? "Arquivado" : "Ativo"}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <PlanBadge icon={plan.icon} color={plan.color} size="lg" />
                    <div className="min-w-0">
                      <h2 className="truncate text-[16px] font-medium text-[var(--fg)]">
                        {plan.name}
                      </h2>
                      <p className="line-clamp-2 text-[12px] font-normal text-[var(--fg-muted)]">
                        {plan.description || "Sem descrição"}
                      </p>
                    </div>
                  </div>

                  <dl className="mt-5 divide-y divide-[var(--border)] text-[14px]">
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="font-normal text-[var(--fg-muted)]">Saldo inicial</dt>
                      <dd
                        className={`font-medium tabular-nums ${
                          plan.initial_balance_cents < 0
                            ? "text-[var(--danger)]"
                            : "text-[var(--fg)]"
                        }`}
                      >
                        {formatMoney(plan.initial_balance_cents)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="font-normal text-[var(--fg-muted)]">Data do saldo inicial</dt>
                      <dd className="font-medium tabular-nums text-[var(--fg)]">
                        {formatIsoDateBr(plan.initial_balance_date)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="font-normal text-[var(--fg-muted)]">Criado em</dt>
                      <dd className="text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                        {formatDateTimeSaoPaulo(plan.created_at)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="font-normal text-[var(--fg-muted)]">Isolamento</dt>
                      <dd className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)]">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        100% independente
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 border-t-[0.5px] border-[var(--border)] pt-4">
                  {isCurrent ? (
                    <span className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--active-surface)] text-[12px] font-medium text-[var(--accent)]">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Planejamento selecionado no momento
                    </span>
                  ) : plan.is_archived ? (
                    <Link
                      href="/planejamentos"
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-full border-[0.5px] border-[var(--border)] text-[12px] font-medium text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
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
                      className="rounded-full bg-[var(--fab-bg)] font-medium text-[var(--fab-fg)] hover:opacity-95"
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

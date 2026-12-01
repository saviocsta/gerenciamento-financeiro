"use client";

import { useActionState, useState, useTransition } from "react";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  X,
} from "lucide-react";
import {
  completeFirstUseOnboardingAction,
  saveAccountAction,
} from "@/app/actions/accounts";
import type { ActionResult } from "@/app/actions/auth";
import { saveCreditCardAction } from "@/app/actions/categories-cards";
import { createPayScheduleAction } from "@/app/actions/payments";
import {
  AnimatedProgressBar,
  DirectionalSlide,
} from "@/components/motion/primitives";
import {
  DEFAULT_CARD_CLOSING_DAY,
  DEFAULT_CARD_COLOR,
  DEFAULT_CARD_DUE_DAY,
} from "@/lib/finance/color-contrast";

interface FirstUseWizardProps {
  planId: string;
  todayIso: string;
  firstName: string;
}

export function FirstUseWizard({
  planId,
  todayIso,
  firstName,
}: FirstUseWizardProps) {
  const [visible, setVisible] = useState(true);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stepDir, setStepDir] = useState<1 | -1 | 0>(0);
  const [doneSteps, setDoneSteps] = useState<number[]>([]);
  const [isClosing, startClose] = useTransition();

  function goToStep(next: 1 | 2 | 3) {
    setStepDir(next > step ? 1 : next < step ? -1 : 0);
    setStep(next);
  }

  const [accState, accAction, accPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveAccountAction(prev, fd);
    if (res.ok) {
      setDoneSteps((p) => (p.includes(1) ? p : [...p, 1]));
      goToStep(2);
    }
    return res;
  }, null);

  const [salState, salAction, salPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createPayScheduleAction(prev, fd);
    if (res.ok) {
      setDoneSteps((p) => (p.includes(2) ? p : [...p, 2]));
      goToStep(3);
    }
    return res;
  }, null);

  const [cardState, cardAction, cardPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveCreditCardAction(prev, fd);
    if (res.ok) {
      setDoneSteps((p) => (p.includes(3) ? p : [...p, 3]));
      await completeFirstUseOnboardingAction();
      setVisible(false);
    }
    return res;
  }, null);

  function handleDismiss() {
    startClose(async () => {
      await completeFirstUseOnboardingAction();
      setVisible(false);
    });
  }

  if (!visible) return null;

  return (
    <section className="anim-fade rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)] p-4 shadow-xs sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--accent)]">
            Primeiros passos · {step} de 3
          </p>
          <h2 className="mt-0.5 text-base font-bold text-[var(--fg)]">
            Bem-vindo, {firstName}! Vamos deixar seu bolso pronto
          </h2>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
            Você pode pular qualquer passo e concluir depois quando preferir.
          </p>
        </div>
        <button
          type="button"
          disabled={isClosing}
          onClick={handleDismiss}
          className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          aria-label="Concluir depois"
          title="Concluir depois"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Barra de progresso das etapas */}
      <div className="mt-3">
        <AnimatedProgressBar
          percent={(step / 3) * 100}
          trackClassName="h-1.5"
          ariaLabel="Progresso dos primeiros passos"
        />
      </div>

      {/* Indicador de 3 etapas */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { num: 1 as const, label: "1. Contas", Icon: Landmark },
          { num: 2 as const, label: "2. Salário", Icon: Banknote },
          { num: 3 as const, label: "3. Cartões", Icon: CreditCard },
        ].map(({ num, label, Icon }) => {
          const isDone = doneSteps.includes(num);
          const isActive = step === num;
          return (
            <button
              key={num}
              type="button"
              onClick={() => goToStep(num)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                  : isDone
                    ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]"
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Icon className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <DirectionalSlide slideKey={step} direction={stepDir} distance={20}>
      {/* Passo 1: Conta */}
      {step === 1 && (
        <form action={accAction} className="mt-4 space-y-3">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="color" value="#0F766E" />
          <input type="hidden" name="balanceDate" value={todayIso} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Sua conta principal
              </label>
              <input
                name="name"
                required
                placeholder="Ex.: Nubank, Itaú, Carteira"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Saldo atual hoje (R$)
              </label>
              <input
                name="initialBalance"
                inputMode="decimal"
                placeholder="0,00"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
          </div>

          {accState && !accState.ok && accState.message && (
            <p className="text-xs text-[var(--danger)]">{accState.message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isClosing}
              className="text-xs font-medium text-[var(--fg-muted)] hover:underline"
            >
              Concluir depois
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="h-9 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold text-[var(--fg)]"
              >
                Pular
              </button>
              <button
                type="submit"
                disabled={accPending}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                {accPending ? "Salvando..." : "Salvar e avançar"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Passo 2: Salário */}
      {step === 2 && (
        <form action={salAction} className="mt-4 space-y-3">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="frequency" value="monthly" />
          <input type="hidden" name="ruleType" value="nth_business_day" />
          <input type="hidden" name="effectiveFrom" value={todayIso} />
          <input type="hidden" name="anticipateNonBusinessDay" value="on" />

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Nome da renda
              </label>
              <input
                name="name"
                required
                defaultValue="Salário"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Valor líquido mensal (R$)
              </label>
              <input
                name="defaultAmount"
                required
                inputMode="decimal"
                placeholder="2.500,00"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Dia útil de pagamento
              </label>
              <input
                type="number"
                name="dayValue"
                required
                min={1}
                max={31}
                defaultValue={5}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
          </div>

          {salState && !salState.ok && salState.message && (
            <p className="text-xs text-[var(--danger)]">{salState.message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isClosing}
              className="text-xs font-medium text-[var(--fg-muted)] hover:underline"
            >
              Concluir depois
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="h-9 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold text-[var(--fg)]"
              >
                Pular
              </button>
              <button
                type="submit"
                disabled={salPending}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                {salPending ? "Salvando..." : "Salvar e avançar"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Passo 3: Cartão (mesmos valores padrão do formulário único) */}
      {step === 3 && (
        <form action={cardAction} className="mt-4 space-y-3">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="color" value={DEFAULT_CARD_COLOR} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Nome do cartão
              </label>
              <input
                name="name"
                required
                placeholder="Ex.: Nubank, Inter"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Limite total (R$)
              </label>
              <input
                name="limit"
                required
                inputMode="decimal"
                placeholder="2.500,00"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Dia de fechamento
              </label>
              <input
                type="number"
                name="closingDay"
                required
                min={1}
                max={31}
                defaultValue={DEFAULT_CARD_CLOSING_DAY}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                Dia de vencimento
              </label>
              <input
                type="number"
                name="dueDay"
                required
                min={1}
                max={31}
                defaultValue={DEFAULT_CARD_DUE_DAY}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
              />
            </div>
          </div>

          {cardState && !cardState.ok && cardState.message && (
            <p className="text-xs text-[var(--danger)]">{cardState.message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isClosing}
              className="text-xs font-medium text-[var(--fg-muted)] hover:underline"
            >
              Concluir depois
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDismiss}
                disabled={isClosing}
                className="h-9 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold text-[var(--fg)]"
              >
                Pular e concluir
              </button>
              <button
                type="submit"
                disabled={cardPending}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                {cardPending ? "Salvando..." : "Concluir"}
                <CheckCircle2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      )}
      </DirectionalSlide>
    </section>
  );
}

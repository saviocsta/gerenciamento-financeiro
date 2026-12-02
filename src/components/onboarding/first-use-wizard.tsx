"use client";

import { useActionState, useState, useTransition } from "react";
import {
  ArrowRight,
  Check,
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
    <section className="anim-fade rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-[var(--accent)]">
            Primeiros passos · {step} de 3
          </p>
          <h2 className="mt-0.5 text-[16px] font-medium text-[var(--fg)]">
            Bem-vindo, {firstName}! Vamos deixar seu bolso pronto
          </h2>
          <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
            Você pode pular qualquer passo e concluir depois quando preferir.
          </p>
        </div>
        <button
          type="button"
          disabled={isClosing}
          onClick={handleDismiss}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
          aria-label="Concluir depois"
          title="Concluir depois"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Indicador de 3 etapas: círculos ligados por linha */}
      <nav aria-label="Etapas iniciais" className="mt-4 flex items-start justify-between px-2">
        {[
          { num: 1 as const, label: "Contas" },
          { num: 2 as const, label: "Salário" },
          { num: 3 as const, label: "Cartões" },
        ].map(({ num, label }, idx) => {
          const isDone = doneSteps.includes(num) || step > num;
          const isActive = step === num;
          return (
            <div key={num} className={`flex items-start ${idx < 2 ? "flex-1" : "shrink-0"}`}>
              <button
                type="button"
                onClick={() => goToStep(num)}
                className="flex flex-col items-center gap-1.5"
              >
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-medium transition-colors ${
                    isDone && !isActive
                      ? "bg-[var(--accent)] text-[#0B1020]"
                      : isActive
                        ? "bg-[var(--fab-bg)] text-[#E8ECF4]"
                        : "border-[0.5px] border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]"
                  }`}
                >
                  {isDone && !isActive ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                  ) : (
                    num
                  )}
                </span>
                <span
                  className={`text-[12px] leading-none ${
                    isActive || isDone
                      ? "font-medium text-[var(--fg)]"
                      : "font-normal text-[var(--fg-muted)]"
                  }`}
                >
                  {label}
                </span>
              </button>
              {idx < 2 && (
                <div
                  aria-hidden="true"
                  className={`mx-2 mt-3.5 h-[1.5px] flex-1 rounded-full transition-colors ${
                    step > num ? "bg-[var(--accent)]" : "bg-[var(--border)]"
                  }`}
                />
              )}
            </div>
          );
        })}
      </nav>

      <DirectionalSlide slideKey={step} direction={stepDir} distance={20}>
      {/* Passo 1: Conta */}
      {step === 1 && (
        <form action={accAction} className="mt-4 space-y-3.5">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="color" value="#1F8F7E" />
          <input type="hidden" name="balanceDate" value={todayIso} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Sua conta principal
              </label>
              <input
                name="name"
                required
                placeholder="Ex.: Nubank, Itaú, Carteira"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Saldo atual hoje (R$)
              </label>
              <input
                name="initialBalance"
                inputMode="decimal"
                placeholder="0,00"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          {accState && !accState.ok && accState.message && (
            <p className="text-[12px] font-medium text-[var(--danger)]">{accState.message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isClosing}
              className="text-[12px] font-normal text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              Concluir depois
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="h-10 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--fg)]"
              >
                Pular
              </button>
              <button
                type="submit"
                disabled={accPending}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-60"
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
        <form action={salAction} className="mt-4 space-y-3.5">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="frequency" value="monthly" />
          <input type="hidden" name="ruleType" value="nth_business_day" />
          <input type="hidden" name="effectiveFrom" value={todayIso} />
          <input type="hidden" name="anticipateNonBusinessDay" value="on" />

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Nome da renda
              </label>
              <input
                name="name"
                required
                defaultValue="Salário"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Valor líquido mensal (R$)
              </label>
              <input
                name="defaultAmount"
                required
                inputMode="decimal"
                placeholder="2.500,00"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Dia útil de pagamento
              </label>
              <input
                type="number"
                name="dayValue"
                required
                min={1}
                max={31}
                defaultValue={5}
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          {salState && !salState.ok && salState.message && (
            <p className="text-[12px] font-medium text-[var(--danger)]">{salState.message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isClosing}
              className="text-[12px] font-normal text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              Concluir depois
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="h-10 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--fg)]"
              >
                Pular
              </button>
              <button
                type="submit"
                disabled={salPending}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-60"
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
        <form action={cardAction} className="mt-4 space-y-3.5">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="color" value={DEFAULT_CARD_COLOR} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Nome do cartão
              </label>
              <input
                name="name"
                required
                placeholder="Ex.: Nubank, Inter"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Limite total (R$)
              </label>
              <input
                name="limit"
                required
                inputMode="decimal"
                placeholder="2.500,00"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Fecha no dia
              </label>
              <input
                type="number"
                name="closingDay"
                required
                min={1}
                max={31}
                defaultValue={DEFAULT_CARD_CLOSING_DAY}
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Vence no dia
              </label>
              <input
                type="number"
                name="dueDay"
                required
                min={1}
                max={31}
                defaultValue={DEFAULT_CARD_DUE_DAY}
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          {cardState && !cardState.ok && cardState.message && (
            <p className="text-[12px] font-medium text-[var(--danger)]">{cardState.message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isClosing}
              className="text-[12px] font-normal text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              Concluir depois
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDismiss}
                disabled={isClosing}
                className="h-10 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--fg)]"
              >
                Pular e concluir
              </button>
              <button
                type="submit"
                disabled={cardPending}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-60"
              >
                {cardPending ? "Salvando..." : "Concluir"}
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      )}
      </DirectionalSlide>
    </section>
  );
}

"use client";

import { X } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import {
  createPlanAction,
  updatePlanAction,
  type PlanActionResult,
} from "@/app/actions/plans";
import { MotionSheet } from "@/components/motion/primitives";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PLAN_COLOR_OPTIONS,
  PLAN_ICON_OPTIONS,
} from "@/lib/finance/plans";
import type { PlanIconId, PlanRow } from "@/lib/supabase/types";
import { PlanBadge, PlanIcon } from "./plan-icon";

interface PlanFormModalProps {
  open?: boolean;
  mode: "create" | "edit";
  plan?: PlanRow | null;
  defaultDate: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function centsToInputBrl(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  return `${sign}${reais.toLocaleString("pt-BR")},${centavos}`;
}

export function PlanFormModal({
  open = true,
  mode,
  plan,
  defaultDate,
  onClose,
  onSuccess,
}: PlanFormModalProps) {
  const { hideValues, formatMoney } = usePrivacy();
  const actionFn = mode === "create" ? createPlanAction : updatePlanAction;
  const [state, formAction, isPending] = useActionState<
    PlanActionResult | null,
    FormData
  >(actionFn, null);

  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [color, setColor] = useState(plan?.color ?? "#0F766E");
  const [icon, setIcon] = useState<PlanIconId>(plan?.icon ?? "wallet");
  const [initialBalance, setInitialBalance] = useState(
    plan ? centsToInputBrl(plan.initial_balance_cents) : "0,00",
  );
  const [initialBalanceDate, setInitialBalanceDate] = useState(
    plan?.initial_balance_date ?? defaultDate,
  );

  useEffect(() => {
    if (state?.ok) {
      onSuccess(state.message ?? "Planejamento salvo.");
    }
  }, [state, onSuccess]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <MotionSheet
      open={open}
      onClose={onClose}
      ariaLabelledBy="plan-modal-title"
      maxWidthClass="max-w-lg"
      panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
    >
      <div className="shrink-0 flex items-center justify-between gap-3 border-b-[0.5px] border-[var(--border)] px-5 pb-3.5 pt-4 sm:px-6 sm:pt-5">
          <div>
            <h2
              id="plan-modal-title"
              className="text-[16px] font-medium text-[var(--fg)]"
            >
              {mode === "create"
                ? "Novo planejamento"
                : "Editar planejamento"}
            </h2>
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Cada planejamento é 100% independente em saldo, pagamentos,
              lançamentos, metas e previsões.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          action={formAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          noValidate
        >
          <div className="panel-scroll-body space-y-4 px-5 py-4 sm:px-6">
            {/* Prévia em tempo real */}
            <div className="flex items-center gap-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5">
              <PlanBadge icon={icon} color={color} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-[var(--fg)]">
                  {name.trim() || "Nome do planejamento"}
                </p>
                <p className="truncate text-[12px] font-normal text-[var(--fg-muted)]">
                  {description.trim() || "Sem descrição"}
                </p>
                <p className="mt-0.5 text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                  Saldo inicial:{" "}
                  <span className="font-medium text-[var(--fg)]">
                    {hideValues
                      ? formatMoney(0)
                      : initialBalance.trim()
                        ? `R$ ${initialBalance.trim()}`
                        : formatMoney(0)}
                  </span>
                </p>
              </div>
            </div>

            {state && !state.ok && state.message && (
              <Alert variant="error">{state.message}</Alert>
            )}

            {mode === "edit" && plan && (
              <input type="hidden" name="planId" value={plan.id} />
            )}
            <input type="hidden" name="color" value={color} />
            <input type="hidden" name="icon" value={icon} />

            <Input
              name="name"
              label="Nome do planejamento"
              placeholder="Ex.: Pessoal, Casa, Viagem 2027, Empresa"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
              error={state?.fieldErrors?.name}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="plan-description"
                className="block text-[12px] font-medium text-[var(--fg-muted)]"
              >
                Descrição (opcional)
              </label>
              <textarea
                id="plan-description"
                name="description"
                rows={2}
                maxLength={300}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Para que serve este planejamento?"
                className="block w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-normal text-[var(--fg)] placeholder:text-[var(--fg-muted)]/70 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
              />
              {state?.fieldErrors?.description && (
                <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
                  {state.fieldErrors.description}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="initialBalance"
                label="Saldo inicial (R$)"
                placeholder="0,00"
                value={initialBalance}
                onChange={(event) => setInitialBalance(event.target.value)}
                hint="Pode ser positivo, zero ou negativo (ex.: -350,00)."
                error={state?.fieldErrors?.initialBalanceCents}
              />

              <Input
                name="initialBalanceDate"
                type="date"
                label="Data do saldo inicial"
                value={initialBalanceDate}
                onChange={(event) => setInitialBalanceDate(event.target.value)}
                required
                error={state?.fieldErrors?.initialBalanceDate}
              />
            </div>

            <div className="space-y-2">
              <span className="block text-[12px] font-medium text-[var(--fg-muted)]">
                Cor do planejamento
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {PLAN_COLOR_OPTIONS.map((option) => (
                  <button
                    key={option.hex}
                    type="button"
                    aria-label={`Cor ${option.label}`}
                    aria-pressed={color.toUpperCase() === option.hex}
                    onClick={() => setColor(option.hex)}
                    className="h-9 w-9 rounded-full border-2 ring-1 ring-white/25 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fg)]"
                    style={{
                      backgroundColor: option.hex,
                      borderColor:
                        color.toUpperCase() === option.hex
                          ? "var(--fg)"
                          : "transparent",
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-[12px] font-medium text-[var(--fg-muted)]">
                Ícone
              </span>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {PLAN_ICON_OPTIONS.map((option) => {
                  const selected = icon === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-label={`Ícone ${option.label}`}
                      aria-pressed={selected}
                      onClick={() => setIcon(option.id)}
                      className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-[16px] border-[0.5px] p-2 text-[11px] font-medium transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--active-surface)] text-[var(--fg)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]/60"
                      }`}
                    >
                      <PlanIcon icon={option.id} className="h-4 w-4" />
                      <span className="truncate">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2.5 border-t-[0.5px] border-[var(--border)] px-5 py-3.5 sm:px-6">
            <Button
              type="button"
              variant="outline"
              className="w-[32%] rounded-full border-[0.5px] border-[var(--border)] font-medium"
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={isPending}
              className="flex-1 rounded-full bg-[var(--fab-bg)] font-medium text-[var(--fab-fg)] hover:opacity-95"
            >
              {mode === "create" ? "Criar planejamento" : "Salvar alterações"}
            </Button>
          </div>
        </form>
    </MotionSheet>
  );
}

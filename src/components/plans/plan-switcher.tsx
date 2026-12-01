"use client";

import {
  Check,
  ChevronDown,
  Columns2,
  FolderKanban,
  Loader2,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { setActivePlanAction } from "@/app/actions/plans";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import type { PlanRow } from "@/lib/supabase/types";
import { PlanBadge } from "./plan-icon";

interface PlanSwitcherProps {
  activePlans: PlanRow[];
  activePlan: PlanRow | null;
  fullWidth?: boolean;
}

export function PlanSwitcher({
  activePlans,
  activePlan,
  fullWidth = false,
}: PlanSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { formatMoney } = usePrivacy();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    function handleOpenShortcut() {
      setOpen(true);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    window.addEventListener("meubolso:open-plan-switcher", handleOpenShortcut);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener(
        "meubolso:open-plan-switcher",
        handleOpenShortcut,
      );
    };
  }, []);

  function handleSelect(planId: string) {
    if (planId === activePlan?.id) {
      setOpen(false);
      return;
    }
    startTransition(async () => {
      await setActivePlanAction(planId);
      setOpen(false);
    });
  }

  return (
    <div ref={containerRef} className={fullWidth ? "relative w-full" : "relative"}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Trocar planejamento ativo"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/80 px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--fg)] transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm ${
          fullWidth ? "w-full" : "max-w-[165px] sm:max-w-[220px]"
        }`}
      >
        {activePlan ? (
          <>
            <PlanBadge
              icon={activePlan.icon}
              color={activePlan.color}
              size="sm"
            />
            <span className="truncate">{activePlan.name}</span>
          </>
        ) : (
          <span className="truncate text-[var(--fg-muted)]">
            Sem planejamento
          </span>
        )}
        {isPending ? (
          <Loader2
            className="ml-auto h-3.5 w-3.5 shrink-0 animate-spin text-[var(--fg-muted)]"
            aria-hidden="true"
          />
        ) : (
          <ChevronDown
            className={`ml-auto h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)] transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Lista de planejamentos ativos"
          className={`anim-pop absolute z-50 mt-2 w-72 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-2 shadow-xl shadow-black/15 backdrop-blur-xl dark:shadow-black/45 ${
            fullWidth ? "left-0" : "right-0 sm:left-0 sm:right-auto"
          }`}
        >
          <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Trocar planejamento
          </p>

          {activePlans.length === 0 ? (
            <p className="px-2.5 py-3 text-xs text-[var(--fg-muted)]">
              Nenhum planejamento ativo ainda. Crie o primeiro para começar.
            </p>
          ) : (
            <ul className="max-h-60 space-y-1 overflow-y-auto">
              {activePlans.map((plan) => {
                const isSelected = plan.id === activePlan?.id;
                return (
                  <li key={plan.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={isPending}
                      onClick={() => handleSelect(plan.id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                        isSelected
                          ? "bg-[var(--surface-muted)] text-[var(--fg)]"
                          : "hover:bg-[var(--surface-muted)]/70 text-[var(--fg)]"
                      }`}
                    >
                      <PlanBadge
                        icon={plan.icon}
                        color={plan.color}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {plan.name}
                        </p>
                        <p className="text-[11px] tabular-nums text-[var(--fg-muted)]">
                          Saldo inicial: {formatMoney(plan.initial_balance_cents)}
                        </p>
                      </div>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-[var(--accent)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-2 space-y-1 border-t border-[var(--border)] pt-2">
            <Link
              href="/planejamentos?novo=1"
              onClick={() => setOpen(false)}
              className="flex min-h-9 items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--surface-muted)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Novo planejamento
            </Link>
            <Link
              href="/planejamentos"
              onClick={() => setOpen(false)}
              className="flex min-h-9 items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            >
              <FolderKanban className="h-3.5 w-3.5 text-[var(--fg-muted)]" aria-hidden="true" />
              Gerenciar todos os planejamentos
            </Link>
            {activePlans.length >= 2 && (
              <Link
                href="/planejamentos/comparar"
                onClick={() => setOpen(false)}
                className="flex min-h-9 items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]"
              >
                <Columns2 className="h-3.5 w-3.5 text-[var(--fg-muted)]" aria-hidden="true" />
                Comparar dois lado a lado
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

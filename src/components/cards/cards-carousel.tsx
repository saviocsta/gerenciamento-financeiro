"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { AlertTriangle, Plus, Sparkles, X } from "lucide-react";
import type { ActionResult } from "@/app/actions/auth";
import { saveCreditCardAction } from "@/app/actions/categories-cards";
import { CardDetailModal } from "@/components/cards/card-detail-modal";
import { MoneyValue } from "@/components/privacy/privacy-provider";
import { getEntityInitials } from "@/lib/finance/accounts";
import {
  computeCardStatementSummary,
  pickBestCardForToday,
} from "@/lib/finance/credit-cards";
import type {
  AccountRow,
  CreditCardRow,
  CreditCardStatementRow,
  TransactionRow,
} from "@/lib/supabase/types";

const CARD_COLORS = [
  "#8B5CF6",
  "#EA580C",
  "#1D4ED8",
  "#0F766E",
  "#E11D48",
  "#0F172A",
  "#CA8A04",
  "#16A34A",
];

interface CardsCarouselProps {
  planId: string;
  todayIso: string;
  statementMonth: string;
  creditCards: CreditCardRow[];
  accounts: AccountRow[];
  statements: CreditCardStatementRow[];
  transactions: TransactionRow[];
}

export function CardsCarousel({
  planId,
  todayIso,
  statementMonth,
  creditCards,
  accounts,
  statements,
  transactions,
}: CardsCarouselProps) {
  const [selectedCard, setSelectedCard] = useState<CreditCardRow | null>(null);
  const [showNewCardModal, setShowNewCardModal] = useState(false);
  const [newCardColor, setNewCardColor] = useState("#8B5CF6");

  const [saveState, saveAction, savePending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveCreditCardAction(prev, fd);
    if (res.ok) {
      setShowNewCardModal(false);
    }
    return res;
  }, null);

  const txInputs = useMemo(
    () =>
      transactions.map((t) => ({
        id: t.id,
        creditCardId: t.credit_card_id,
        statementMonth: t.statement_month,
        type: t.type,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        statementPaymentId: t.statement_payment_id,
      })),
    [transactions],
  );

  const stmtInputs = useMemo(
    () =>
      statements.map((s) => ({
        id: s.id,
        creditCardId: s.credit_card_id,
        statementMonth: s.statement_month,
        status: s.status,
        paidAmountCents: s.paid_amount_cents,
        paidAt: s.paid_at,
        paidAccountId: s.paid_account_id,
      })),
    [statements],
  );

  const activeCards = useMemo(
    () => creditCards.filter((c) => c.is_active),
    [creditCards],
  );

  const cardSummaries = useMemo(
    () =>
      activeCards.map((card) => ({
        raw: card,
        summary: computeCardStatementSummary(
          {
            id: card.id,
            name: card.name,
            color: card.color,
            limitCents: card.limit_cents,
            personalLimitCents: card.personal_limit_cents,
            closingDay: card.closing_day,
            dueDay: card.due_day,
            last4: card.last4,
            isActive: card.is_active,
          },
          statementMonth,
          txInputs,
          { referenceDateIso: todayIso, statements: stmtInputs },
        ),
      })),
    [activeCards, statementMonth, txInputs, todayIso, stmtInputs],
  );

  const bestCard = useMemo(
    () =>
      pickBestCardForToday({
        cards: activeCards.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          limitCents: c.limit_cents,
          personalLimitCents: c.personal_limit_cents,
          closingDay: c.closing_day,
          dueDay: c.due_day,
          last4: c.last4,
          isActive: c.is_active,
        })),
        transactions: txInputs,
        statements: stmtInputs,
        referenceDateIso: todayIso,
      }),
    [activeCards, txInputs, stmtInputs, todayIso],
  );

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-muted">Cartões</h2>
          {bestCard && activeCards.length > 1 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-3 w-3" />
              Melhor hoje: {bestCard.card.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewCardModal(true)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold hover:bg-surface-muted"
          >
            <Plus className="h-3 w-3" />
            Cartão
          </button>
          <Link
            href="/categorias?aba=cartoes"
            className="text-[11px] font-semibold text-accent hover:underline"
          >
            Ver todos
          </Link>
        </div>
      </div>

      {cardSummaries.length === 0 ? (
        <button
          type="button"
          onClick={() => setShowNewCardModal(true)}
          className="card-surface flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-muted/40"
        >
          <div>
            <p className="text-xs font-semibold">
              Acompanhe suas faturas de cartão aqui
            </p>
            <p className="text-[11px] text-muted">
              Cadastre nome, limite, fechamento e vencimento (sem número ou
              senha).
            </p>
          </div>
          <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground">
            <Plus className="h-3.5 w-3.5" />
            Cartão
          </span>
        </button>
      ) : (
        <div className="-mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cardSummaries.map(({ raw, summary }) => {
            const pct = Math.min(100, Math.max(0, summary.limitUsagePct));
            const dueParts = summary.dueDateIso.split("-");
            const dueShort = `${dueParts[2]}/${dueParts[1]}`;
            const isBest =
              bestCard?.card.id === raw.id && activeCards.length > 1;

            return (
              <button
                key={raw.id}
                type="button"
                onClick={() => setSelectedCard(raw)}
                className="card-surface flex w-[78%] shrink-0 snap-start flex-col justify-between gap-2.5 p-3.5 text-left transition hover:border-accent/50 sm:w-[265px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                      style={{ backgroundColor: raw.color }}
                    >
                      {getEntityInitials(raw.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{raw.name}</p>
                      <p className="text-[11px] text-muted">Vence {dueShort}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {summary.effectiveAlertLevel !== "none" && (
                      <AlertTriangle
                        className={`h-3.5 w-3.5 ${
                          summary.effectiveAlertLevel === "exceeded_100"
                            ? "text-rose-500"
                            : "text-amber-500"
                        }`}
                      />
                    )}
                    {isBest && (
                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Melhor
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-[10px] text-muted">Fatura</p>
                    <p className="text-sm font-bold">
                      <MoneyValue cents={summary.statementTotalCents} />
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-muted">Livre</p>
                    <p
                      className={`text-xs font-semibold ${
                        summary.availableLimitCents < 0
                          ? "text-rose-500"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      <MoneyValue cents={summary.availableLimitCents} />
                    </p>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${pct}%`,
                      backgroundColor:
                        summary.limitAlertLevel === "exceeded_100"
                          ? "#E11D48"
                          : summary.limitAlertLevel === "warning_80"
                            ? "#D97706"
                            : raw.color,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Modal de detalhes ao tocar no cartão */}
      {selectedCard && (
        <CardDetailModal
          planId={planId}
          todayIso={todayIso}
          initialStatementMonth={statementMonth}
          card={selectedCard}
          accounts={accounts}
          statements={statements}
          transactions={transactions}
          onClose={() => setSelectedCard(null)}
        />
      )}

      {/* Modal rápido "+ Cartão" */}
      {showNewCardModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4">
          <div className="card-surface w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-3">
              <h2 className="text-base font-bold">Novo cartão</h2>
              <button
                type="button"
                onClick={() => setShowNewCardModal(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-surface-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form action={saveAction} className="space-y-3">
              <input type="hidden" name="planId" value={planId} />
              <input type="hidden" name="color" value={newCardColor} />

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Nome do cartão
                </label>
                <input
                  name="name"
                  required
                  maxLength={60}
                  placeholder="Ex.: Nubank, Inter, Itaú"
                  className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Cor do banco
                </label>
                <div className="flex flex-wrap gap-2">
                  {CARD_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCardColor(c)}
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        newCardColor === c
                          ? "scale-110 border-foreground"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Cor ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Limite (R$)
                  </label>
                  <input
                    name="limit"
                    required
                    inputMode="decimal"
                    placeholder="2.500,00"
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Teto pessoal (opcional)
                  </label>
                  <input
                    name="personalLimit"
                    inputMode="decimal"
                    placeholder="Ex.: 1.200,00"
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Dia fechamento
                  </label>
                  <input
                    type="number"
                    name="closingDay"
                    required
                    min={1}
                    max={31}
                    defaultValue={10}
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Dia vencimento
                  </label>
                  <input
                    type="number"
                    name="dueDay"
                    required
                    min={1}
                    max={31}
                    defaultValue={17}
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                  />
                </div>
              </div>

              <p className="text-[11px] text-muted">
                Nunca pedimos número completo, validade, CVV ou senha do cartão.
              </p>

              {saveState && !saveState.ok && saveState.message && (
                <p className="text-xs text-rose-500">{saveState.message}</p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCardModal(false)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savePending}
                  className="h-10 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground disabled:opacity-60"
                >
                  {savePending ? "Salvando..." : "Salvar cartão"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

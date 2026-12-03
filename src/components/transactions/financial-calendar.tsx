"use client";

import {
  Banknote,
  CalendarDays,
  ChevronRight,
  CreditCard,
  Plus,
  Repeat,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import {
  buildMonthlyCalendarModel,
  type CalendarIncomeEventInput,
} from "@/lib/finance/calendar";
import type { CardStatementBillEntry } from "@/lib/finance/credit-cards";
import { formatIsoDateBr } from "@/lib/finance/dates";
import type { Cents } from "@/lib/finance/money";
import type {
  CategoryRow,
  CreditCardRow,
  TransactionRow,
} from "@/lib/supabase/types";

const WEEKDAYS_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

interface FinancialCalendarProps {
  month: string; // YYYY-MM
  todayIso: string;
  openingBalanceCents: Cents;
  transactions: TransactionRow[];
  automaticIncomeEvents: CalendarIncomeEventInput[];
  statementBills: CardStatementBillEntry[];
  categories: CategoryRow[];
  creditCards: CreditCardRow[];
  onEditTransaction: (tx: TransactionRow) => void;
  onNewTransactionForDate: (dateIso: string) => void;
}

export function FinancialCalendar({
  month,
  todayIso,
  openingBalanceCents,
  transactions,
  automaticIncomeEvents,
  statementBills,
  categories,
  creditCards,
  onEditTransaction,
  onNewTransactionForDate,
}: FinancialCalendarProps) {
  const { formatMoney } = usePrivacy();

  const defaultSelectedDate = useMemo(() => {
    if (todayIso.slice(0, 7) === month) return todayIso;
    return `${month}-01`;
  }, [month, todayIso]);

  const [selectedDateIso, setSelectedDateIso] = useState<string>(
    defaultSelectedDate,
  );

  // Se o mês mudou e o dia selecionado não pertence mais ao mês, ajusta suavemente
  const effectiveSelectedIso = selectedDateIso.startsWith(`${month}-`)
    ? selectedDateIso
    : defaultSelectedDate;

  const txById = useMemo(
    () => new Map(transactions.map((t) => [t.id, t])),
    [transactions],
  );

  const model = useMemo(() => {
    return buildMonthlyCalendarModel({
      month,
      todayIso,
      openingBalanceCents,
      transactions: transactions.map((t) => ({
        id: t.id,
        type: t.type,
        description: t.description,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        categoryId: t.category_id,
        creditCardId: t.credit_card_id ?? null,
        statementPaymentId: t.statement_payment_id ?? null,
        transferGroupId: t.transfer_group_id ?? null,
        isCltPayrollLoan: t.is_clt_payroll_loan,
        notes: t.notes,
      })),
      automaticIncomeEvents,
      statementBills,
      registeredCardIds: new Set(creditCards.map((c) => c.id)),
      categoryNames: new Map(categories.map((c) => [c.id, c.name])),
      cardNames: new Map(creditCards.map((c) => [c.id, c.name])),
    });
  }, [
    month,
    todayIso,
    openingBalanceCents,
    transactions,
    automaticIncomeEvents,
    statementBills,
    categories,
    creditCards,
  ]);

  const selectedCell = useMemo(
    () =>
      model.days.find((d) => d.dateIso === effectiveSelectedIso) ??
      model.days[0] ??
      null,
    [model.days, effectiveSelectedIso],
  );

  return (
    <div className="space-y-4">
      {/* Grade mensal */}
      <div className="mb-list-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays
              className="h-4 w-4 text-[var(--accent)]"
              aria-hidden="true"
            />
            <h2 className="text-[15px] font-medium text-[var(--fg)]">
              Calendário financeiro
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--fg-muted)]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
              Entradas
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[var(--danger)]" />
              Contas
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
              Fatura / Assinatura
            </span>
          </div>
        </div>

        {/* Cabeçalho dos dias da semana */}
        <div className="grid grid-cols-7 gap-1 pb-2 text-center text-[11px] font-medium text-[var(--fg-muted)]">
          {WEEKDAYS_PT.map((dayName) => (
            <div key={dayName}>{dayName}</div>
          ))}
        </div>

        {/* Células dos dias */}
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: model.leadingEmptySlots }).map((_, idx) => (
            <div key={`empty-${idx}`} aria-hidden="true" className="h-12" />
          ))}

          {model.days.map((day) => {
            const isSelected = day.dateIso === effectiveSelectedIso;
            const hasAny =
              day.hasIncome ||
              day.hasOutflow ||
              day.hasCardStatementDue ||
              day.hasSubscription ||
              day.items.length > 0;

            return (
              <button
                key={day.dateIso}
                type="button"
                onClick={() => setSelectedDateIso(day.dateIso)}
                aria-label={`Dia ${day.dayNumber}${hasAny ? `, ${day.items.length} movimentações` : ""}`}
                aria-pressed={isSelected}
                className={`relative flex h-12 flex-col items-center justify-center rounded-[14px] transition-all ${
                  isSelected
                    ? "border border-[var(--accent)] bg-[var(--active-surface)] text-[var(--fg)]"
                    : day.isToday
                      ? "border-[0.5px] border-[var(--accent)]/45 bg-[var(--bg)] text-[var(--accent)]"
                      : "border-[0.5px] border-transparent hover:bg-[var(--surface-muted)]/60 text-[var(--fg)]"
                }`}
              >
                <span className="text-[13px] font-medium tabular-nums">
                  {day.dayNumber}
                </span>

                <div className="mt-1 flex h-1.5 items-center justify-center gap-0.5">
                  {day.hasIncome && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                  )}
                  {day.hasOutflow && !day.hasCardStatementDue && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--danger)]" />
                  )}
                  {(day.hasCardStatementDue ||
                    day.hasSubscription ||
                    day.cardPurchasesCents > 0) && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Detalhes do dia selecionado */}
      {selectedCell && (
        <div className="mb-list-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[0.5px] border-[var(--border)] pb-3">
            <div>
              <p className="text-[15px] font-medium tabular-nums text-[var(--fg)]">
                {formatIsoDateBr(selectedCell.dateIso)}
                {selectedCell.isToday ? " · Hoje" : ""}
              </p>
              <p className="mt-0.5 text-[12px] tabular-nums text-[var(--fg-muted)]">
                Saldo previsto no fim do dia:{" "}
                <span
                  className={`font-medium ${
                    selectedCell.endOfDayBalanceCents < 0
                      ? "text-[var(--danger)]"
                      : "text-[var(--fg)]"
                  }`}
                >
                  {formatMoney(selectedCell.endOfDayBalanceCents)}
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNewTransactionForDate(selectedCell.dateIso)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] px-3.5 text-[12px] font-medium text-[var(--accent)] transition-opacity hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Lançar neste dia
            </button>
          </div>

          {selectedCell.items.length === 0 ? (
            <p className="pt-3 text-[13px] text-[var(--fg-muted)]">
              Nenhuma conta, salário ou fatura prevista para esta data.
            </p>
          ) : (
            <ul className="mt-3 divide-y-[0.5px] divide-[var(--border)]">
              {selectedCell.items.map((item) => {
                const rawTx = item.transactionId
                  ? txById.get(item.transactionId)
                  : null;

                const content = (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
                          item.direction === "in"
                            ? "bg-[var(--success)]/15 text-[var(--success)]"
                            : item.isCardStatement ||
                                item.direction === "card_info"
                              ? "bg-[var(--active-surface)] text-[var(--accent)]"
                              : "bg-[var(--danger)]/15 text-[var(--danger)]"
                        }`}
                        aria-hidden="true"
                      >
                        {item.direction === "in" ? (
                          <Banknote className="h-4 w-4" />
                        ) : item.isSubscription ? (
                          <Repeat className="h-4 w-4" />
                        ) : item.isCardStatement ||
                          item.direction === "card_info" ? (
                          <CreditCard className="h-4 w-4" />
                        ) : (
                          <CalendarDays className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium text-[var(--fg)]">
                          {item.title}
                        </p>
                        {item.subtitle && (
                          <p className="truncate text-[12px] text-[var(--fg-muted)]">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                      <span
                        className={`text-[14px] font-medium ${
                          item.direction === "in"
                            ? "text-[var(--success)]"
                            : item.direction === "card_info"
                              ? "text-[var(--fg-muted)]"
                              : "text-[var(--danger)]"
                        }`}
                      >
                        {formatMoney(item.amountCents, {
                          prefix: item.direction === "in" ? "+" : "-",
                        })}
                      </span>
                      {(item.href || rawTx) && (
                        <ChevronRight
                          className="h-4 w-4 text-[var(--fg-muted)]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </div>
                );

                if (item.href) {
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="block rounded-xl transition-colors hover:bg-[var(--surface-muted)]/40"
                      >
                        {content}
                      </Link>
                    </li>
                  );
                }

                if (rawTx) {
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onEditTransaction(rawTx)}
                        className="w-full rounded-xl text-left transition-colors hover:bg-[var(--surface-muted)]/40"
                      >
                        {content}
                      </button>
                    </li>
                  );
                }

                return <li key={item.id}>{content}</li>;
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
